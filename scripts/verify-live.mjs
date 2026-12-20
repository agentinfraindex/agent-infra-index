#!/usr/bin/env node
// Live smoke test for a deployed site. Read-only: it sends only GET requests and
// read-only MCP JSON-RPC calls (initialize, tools/list).
//
// Usage:
//   node scripts/verify-live.mjs [--url https://agentinfraindex.com] [--attempts 6] [--delay 3000] [--json]
//
// Checks that the static pages respond and that the Pages Functions are bundled:
// Markdown negotiation (middleware), the MCP endpoint, and the read-only JSON APIs.
import { pathToFileURL } from 'node:url';

export const DEFAULT_URL = 'https://agentinfraindex.com';
const MCP_ACCEPT = 'application/json, text/event-stream';

const rpc = (id, method, params) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: MCP_ACCEPT },
  body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }),
});

function parseJson(text) {
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, value: null }; }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export const checks = [
  {
    name: 'GET / returns HTML',
    path: '/',
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('text/html')) return `expected text/html, got ${type || 'no content-type'}`;
      if (!/<html[\s>]/i.test(text)) return 'response is not an HTML document';
      return null;
    },
  },
  {
    name: 'GET / with Accept: text/markdown returns Markdown (middleware live)',
    path: '/',
    headers: { Accept: 'text/markdown' },
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('text/markdown')) return `expected text/markdown, got ${type || 'no content-type'} (middleware not responding)`;
      if (!text.trim()) return 'empty Markdown response';
      return null;
    },
  },
  {
    name: 'POST /mcp initialize returns serverInfo',
    path: '/mcp',
    init: rpc(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'agent-infra-index-smoke-test', version: '1' } }),
    validate({ status, text }) {
      if (status !== 200) return `expected 200, got ${status}${status === 405 ? ' (MCP function not responding)' : ''}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      const { jsonrpc, id, result } = body.value;
      if (jsonrpc !== '2.0' || id !== 1) return 'response is not the matching JSON-RPC 2.0 response';
      if (!isObject(result)) return 'missing JSON-RPC result';
      if (!isObject(result.serverInfo) || result.serverInfo.name !== 'agent-infra-index') return `unexpected serverInfo.name ${JSON.stringify(result.serverInfo?.name)}`;
      if (typeof result.protocolVersion !== 'string') return 'missing protocolVersion';
      return null;
    },
  },
  {
    name: 'POST /mcp tools/list returns tools',
    path: '/mcp',
    init: rpc(2, 'tools/list'),
    validate({ status, text }) {
      if (status !== 200) return `expected 200, got ${status}${status === 405 ? ' (MCP function not responding)' : ''}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      const { jsonrpc, id, result } = body.value;
      if (jsonrpc !== '2.0' || id !== 2) return 'response is not the matching JSON-RPC 2.0 response';
      if (!isObject(result) || !Array.isArray(result.tools) || result.tools.length === 0) return 'result.tools is missing or empty';
      if (!result.tools.every(tool => isObject(tool) && typeof tool.name === 'string' && tool.name)) return 'a tool has no name';
      return null;
    },
  },
  {
    name: 'GET /api/solutions returns a shortlist',
    path: '/api/solutions',
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('application/json')) return `expected application/json, got ${type || 'no content-type'}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      if (body.value.schema_version !== 1) return 'unexpected schema_version';
      if (!Array.isArray(body.value.results)) return 'missing results array';
      return null;
    },
  },
  {
    name: 'GET /api/recommendations lists tasks',
    path: '/api/recommendations',
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('application/json')) return `expected application/json, got ${type || 'no content-type'}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      if (body.value.schema_version !== 1) return 'unexpected schema_version';
      if (!Array.isArray(body.value.tasks) || body.value.tasks.length === 0) return 'tasks is missing or empty';
      return null;
    },
  },
  {
    name: 'GET /api/setup?provider=e2b returns setup instructions',
    path: '/api/setup?provider=e2b',
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('application/json')) return `expected application/json, got ${type || 'no content-type'}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      if (body.value.provider !== 'e2b') return `unexpected provider ${JSON.stringify(body.value.provider)}`;
      if (typeof body.value.instructions !== 'string' || !body.value.instructions) return 'missing instructions';
      return null;
    },
  },
  {
    name: 'GET /pricing/ returns HTML',
    path: '/pricing/',
    validate({ status, type }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('text/html')) return `expected text/html, got ${type || 'no content-type'}`;
      return null;
    },
  },
  {
    name: 'GET /data/pricing/web-data.json returns JSON',
    path: '/data/pricing/web-data.json',
    validate({ status, type, text }) {
      if (status !== 200) return `expected 200, got ${status}`;
      if (!type.includes('application/json')) return `expected application/json, got ${type || 'no content-type'}`;
      const body = parseJson(text);
      if (!body.ok || !isObject(body.value)) return 'response is not a JSON object';
      if (!Array.isArray(body.value.rows) || body.value.rows.length === 0) return 'missing rows array';
      return null;
    },
  },
];

async function runCheck(base, check, fetchImpl, timeoutMs) {
  const url = new URL(check.path, base).href;
  const started = Date.now();
  try {
    const response = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), ...(check.init ?? {}), headers: { ...(check.headers ?? {}), ...(check.init?.headers ?? {}) } });
    const text = await response.text();
    const error = check.validate({ status: response.status, type: response.headers.get('content-type') ?? '', text });
    return { name: check.name, url, status: response.status, ok: error === null, error, ms: Date.now() - started };
  } catch (err) {
    return { name: check.name, url, status: null, ok: false, error: `request failed: ${err?.cause?.code ?? err?.name ?? err}`, ms: Date.now() - started };
  }
}

export async function runSmokeTest(base = DEFAULT_URL, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const results = [];
  for (const check of checks) results.push(await runCheck(base, check, fetchImpl, timeoutMs));
  return { base, ok: results.every(r => r.ok), results };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Retries the whole suite while any check fails, to allow for short propagation delays.
export async function runWithRetries(base = DEFAULT_URL, { attempts = 6, delayMs = 3000, fetchImpl = fetch, timeoutMs = 15000, log = () => {}, wait = sleep } = {}) {
  let report;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    report = await runSmokeTest(base, { fetchImpl, timeoutMs });
    report.attempts = attempt;
    if (report.ok) return report;
    if (attempt < attempts) {
      const pause = delayMs * attempt;
      log(`Attempt ${attempt}/${attempts}: ${report.results.filter(r => !r.ok).length} check(s) failed; retrying in ${pause / 1000}s`);
      await wait(pause);
    }
  }
  return report;
}

export function formatReport(report) {
  const lines = [`Live smoke test: ${report.base}`];
  for (const r of report.results) lines.push(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.status ?? 'no response'}, ${r.ms} ms]${r.ok ? '' : `  ${r.error}`}`);
  const failed = report.results.filter(r => !r.ok).length;
  lines.push(report.ok ? `All ${report.results.length} checks passed.` : `${failed} of ${report.results.length} checks failed.`);
  return lines.join('\n');
}

export function parseArgs(argv) {
  const options = { url: DEFAULT_URL, attempts: 6, delayMs: 3000, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    const value = () => inline ?? argv[++i];
    if (flag === '--url') options.url = value();
    else if (flag === '--attempts') options.attempts = Number(value());
    else if (flag === '--delay') options.delayMs = Number(value());
    else if (flag === '--json') options.json = true;
    else if (flag === '--help' || flag === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!/^https?:\/\//.test(options.url ?? '')) throw new Error('--url must be an http(s) URL');
  if (!Number.isInteger(options.attempts) || options.attempts < 1) throw new Error('--attempts must be a positive integer');
  if (!Number.isFinite(options.delayMs) || options.delayMs < 0) throw new Error('--delay must be a non-negative number of milliseconds');
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log('Usage: node scripts/verify-live.mjs [--url URL] [--attempts N] [--delay MS] [--json]');
    } else {
      const report = await runWithRetries(options.url, { attempts: options.attempts, delayMs: options.delayMs, log: options.json ? () => {} : console.error });
      console.log(options.json ? JSON.stringify(report, null, 2) : formatReport(report));
      process.exitCode = report.ok ? 0 : 1;
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}
