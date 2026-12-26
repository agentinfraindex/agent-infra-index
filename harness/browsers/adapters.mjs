// @ts-check
import { BenchmarkError, redact } from '../common.mjs';
import { browserlessContract } from '../billing-contracts.mjs';
import { cloudbrowserAdapter } from './cloudbrowser.mjs';
import { solariAdapter } from './solari.mjs';
import { browserUseAdapter } from './browser-use.mjs';

/**
 * @param {string} url
 * @param {{method?: string, headers?: Record<string, string>, body?: unknown, allowGone?: boolean}} [options]
 */
export async function request(url, { method = 'GET', headers = {}, body, allowGone = false } = {}, fetcher = fetch) {
  const response = await fetcher(url, { method, headers: { 'Content-Type': 'application/json', ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  if (allowGone && response.status === 404) return {};
  if (!response.ok) throw new BenchmarkError(`HTTP ${response.status}: ${redact(text).slice(0, 500)}`, undefined, response.status);
  if (!text) return {};
  try { return JSON.parse(text); }
  catch { throw new BenchmarkError(`HTTP ${response.status}: expected JSON response`, 'other', response.status); }
}

/**
 * @typedef {object} BrowserSessionHandle
 * @property {string | undefined} cdp
 * @property {() => Promise<unknown>} release
 * @property {Record<string, unknown>} [response]
 * @property {AbortSignal} [signal]
 */

/**
 * @param {Record<string, unknown>} data
 * @param {string | ((id: string) => string)} endpoint
 * @param {(id: string) => Promise<unknown>} release
 * @param {'id' | 'session_id'} [primary]
 * @returns {BrowserSessionHandle}
 */
function session(data, endpoint, release, primary = 'id') {
  const ids = primary === 'session_id' ? [data?.session_id, data?.id] : [data?.id, data?.session_id];
  const id = ids.find(value => typeof value === 'string' && value.trim() && value !== '.' && value !== '..');
  if (typeof id !== 'string') throw new BenchmarkError('Create response missing session id');
  // A missing URL must still return its release callback, so finally can clean it up.
  const cdp = typeof endpoint === 'function' ? endpoint(id) : data[endpoint];
  return { cdp: typeof cdp === 'string' ? cdp : undefined, release: () => release(id), response: data };
}

// Contracts checked against the providers' official Node SDKs (see README).
export function adapters(env = process.env, fetcher = fetch) {
  /** @type {typeof request} */
  const api = (url, opts) => request(url, opts, fetcher);
  // The runner checks the selected adapter's required keys before creation.
  const bbHeaders = { 'X-BB-API-Key': /** @type {string} */ (env.BROWSERBASE_API_KEY) };
  const kernelHeaders = { Authorization: `Bearer ${env.KERNEL_API_KEY}` };
  const hyperHeaders = { 'x-api-key': /** @type {string} */ (env.HYPERBROWSER_API_KEY) };
  const steelHeaders = { 'steel-api-key': /** @type {string} */ (env.STEEL_API_KEY) };
  return {
    solari: solariAdapter({ apiKey: env.SOLARI_API_KEY }, fetcher),
    'browser-use-cloud': browserUseAdapter({ apiKey: env.BROWSER_USE_API_KEY }, fetcher),
    cloudbrowser: cloudbrowserAdapter({ apiKey: env.CLOUDBROWSER_API_KEY }, fetcher),
    browserbase: { env: ['BROWSERBASE_API_KEY', 'BROWSERBASE_PROJECT_ID'], minIntervalMs: 13000, create: async () => {
      const data = await api('https://api.browserbase.com/v1/sessions', { method: 'POST', headers: bbHeaders,
        body: { projectId: env.BROWSERBASE_PROJECT_ID, timeout: 300 } });
      return session(data, 'connectUrl', id => api(`https://api.browserbase.com/v1/sessions/${encodeURIComponent(id)}`,
        { method: 'POST', headers: bbHeaders, body: { projectId: env.BROWSERBASE_PROJECT_ID, status: 'REQUEST_RELEASE' } }));
    } },
    browserless: { env: ['BROWSERLESS_TOKEN'], create: async () => ({
      cdp: `${browserlessContract.endpoint}?token=${encodeURIComponent(/** @type {string} */ (env.BROWSERLESS_TOKEN))}&timeout=${browserlessContract.timeout_ms}`,
      // Connection sessions end on disconnect; no persistent session is created.
      release: async () => {},
    }) },
    steel: { env: ['STEEL_API_KEY'], create: async () => {
      const data = await api('https://api.steel.dev/v1/sessions', { method: 'POST', headers: steelHeaders, body: { timeout: 300000 } });
      return session(data, id => {
        const ws = new URL('wss://connect.steel.dev');
        ws.searchParams.set('apiKey', /** @type {string} */ (env.STEEL_API_KEY));
        ws.searchParams.set('sessionId', id);
        return ws.toString();
      }, id => api(`https://api.steel.dev/v1/sessions/${encodeURIComponent(id)}/release`,
        { method: 'POST', headers: steelHeaders, allowGone: true }));
    } },
    hyperbrowser: { env: ['HYPERBROWSER_API_KEY'], create: async () => {
      const data = await api('https://api.hyperbrowser.ai/api/session', { method: 'POST', headers: hyperHeaders, body: {} });
      return session(data, 'wsEndpoint', id => api(`https://api.hyperbrowser.ai/api/session/${encodeURIComponent(id)}/stop`,
        { method: 'PUT', headers: hyperHeaders, allowGone: true }));
    } },
    kernel: { env: ['KERNEL_API_KEY'], create: async () => {
      const data = await api('https://api.onkernel.com/browsers', { method: 'POST', headers: kernelHeaders, body: { timeout_seconds: 300 } });
      return session(data, 'cdp_ws_url', id => api(`https://api.onkernel.com/browsers/${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: kernelHeaders, allowGone: true }), 'session_id');
    } },
  };
}
