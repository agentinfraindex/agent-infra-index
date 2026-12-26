// @ts-check
/** @import { BenchmarkResult, BenchmarkSample, BenchmarkStopReason, BenchmarkMetric } from './types/benchmark.ts' */
/** @import { BenchmarkCoverage } from './types/coverage.ts' */
/** @typedef {{ week: string, checked_at: string, providers: {id: string, disposition: string, reason: string | null}[] }} CoverageRecord */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repositoryRoot } from './repository-root.mjs';
import { redact, summarize, isoWeek } from '../../../harness/common.mjs';
import { validInstant } from '../../../harness/policy.mjs';
import { weeklyResultFile, isDiagnosticResult } from '../../../harness/cadence.mjs';
import { coverageState } from '../../../harness/coverage.mjs';
const readCoverage = () => [];

export const dataRoot = fileURLToPath(new URL('data/runs/', repositoryRoot));
const providers = JSON.parse(fs.readFileSync(new URL('harness/providers.json', repositoryRoot), 'utf8'));
/** @type {BenchmarkMetric[]} */
const metrics = ['create_ms', 'total_ms', 'exec_ms', 'pip_ms', 'cpu_ms', 'io_ms', 'fixture_ms', 'real_ms', 'extract_shot_ms'];
/** @type {ReadonlySet<string | undefined>} */
const kinds = new Set(['harness', 'auth', 'quota', 'vendor_5xx', 'timeout', 'validation', 'reference', 'other']);

/** @satisfies {Record<BenchmarkStopReason, string>} */
export const stopLabels = Object.freeze({
  cleanup_failed: 'resource cleanup failed',
  quota_reached: 'the account returned a quota or rate limit',
  credentials_rejected: 'the account rejected authentication',
  three_consecutive_failures: 'three consecutive samples failed',
  batch_runtime_limit: 'the next sample exceeded the batch admission window',
  cloudbrowser_usage_cap: 'the next sample would exceed the Cloudbrowser usage allowance',
  cloudbrowser_concurrency_limit: 'the Cloudbrowser concurrent browser limit was reached',
  cloudbrowser_usage_unverified: 'Cloudbrowser usage could not be verified',
  cloudbrowser_run_cap: 'the Cloudbrowser sample limit was reached',
});

/**
 * @param {BenchmarkResult} result
 * @param {string} providerName
 */
export function referenceFailureNote(result, providerName) {
  const failed = result.samples.filter(sample => !sample.ok && sample.error_kind === 'reference').length;
  if (!failed) return null;
  const completed = result.samples.filter(sample => sample.ok).length;
  return `${failed} reference-page ${failed === 1 ? 'error interrupted' : 'errors interrupted'} the workload. These are reference-site failures, not recorded ${providerName} errors. Timings use only the ${completed} completed ${completed === 1 ? 'sample' : 'samples'}; this batch does not establish ${providerName} reliability.`;
}

export function savedCoverageNote() { return null; }

/** @param {Pick<BenchmarkCoverage, 'unmeasured'> & {week: string, results: {name: string}[]}} coverage */
export function singleProviderNote(coverage) {
  if (coverage.results.length !== 1 || !coverage.unmeasured.length) return null;
  const name = coverage.results[0].name;
  const pending = coverage.unmeasured.every(item => item.reason === 'budget_review');
  return `Only one provider was measured in ${coverage.week}: ${name}. ${pending ? `The other ${coverage.unmeasured.length} ${coverage.unmeasured.length === 1 ? 'provider was' : 'providers were'} paused because ${coverage.unmeasured.length === 1 ? 'its account allowance' : 'their account allowances'} could not be verified.` : 'The other providers were not measured for the coverage reasons below.'} Coverage gaps are not provider failures.`;
}

// Publish only result fields, never arbitrary API responses or environment metadata.
/**
 * @param {BenchmarkResult} raw
 * @returns {BenchmarkResult}
 */
