import { chromium } from 'playwright';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { adapters } from './adapters.mjs';
import { BenchmarkError, failure, writeResult, outputDirectory } from '../common.mjs';
import { pauseReason } from '../policy.mjs';

const KEYS = ['create_ms', 'fixture_ms', 'real_ms', 'extract_shot_ms', 'total_ms'];
const FIXTURE = process.env.FIXTURE_URL || 'https://agentinfraindex.com/fixture.html';

// A lifecycle deadline covers setup and all page actions; cleanup has its own
// independent deadline so a timed-out workload cannot suppress DELETE.
async function bounded(action, signal, late) {
  if (!signal) return action();
  signal.throwIfAborted();
  let abort;
  const work = Promise.resolve().then(action);
  const stopped = new Promise((_, reject) => {
    abort = () => reject(new BenchmarkError('Browser lifecycle timed out', 'timeout'));
    signal.addEventListener('abort', abort, { once: true });
  });
  try { return await Promise.race([work, stopped]); }
  catch (error) {
    if (signal.aborted && late) work.then(late, () => {}).catch(() => {});
    throw error;
  } finally { signal.removeEventListener('abort', abort); }
}

export async function once(adapter, connect = ws => chromium.connectOverCDP(ws, { timeout: 30000 })) {
  const t0 = performance.now();
  let handle, browser, sample, stage = 'create';
  const failed = (error, at) => failure(adapter.safeError ? adapter.safeError(error, at) : error, at);
  try {
    handle = await adapter.create();
    if (typeof handle.cdp !== 'string' || !/^(?:wss|https):\/\//.test(handle.cdp)) throw new BenchmarkError('Create response missing a valid remote CDP URL');
    stage = 'connect';
    browser = await bounded(() => connect(handle.cdp), handle.signal, late => late.close());
    const t1 = performance.now();
    stage = 'workload';
    if (adapter.requireDefaultContext && !browser.contexts()[0]) throw new BenchmarkError('Default browser context missing', 'harness');
    const ctx = browser.contexts()[0] || await browser.newContext();
    await bounded(async () => {
      const page = ctx.pages()[0] || await ctx.newPage();
      page.setDefaultTimeout(30000);
      const fixtureResponse = await page.goto(adapter.fixedFixture ? 'https://agentinfraindex.com/fixture.html' : FIXTURE, { waitUntil: 'load', timeout: 30000 });
      if (!fixtureResponse?.ok()) throw new BenchmarkError(`Fixture returned HTTP ${fixtureResponse?.status()}`, 'harness');
      const t2 = performance.now();
      const fx = await page.$$eval('li.t', e => e.length);
      const realResponse = await page.goto('https://news.ycombinator.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!realResponse?.ok()) throw new BenchmarkError(`Reference page returned HTTP ${realResponse?.status()}`, 'reference');
      const t3 = performance.now();
      const titles = await page.$$eval('.titleline > a', e => e.map(x => x.textContent));
      await page.screenshot({ fullPage: true, timeout: 30000 });
      const t4 = performance.now();
      if (fx !== 30 || titles.length !== 30) throw new BenchmarkError(`Expected 30 fixture items and 30 reference titles; got ${fx} and ${titles.length}`, 'validation');
      sample = { ok: true, create_ms: t1 - t0, fixture_ms: t2 - t1, real_ms: t3 - t2,
        extract_shot_ms: t4 - t3, total_ms: t4 - t0, fixture_titles: fx, real_titles: titles.length };
    }, handle.signal);
  } catch (error) { sample = { ok: false, ...failed(error, stage) }; }
  finally {
    let disconnectError;
    try { await bounded(() => browser?.close(), adapter.closeTimeoutMs ? AbortSignal.timeout(adapter.closeTimeoutMs) : undefined); } catch (error) { disconnectError = error; }
    try {
      await handle?.release();
      if (!handle) await adapter.releasePending?.();
      if (disconnectError && !handle?.response) throw disconnectError;
    } catch (error) {
      const cleanup = failed(error, 'release');
      sample = { ...sample, ok: false, cleanup_error: cleanup.error, cleanup_error_kind: cleanup.error_kind,
        ...(!sample?.error ? cleanup : {}) };
    }
  }
  return sample;
}

export async function runBatch(adapter, runs, run = once, wait = sleep, clock = () => performance.now()) {
  const samples = [];
  const started = clock();
  let nextStart = 0;
  delete adapter.stopReason;
  delete adapter.cleanupError;
  try {
    for (let i = 0; i < runs; i++) {
      if (i >= (adapter.maxRuns ?? Infinity)) { adapter.stopReason = 'cloudbrowser_run_cap'; break; }
      const delay = Math.max(0, nextStart - clock());
      if (delay) await wait(delay);
      if (clock() - started >= 8 * 60000) break;
      nextStart = clock() + (adapter.minIntervalMs ?? 0);
      const reason = await adapter.beforeRun?.();
      if (reason) { adapter.stopReason = reason; break; }
      const sample = await run(adapter);
      samples.push(sample);
      const pause = pauseReason(samples, { elapsedMs: clock() - started });
      if (pause) { adapter.stopReason = pause; break; }
    }
  } finally {
    try { await adapter.sweep?.(); }
    catch (error) {
      adapter.stopReason = 'cleanup_failed';
      adapter.cleanupError = failure(adapter.safeError ? adapter.safeError(error, 'sweep') : error, 'release');
      const last = samples.at(-1);
      if (last) Object.assign(last, { ok: false, cleanup_error: adapter.cleanupError.error,
        cleanup_error_kind: adapter.cleanupError.error_kind });
    }
  }
  return samples;
}

export async function main() {
  const selected = process.argv.slice(2);
  if (selected.length !== 1 || process.env.BENCH_ALLOW_PAID !== '1') throw new Error('Select one provider and set BENCH_ALLOW_PAID=1 after reviewing its costs.');
  const adapter = adapters()[selected[0]];
  const runs = Number(process.env.BENCH_RUNS || 10);
  if (!adapter || !Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error('Invalid provider or sample count');
  if (adapter.env.some(key => !process.env[key])) throw new Error('Configure the selected provider credentials');
  outputDirectory();
  const samples = await runBatch(adapter, runs);
  if (!samples.length) throw new Error('No samples recorded; check provider limits');
  writeResult('browser', selected[0], samples, KEYS, { min_create_interval_ms: adapter.minIntervalMs ?? 0, stop_reason: adapter.stopReason ?? null });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(failure(error, 'harness')); process.exitCode = 1; });
}
