import { BenchmarkError, errorKind } from '../common.mjs';
import { browserUseContract } from '../billing-contracts.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

// Official wire contract: https://docs.browser-use.com/cloud/browser/quickstart
// CDP URLs can carry credentials; keep them only in memory for connectOverCDP.
export { browserUseContract } from '../billing-contracts.mjs';

export function browserUseAdapter({ apiKey } = {}, fetcher = fetch, { wait = sleep, clock = () => Date.now() } = {}) {
  let unconfirmedCreate = false, pendingId;
  const api = async (path, method = 'GET', body) => {
    let response;
    try {
      response = await fetcher(browserUseContract.endpoint + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(30000),
        headers: { 'X-Browser-Use-API-Key': apiKey, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new BenchmarkError(`Browser Use API HTTP ${response.status}`, undefined, response.status);
      }
      if (response.status === 204) return {};
      return await response.json();
    } catch (error) {
      if (error instanceof BenchmarkError) throw error;
      throw new BenchmarkError('Browser Use API request failed', errorKind(error));
    }
  };
  return {
    env: ['BROWSER_USE_API_KEY'], optional: true, closeTimeoutMs: 10000,
    safeError: (error, stage) => new BenchmarkError(`Browser Use ${stage} failed${Number.isInteger(error.status) ? ` (HTTP ${error.status})` : ''}`, errorKind(error), error.status),
    releasePending: async () => {
      if (pendingId) { const id=pendingId;pendingId=undefined;await api(`/browsers/${encodeURIComponent(id)}`,'PATCH',{action:'stop'}); }
      if (unconfirmedCreate) throw new BenchmarkError('Browser Use create outcome unknown; cleanup review required', 'other');
    },
    create: async () => {
      unconfirmedCreate = true;
      let data;
      try {
        data = await api('/browsers', 'POST', {
          timeout: browserUseContract.timeout_minutes,
          proxyCountryCode: browserUseContract.proxyCountryCode,
          solveCaptchas: browserUseContract.solveCaptchas,
          enableRecording: browserUseContract.enableRecording,
        });
      } catch (error) {
        if (error.status) unconfirmedCreate = false;
        throw error;
      }
      if (typeof data?.id !== 'string' || !/^[A-Za-z0-9-]{1,200}$/.test(data.id)) {
        throw new BenchmarkError('Browser Use create response missing valid browser ID', 'harness');
      }
      unconfirmedCreate = false;
      pendingId = data.id;
      const path = `/browsers/${encodeURIComponent(data.id)}`;
      const deadline=clock()+browserUseContract.ready_timeout_ms;
      if (process.env.BENCH_RESULT_SCOPE === 'diagnostic') {
        console.log('browser-use-cloud create response shape', JSON.stringify(responseShape(data)));
      }
      while (!safeCdp(data?.cdpUrl)) {
        if (data?.status==='stopped' || clock()>=deadline) throw new BenchmarkError('Browser Use browser did not become CDP-ready', 'timeout');
        await wait(browserUseContract.ready_poll_ms);
        data=await api(path);
      }
      const handle = {
        // Do not retain the raw API response or credential-bearing CDP URL in receipts.
        cdp: data.cdpUrl, response: {}, signal: AbortSignal.timeout(browserUseContract.timeout_minutes * 60000),
        release: async () => { await api(path, 'PATCH', { action: 'stop' }); },
      };
      // Browser Use returns either a WebSocket endpoint or an HTTPS CDP
      // discovery endpoint. Playwright connectOverCDP supports both forms.
      // Query credentials are permitted, but userinfo and other schemes are not.
      try {
        const cdp = new URL(handle.cdp);
        if (!['wss:', 'https:'].includes(cdp.protocol) || !cdp.hostname || cdp.username || cdp.password) handle.cdp = undefined;
      } catch { handle.cdp = undefined; }
      pendingId=undefined;
      return handle;
    },
  };
}

function safeCdp(value) {
  if(typeof value!=='string')return false;
  try{const url=new URL(value);return ['wss:','https:'].includes(url.protocol)&&Boolean(url.hostname)&&!url.username&&!url.password;}
  catch{return false;}
}

function responseShape(data) {
  const shape = Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) =>
    [key, value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value]));
  if (typeof data?.cdpUrl === 'string') {
    try { shape.cdpUrlProtocol = new URL(data.cdpUrl).protocol; }
    catch { shape.cdpUrlProtocol = 'invalid'; }
  }
  return shape;
}
