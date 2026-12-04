import { BenchmarkError, redact } from '../common.mjs';
import { browserlessContract } from '../billing-contracts.mjs';
import { cloudbrowserAdapter } from './cloudbrowser.mjs';
import { solariAdapter } from './solari.mjs';
import { browserUseAdapter } from './browser-use.mjs';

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

function session(data, field, release) {
  // A missing URL must still return its release callback, so finally can clean it up.
  if (!data.id && !data.session_id) throw new BenchmarkError(`Create response missing session id: ${redact(JSON.stringify(data)).slice(0, 500)}`);
  return { cdp: data[field], release, response: data };
}

// Contracts checked against the providers' official Node SDKs (see README).
export function adapters(env = process.env, fetcher = fetch) {
  const api = (url, opts) => request(url, opts, fetcher);
  const bbHeaders = { 'X-BB-API-Key': env.BROWSERBASE_API_KEY };
  const kernelHeaders = { Authorization: `Bearer ${env.KERNEL_API_KEY}` };
  const hyperHeaders = { 'x-api-key': env.HYPERBROWSER_API_KEY };
  const steelHeaders = { 'steel-api-key': env.STEEL_API_KEY };
  return {
    solari: solariAdapter({ apiKey: env.SOLARI_API_KEY }, fetcher),
    'browser-use-cloud': browserUseAdapter({ apiKey: env.BROWSER_USE_API_KEY }, fetcher),
    cloudbrowser: cloudbrowserAdapter({ apiKey: env.CLOUDBROWSER_API_KEY }, fetcher),
    browserbase: { env: ['BROWSERBASE_API_KEY', 'BROWSERBASE_PROJECT_ID'], minIntervalMs: 13000, create: async () => {
      const data = await api('https://api.browserbase.com/v1/sessions', { method: 'POST', headers: bbHeaders,
        body: { projectId: env.BROWSERBASE_PROJECT_ID, timeout: 300 } });
      return session(data, 'connectUrl', () => api(`https://api.browserbase.com/v1/sessions/${encodeURIComponent(data.id)}`,
        { method: 'POST', headers: bbHeaders, body: { projectId: env.BROWSERBASE_PROJECT_ID, status: 'REQUEST_RELEASE' } }));
    } },
    browserless: { env: ['BROWSERLESS_TOKEN'], create: async () => ({
      cdp: `${browserlessContract.endpoint}?token=${encodeURIComponent(env.BROWSERLESS_TOKEN)}&timeout=${browserlessContract.timeout_ms}`,
      // Connection sessions end on disconnect; no persistent session is created.
      release: async () => {},
    }) },
    steel: { env: ['STEEL_API_KEY'], create: async () => {
      const data = await api('https://api.steel.dev/v1/sessions', { method: 'POST', headers: steelHeaders, body: { timeout: 300000 } });
      const handle = session(data, 'websocketUrl', () => api(`https://api.steel.dev/v1/sessions/${encodeURIComponent(data.id)}/release`,
        { method: 'POST', headers: steelHeaders, allowGone: true }));
      const ws = new URL('wss://connect.steel.dev');
      ws.searchParams.set('apiKey', env.STEEL_API_KEY);
      ws.searchParams.set('sessionId', data.id);
      handle.cdp = ws.toString();
      return handle;
    } },
    hyperbrowser: { env: ['HYPERBROWSER_API_KEY'], create: async () => {
      const data = await api('https://api.hyperbrowser.ai/api/session', { method: 'POST', headers: hyperHeaders, body: {} });
      return session(data, 'wsEndpoint', () => api(`https://api.hyperbrowser.ai/api/session/${encodeURIComponent(data.id)}/stop`,
        { method: 'PUT', headers: hyperHeaders, allowGone: true }));
    } },
    kernel: { env: ['KERNEL_API_KEY'], create: async () => {
      const data = await api('https://api.onkernel.com/browsers', { method: 'POST', headers: kernelHeaders, body: { timeout_seconds: 300 } });
      return session(data, 'cdp_ws_url', () => api(`https://api.onkernel.com/browsers/${encodeURIComponent(data.session_id ?? data.id)}`,
        { method: 'DELETE', headers: kernelHeaders, allowGone: true }));
    } },
  };
}
