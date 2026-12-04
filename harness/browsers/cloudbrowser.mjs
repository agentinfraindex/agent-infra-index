import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { BenchmarkError, errorKind } from '../common.mjs';

const BASE = 'https://cloudbrowser.tv/api/v1';
const PREFIX = 'aii-bench-';
export const cloudbrowserPolicy = Object.freeze({ maxRuns: 10, periodCapSeconds: 1800,
  estimateSeconds: 180, sessionMs: 120000, cleanupMs: 40000 });

// This factory receives only this provider's credential. No SDK, subprocess,
// ambient environment, cookies, remote instructions or raw-response logging.
export function cloudbrowserAdapter({ apiKey }, fetcher = fetch,
  { wait = sleep, clock = () => Date.now(), uuid = randomUUID, pollMs = 1000,
    sessionMs = cloudbrowserPolicy.sessionMs } = {}) {
  const pending = new Set();
  let uncertainCreate = false;
  let lastDeleteResult = null;
  const safeError = (error, stage) => {
    const classified = errorKind(error);
    const kind = ['harness', 'auth', 'quota', 'vendor_5xx', 'timeout', 'validation', 'reference', 'other'].includes(classified) ? classified : 'other';
    return new BenchmarkError(`Cloudbrowser ${stage} failed (${kind})`, kind,
      Number.isInteger(error.status) ? error.status : undefined);
  };
  const invalid = () => new BenchmarkError('Cloudbrowser returned an invalid response', 'harness');
  const identifier = value => {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(value)) throw invalid();
    return value;
  };
  async function api(route, { method = 'GET', body, signal, gone = false, empty = false,
    withStatus = false, headers = {} } = {}) {
    if (!apiKey) throw new BenchmarkError('Cloudbrowser credentials not configured', 'harness');
    try {
      const response = await fetcher(BASE + route, { method, redirect: 'error',
        headers: { Authorization: `Bearer ${apiKey}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) });
      if (gone && response.status === 404) return null;
      // Bound untrusted responses and never include their text in errors.
      const reader = response.body?.getReader();
      if (!reader) {
        if (response.ok && empty) return withStatus ? { status: response.status, data: {} } : {};
        throw response.ok ? invalid() : new BenchmarkError('Cloudbrowser HTTP error', undefined, response.status);
      }
      let text = '', size = 0;
      const decoder = new TextDecoder();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 65536) throw invalid();
          text += decoder.decode(value, { stream: true });
        }
      } finally { await reader.cancel(); }
      text += decoder.decode();
      if (!response.ok) {
        let code;
        try {
          const parsed = JSON.parse(text);
          if (typeof parsed?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(parsed.code)) code = parsed.code;
        } catch { /* Raw vendor errors are never retained. */ }
        const error = new BenchmarkError('Cloudbrowser HTTP error', undefined, response.status);
        if (code) error.operationCode = code;
        throw error;
      }
      const data = empty && text.length === 0 ? {} : JSON.parse(text);
      return withStatus ? { status: response.status, data } : data;
    } catch (error) { throw safeError(error, 'API request'); }
  }
  async function poll(operation, signal) {
    const id = identifier(operation?.id);
    const deadline = clock() + 30000;
    for (;;) {
      if (operation.status === 'succeeded') return operation;
      if (operation.status === 'failed') {
        const code = typeof operation.error?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(operation.error.code)
          ? operation.error.code : null;
        const error = new BenchmarkError(`Cloudbrowser operation failed${code ? ` (${code})` : ''}`, 'other');
        if (code) error.operationCode = code;
        throw error;
      }
      if (clock() >= deadline || signal.aborted) throw new BenchmarkError('Cloudbrowser operation timed out', 'timeout');
      await wait(pollMs, undefined, { signal });
      operation = await api(`/operations/${id}`, { signal });
    }
  }
  async function waitForBrowserStatus(id, expected, signal) {
    const deadline = clock() + 30000;
    for (;;) {
      const browser = await api(`/browsers/${id}`, { signal, gone: true });
      if (!browser || expected.includes(browser.status)) return browser;
      if (clock() >= deadline || signal.aborted) {
        throw new BenchmarkError('Cloudbrowser state transition timed out', 'timeout');
      }
      await wait(pollMs, undefined, { signal });
    }
  }
  async function remove(id) {
    const signal = AbortSignal.timeout(cloudbrowserPolicy.cleanupMs);
    id = identifier(id);
    try {
      // The published contract says DELETE stops connections, but the live API
      // rejects it while running. Pause first, then use DELETE as the terminal
      // grant-revoking operation. Only create/fork accept Idempotency-Key.
      const browser = await api(`/browsers/${id}`, { signal, gone: true });
      if (!browser) { pending.delete(id); return null; }
      if (browser.status !== 'paused' && browser.status !== 'failed') {
        const paused = await api(`/browsers/${id}/pause`, { method: 'POST', signal });
        await poll(paused, signal);
        // A completed operation can precede the observable browser state.
        // Do not issue terminal DELETE until the pause is actually visible.
        await waitForBrowserStatus(id, ['paused', 'failed'], signal);
      }
      const accepted = await api(`/browsers/${id}`, { method: 'DELETE', signal, gone: true, withStatus: true });
      if (!accepted) { pending.delete(id); return null; }
      lastDeleteResult = { httpStatus: accepted.status, operationStatus: accepted.data?.status ?? null };
      const completed = await poll(accepted.data, signal);
      lastDeleteResult = { httpStatus: accepted.status, operationStatus: completed.status };
    } catch (error) {
      const status = Number.isInteger(error.status) ? ` HTTP ${error.status}` : '';
      const code = typeof error.operationCode === 'string' ? ` ${error.operationCode}` : '';
      throw new BenchmarkError(`Cloudbrowser delete failed${status}${code}`, errorKind(error), error.status);
    }
    pending.delete(id);
    return lastDeleteResult;
  }
  async function sweep() {
    if (!apiKey) return;
    // Lists can contain human browsers: only the dedicated harness prefix is owned.
    const data = await api('/browsers');
    const browsers = Array.isArray(data) ? data : data?.browsers ?? data?.items;
    if (!Array.isArray(browsers)) throw invalid();
    let failed;
    for (const browser of browsers) {
      if (typeof browser?.name !== 'string' || !browser.name.startsWith(PREFIX)) continue;
      try { await remove(browser.id); } catch (error) { failed = error; }
    }
    if (failed) throw failed;
    uncertainCreate = false;
  }
  return {
    env: ['CLOUDBROWSER_API_KEY'], optional: true, maxRuns: cloudbrowserPolicy.maxRuns,
    get lastDeleteResult() { return lastDeleteResult ? { ...lastDeleteResult } : null; },
    safeError, sweep, requireDefaultContext: true, fixedFixture: true, closeTimeoutMs: 5000,
    async beforeRun() {
      if (!apiKey) return 'credentials_not_configured';
      const usage = await api('/usage');
      const fields = ['usedSeconds', 'includedSeconds', 'remainingSeconds', 'runningBrowsers', 'concurrencyLimit'];
      if (!fields.every(k => Number.isFinite(usage?.[k]) && usage[k] >= 0)
        || !Number.isInteger(usage.runningBrowsers) || usage.includedSeconds !== 3600
        || usage.concurrencyLimit !== 1 || usage.usedSeconds + usage.remainingSeconds > usage.includedSeconds + 1) return 'cloudbrowser_usage_unverified';
      if (usage.runningBrowsers >= usage.concurrencyLimit) return 'cloudbrowser_concurrency_limit';
      if (usage.usedSeconds + cloudbrowserPolicy.estimateSeconds > cloudbrowserPolicy.periodCapSeconds
        || usage.remainingSeconds < cloudbrowserPolicy.estimateSeconds) return 'cloudbrowser_usage_cap';
      return null;
    },
    async create() {
      const signal = AbortSignal.timeout(sessionMs);
      const nonce = uuid();
      uncertainCreate = true; // A failed POST can have created a browser server-side.
      const operation = await api('/browsers', { method: 'POST', signal,
        headers: { 'Idempotency-Key': nonce }, body: { name: PREFIX + nonce, autoPause: true } });
      const id = identifier(operation?.browserId);
      pending.add(id);
      uncertainCreate = false;
      await poll(operation, signal);
      const grant = await api(`/browsers/${id}/grants`, { method: 'POST', signal,
        body: { audience: 'cdp', name: PREFIX + 'cdp' } });
      let url;
      try { url = new URL(grant?.cdpUrl); } catch { throw invalid(); }
      if (url.protocol !== 'wss:' || url.username || url.password) throw invalid();
      // The grant and URL are deliberately absent from response/result metadata.
      return { cdp: grant.cdpUrl, signal, response: {}, release: () => remove(id) };
    },
    async releasePending() {
      let failed;
      for (const id of pending) { try { await remove(id); } catch (error) { failed = error; } }
      if (uncertainCreate) { try { await sweep(); } catch (error) { failed = error; } }
      if (failed) throw failed;
    },
  };
}