export function publicResult(raw) {
  if (isDiagnosticResult(raw)) throw new Error('Diagnostic results are private and cannot be exported as weekly evidence');
  /** @type {BenchmarkSample[]} */
  const samples = raw.samples.map(sample => {
    /** @type {BenchmarkSample} */
    const result = { ok: sample.ok === true };
    for (const key of /** @type {const} */ ([...metrics, 'fixture_titles', 'real_titles', 'http_status'])) {
      if (typeof sample[key] === 'number' && Number.isFinite(sample[key]) && sample[key] >= 0) result[key] = sample[key];
    }
    for (const key of /** @type {const} */ (['error', 'cleanup_error'])) if (typeof sample[key] === 'string') result[key] = redact(sample[key]).slice(0, 600);
    for (const key of /** @type {const} */ (['error_kind', 'cleanup_error_kind'])) if (kinds.has(sample[key])) result[key] = sample[key];
    if (typeof sample.stage === 'string' && ['create', 'connect', 'workload', 'release'].includes(sample.stage)) result.stage = sample.stage;
    return result;
  });
  return { schema_version: raw.schema_version ?? 1, methodology_version: raw.methodology_version ?? 1,
    kind: raw.kind, provider: raw.provider, date: raw.date,
    requested_runs: Number.isInteger(raw.requested_runs) ? raw.requested_runs : null,
    ...(raw.run_policy_version === 'allowances-v1' ? { run_policy_version: raw.run_policy_version } : {}),
    ...(typeof raw.stop_reason === 'string' && Object.hasOwn(stopLabels, raw.stop_reason) ? { stop_reason: raw.stop_reason } : {}),
    ...(Number.isFinite(raw.min_create_interval_ms) ? { min_create_interval_ms: raw.min_create_interval_ms } : {}),
    summary: summarize(samples, metrics), samples };
}

export function readWeeks(root = dataRoot) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter(name => /^\d{4}-W\d{2}$/.test(name) && fs.statSync(path.join(root, name)).isDirectory()).sort().reverse();
}

/**
 * @param {string} root
 * @param {string} week
 */
export function readWeekResults(root, week) {
    const results = [];
    for (const file of fs.readdirSync(path.join(root, week)).filter(name => weeklyResultFile.test(name))) {
      const raw = JSON.parse(fs.readFileSync(path.join(root, week, file), 'utf8'));
      if (isDiagnosticResult(raw)) throw new Error(`Diagnostic result found in weekly publication data: ${week}/${file}`);
      if (!providers[raw.provider] || providers[raw.provider].kind !== raw.kind || file !== `${raw.kind}-${raw.provider}.json` || !Array.isArray(raw.samples) || !validInstant(raw.date) || isoWeek(new Date(raw.date)) !== week) {
        throw new Error(`Invalid benchmark result: ${week}/${file}`);
      }
      const data = publicResult(raw);
      const passed = data.samples.filter(s => s.ok).length;
      const failures = Object.entries(data.summary.error_counts).map(([kind, count]) => `${count} ${kind === 'reference' ? 'reference page errors' : kind === 'other' ? 'unclassified' : kind.replaceAll('_', ' ')}`).join(', ');
      results.push({ ...data, ...providers[raw.provider], passed, recorded: data.samples.length,
        complete: data.samples.length === 10, qualified: data.samples.length === 10 && passed >= 9 && data.methodology_version === 2,
        failures, rawUrl: `/data/benchmarks/${week}/${file}` });
    }
    return results.sort((a, b) => a.name.localeCompare(b.name));
}

/** @param {string} slug */
export function loadProviderBenchmark(slug, root = dataRoot) {
  for (const week of readWeeks(root)) {
    const measured = readWeekResults(root, week).find(result => result.slug === slug);
    if (measured) return { ...measured, week };
  }
  return null;
}

// A saved week must never inherit a later week's testing pauses or coverage date.
/**
 * @param {string} week
 * @param {CoverageRecord[]} [coverage]
 */
export function loadWeekBenchmarks(week, root = dataRoot, coverage = root === dataRoot ? readCoverage() : [], now = new Date()) {
  if (!readWeeks(root).includes(week)) return null;
  const results = readWeekResults(root, week);
  if (!results.length) return null;
  const saved = { week, date: results.map(r => r.date).sort().at(-1), results };
  const state = coverageState(saved, coverage.filter(record => record.week === week), providers, now);
  const expected = results.length + state.unmeasured.length;
  return { ...saved, expected, complete: results.length === expected && results.every(r => r.complete), ...state };
}

/** @param {CoverageRecord[]} [coverage] */
export function loadBenchmarks(root = dataRoot, coverage = root === dataRoot ? readCoverage() : [], now = new Date()) {
  for (const week of readWeeks(root)) {
    const saved = loadWeekBenchmarks(week, root, coverage, now);
    if (saved) return { ...saved, ...coverageState(saved, coverage, providers, now) };
  }
  return null;
}

/** @param {number | null | undefined} value */
export function seconds(value) {
  return Number.isFinite(value) ? `${(/** @type {number} */ (value) / 1000).toFixed(2)} s` : '—';
}
