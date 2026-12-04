// Calendar dates and measurement timestamps are UTC throughout the notebook.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoWeek } from './common.mjs';
import { validInstant } from './policy.mjs';

const dataRoot = fileURLToPath(new URL('../data/', import.meta.url));
const runsRoot = path.join(dataRoot, 'runs');

export const weeklyResultFile = /^(browser|sandbox)-[a-z0-9-]+\.json$/;
export const publishedSnapshotFile = /^(browser|sandbox)-[a-z0-9-]+-[a-f0-9]{64}\.json$/;
export function isDiagnosticResult(run) {
  return run.result_scope === 'diagnostic' || (Number.isInteger(run.requested_runs) && run.requested_runs < 10);
}

export function guardWeeklyBatch({ selection, runs, checkOnly = false, force = false, now = new Date(), data = dataRoot }) {
  if (selection !== 'all' || runs !== 10 || checkOnly || force) return;
  const week = isoWeek(now);
  const snapshots = path.join(data, 'published-benchmarks', week);
  const raw = path.join(data, 'runs', week);
  const archived = fs.existsSync(snapshots) && fs.readdirSync(snapshots).some(file => publishedSnapshotFile.test(file));
  const hasPublicRun = () => fs.existsSync(raw) && fs.readdirSync(raw)
    .filter(file => weeklyResultFile.test(file))
    .some(file => !isDiagnosticResult(JSON.parse(fs.readFileSync(path.join(raw, file), 'utf8'))));
  if (archived || hasPublicRun()) {
    throw new Error(`Public weekly batch refused. ${week} already has published benchmark results. Set force to run again.`);
  }
}

export function measurementDates(root = runsRoot) {
  const dates = {};
  for (const week of fs.readdirSync(root).filter(name => /^\d{4}-W\d{2}$/.test(name))) {
    for (const file of fs.readdirSync(path.join(root, week)).filter(name => weeklyResultFile.test(name))) {
      const run = JSON.parse(fs.readFileSync(path.join(root, week, file), 'utf8'));
      if (isDiagnosticResult(run)) continue;
      if (!validInstant(run.date) || isoWeek(new Date(run.date)) !== week || file !== run.kind + '-' + run.provider + '.json' || !Array.isArray(run.samples) || !run.samples.length) throw Error('Invalid weekly measurement: ' + file);
      if (!dates[run.provider] || Date.parse(run.date) > Date.parse(dates[run.provider])) dates[run.provider] = run.date;
    }
  }
  return dates;
}

// A measurement in Q4 covers Q1's look-back. It becomes due on April 1
// if Q1 ends without a newer measurement. Unserved requests stay due.
export function scheduleFor(ids, configured, dates = measurementDates(), now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return Object.fromEntries(ids.map(id => {
    const measured = dates[id];
    const last = measured ? new Date(measured) : null;
    const regular = last && new Date(Date.UTC(last.getUTCFullYear(), Math.floor(last.getUTCMonth() / 3) * 3 + 6, 1)).toISOString().slice(0, 10);
    const request = configured[id]?.early_retest;
    if (request && (!validInstant(request.requested_at) || !['vendor_request', 'major_product_change', 'major_pricing_change'].includes(request.reason))) throw Error('Invalid early re-test request: ' + id);
    const early = request && (!last || Date.parse(request.requested_at) > +last) ? request.requested_at.slice(0, 10) : null;
    const due = [regular, early].filter(Boolean).sort()[0] ?? null;
    const queue = !last ? 'new' : early && Date.parse(request.requested_at) <= +now ? 'early' : regular <= today ? 'quarterly' : 'current';
    return [id, { last_tested: last?.toISOString().slice(0, 10) ?? null, next_due: due,
      next_retest: due ? 'Q' + Math.ceil(Number(due.slice(5, 7)) / 3) + ' ' + due.slice(0, 4) : null, queue }];
  }));
}

export function dueProviders(enrolled, now = new Date()) {
  const schedule = scheduleFor(Object.keys(enrolled), enrolled, measurementDates(), now);
  return Object.fromEntries(Object.entries(enrolled).filter(([id]) => schedule[id].queue !== 'current'));
}
