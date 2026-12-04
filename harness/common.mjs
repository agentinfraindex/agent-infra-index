import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
const reservationId = () => randomUUID();

export class BenchmarkError extends Error {
  constructor(message, kind, status) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

// Redact before truncating: CDP URLs and error bodies may carry credentials.
export function redact(value, env = process.env) {
  let text = String(value);
  for (const [name, secret] of Object.entries(env)) {
    if (/(KEY|TOKEN|SECRET|PASSWORD)/i.test(name) && secret) text = text.split(secret).join('[redacted]');
  }
  return text
    .replace(/(https?|wss?):\/\/[^\s<>"']+/gi, url => url.replace(/\?.*/, '?[redacted]'))
    .replace(/Bearer\s+[^\s,"'}]+/gi, 'Bearer [redacted]')
    .replace(/((?:api[_-]?key|token|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s,"'}]+/gi, '$1[redacted]');
}

export function errorKind(error) {
  if (error.kind) return error.kind;
  const status = error.status ?? error.statusCode;
  const message = String(error).toLowerCase();
  if (status === 401 || status === 403) return 'auth';
  if (status === 429 || /quota|credit.*exhaust|concurren|rate.limit/.test(message)) return 'quota';
  if (status >= 500 || /\b50[0-9]\b/.test(message)) return 'vendor_5xx';
  if (/cannot (post|get) \/|(?:parameter|value).*must be|invalid parameter/i.test(message)) return 'harness';
  if (/timeout|timed out/.test(message) || error.name === 'AbortError') return 'timeout';
  if (error instanceof TypeError || error instanceof ReferenceError || error instanceof SyntaxError) return 'harness';
  return 'other';
}

export function failure(error, stage) {
  return { error: redact(error.message ?? error).slice(0, 600), error_kind: errorKind(error),
    stage, ...(error.status ? { http_status: error.status } : {}) };
}

export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - new Date(Date.UTC(year, 0, 1))) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function summarize(samples, keys) {
  const ok = samples.filter(s => s.ok);
  const out = { runs: samples.length, success_rate: ok.length / Math.max(1, samples.length), error_counts: {} };
  for (const s of samples.filter(s => !s.ok)) {
    const kind = s.error_kind ?? 'other';
    out.error_counts[kind] = (out.error_counts[kind] ?? 0) + 1;
  }
  for (const key of keys) {
    const v = ok.map(s => s[key]).filter(Number.isFinite).sort((a, b) => a - b);
    if (!v.length) continue;
    const mid = Math.floor(v.length / 2);
    out[`${key}_p50`] = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
    out[`${key}_p90`] = v[Math.min(v.length - 1, Math.floor(v.length * 0.9))];
  }
  return out;
}

export function outputDirectory(env = process.env, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), week = isoWeek()) {
  const runs = Number(env.BENCH_RUNS || 10);
  if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error('Invalid result sample request');
  if (env.BENCH_RESULT_SCOPE && env.BENCH_RESULT_SCOPE !== 'diagnostic') throw new Error('Invalid result scope');
  const diagnostic = runs < 10 || env.BENCH_RESULT_SCOPE === 'diagnostic';
  const dir = path.resolve(env.BENCH_OUTPUT_DIR || (diagnostic ? path.join(root, 'data/diagnostics', week, reservationId(env)) : path.join(root, 'data/runs', week)));
  const physical = value => {
    const suffix=[];let base=path.resolve(value);
    while(!fs.existsSync(base)){suffix.unshift(path.basename(base));base=path.dirname(base);}
    return path.join(fs.realpathSync(base),...suffix);
  };
  const target=physical(dir);
  if((diagnostic?['data/runs','site']:['site']).some(name=>{const base=physical(path.join(root,name));return target===base||target.startsWith(base+path.sep);}))throw new Error('Raw benchmark output cannot target public files or replace weekly data with diagnostics');
  return dir;
}

export function writeResult(kind, provider, samples, keys, metadata = {}) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = outputDirectory(process.env, root);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${kind}-${provider}.json`);
  if (fs.existsSync(dest)) {
    const previous = JSON.parse(fs.readFileSync(dest, 'utf8'));
    const history = path.join(dir, 'history');
    fs.mkdirSync(history, { recursive: true });
    fs.copyFileSync(dest, path.join(history, `${previous.date.replace(/[^\dTZ]/g, '-')}-${kind}-${provider}.json`));
  }
  const result = { schema_version: 2, methodology_version: 2, kind, provider,
    date: new Date().toISOString(),
    requested_runs: Number(process.env.BENCH_RUNS || 10), ...metadata,
    result_scope: Number(process.env.BENCH_RUNS || 10) < 10 || process.env.BENCH_RESULT_SCOPE === 'diagnostic' ? 'diagnostic' : 'weekly',
    summary: summarize(samples, keys), samples };
  const tmp=dest+`.${process.pid}.tmp`;
  try{fs.writeFileSync(tmp,JSON.stringify(result,null,2)+'\n');fs.renameSync(tmp,dest);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  console.log(provider, result.summary);
  return result;
}
