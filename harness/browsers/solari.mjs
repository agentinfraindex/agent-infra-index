import { BenchmarkError, errorKind } from '../common.mjs';

// Official wire contract: https://docs.getsolari.com/api-reference/browser
// Signed session IDs are credentials, including when they appear in URL paths.
export const solariContract = Object.freeze({
  endpoint: 'https://api.getsolari.com', timeout_seconds: 120,
  hourly_usd_credit: 0.15, reserve_seconds: 180,
  stealth: false, recording: false, proxy: false, captcha: false,
});

export function solariAdapter({ apiKey } = {}, fetcher = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  let unconfirmedCreate = false;
  const api = async (path, method = 'GET', body) => {
    let response;
    try {
      response = await fetcher(solariContract.endpoint + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(30000),
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new BenchmarkError(`Solari API HTTP ${response.status}`, response.status === 402 ? 'quota' : undefined, response.status);
      }
      if (response.status === 204) return {};
      return await response.json();
    } catch (error) {
      if (error instanceof BenchmarkError) throw error;
      throw new BenchmarkError('Solari API request failed', errorKind(error));
    }
  };
  return {
    env: ['SOLARI_API_KEY'], optional: true, fixedFixture: true, closeTimeoutMs: 10000,
    safeError: (error, stage) => new BenchmarkError(`Solari ${stage} failed${Number.isInteger(error.status) ? ` (HTTP ${error.status})` : ''}`, errorKind(error), error.status),
    releasePending: async () => {
      if (unconfirmedCreate) throw new BenchmarkError('Solari create outcome unknown; cleanup review required', 'other');
    },
    create: async () => {
      unconfirmedCreate = true;
      let data;
      try { data = await api('/sessions', 'POST', { timeoutSeconds: solariContract.timeout_seconds }); }
      catch (error) { if (error.status) unconfirmedCreate = false; throw error; }
      if (typeof data.sessionId !== 'string' || !/^[A-Za-z0-9_.-]{1,4096}$/.test(data.sessionId)) {
        throw new BenchmarkError('Solari create response missing valid session ID', 'harness');
      }
      unconfirmedCreate = false;
      const path = `/sessions/${encodeURIComponent(data.sessionId)}`;
      const handle = {
        // Never store the response, signed ID or endpoint in a benchmark receipt.
        cdp: data.cdpEndpoint, response: {},
        signal: AbortSignal.timeout(solariContract.timeout_seconds * 1000),
        release: async () => {
          await api(path, 'DELETE');
          for (let attempt = 0; attempt < 5; attempt++) {
            const state = await api(path);
            if (['released', 'expired'].includes(state.status)) return;
            if (attempt < 4) await wait(500);
          }
          throw new BenchmarkError('Solari release could not be confirmed', 'other');
        },
      };
      // once() must receive the release callback even if the CDP URL is missing.
      // An unexpected endpoint is rejected without ever connecting to it.
      try {
        const cdp = new URL(handle.cdp);
        if (cdp.protocol !== 'wss:' || cdp.hostname !== 'api.getsolari.com' || cdp.pathname !== `/cdp/${data.sessionId}` || cdp.username || cdp.password || cdp.port || cdp.search || cdp.hash) handle.cdp = undefined;
        const expires = Date.parse(data.expiresAt);
        if (!Number.isFinite(expires) || expires <= Date.now() || expires > Date.now() + solariContract.timeout_seconds * 1000 + 1000) handle.cdp = undefined;
      } catch { handle.cdp = undefined; }
      return handle;
    },
  };
}
