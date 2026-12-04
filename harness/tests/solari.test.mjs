import test from 'node:test';
import assert from 'node:assert/strict';
import { solariAdapter, solariContract } from '../browsers/solari.mjs';
import { adapters } from '../browsers/adapters.mjs';
import { once } from '../browsers/run.mjs';

const signed = 'test.signed-session';
const cdp = `wss://api.getsolari.com/cdp/${signed}`;
function mock({ endpoint = cdp, state = 'released', status = 201 } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, ...options });
    if (options.method === 'POST') return new Response(JSON.stringify({ sessionId: signed, cdpEndpoint: endpoint, expiresAt: new Date(Date.now() + 120000).toISOString() }), { status });
    if (options.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ status: state }));
  };
  return { calls, fetcher };
}
const browser = () => ({ contexts: () => [{ pages: () => [{
  setDefaultTimeout() {}, goto: async () => ({ ok: () => true }),
  $$eval: async selector => selector === 'li.t' ? 30 : Array(30).fill('Title'), screenshot: async () => {},
}] }], close: async () => {} });

test('Solari uses bearer auth, bounded standard sessions, raw CDP and confirmed DELETE', async () => {
  const { calls, fetcher } = mock();
  const adapter = adapters({ SOLARI_API_KEY: 'private-test-key' }, fetcher).solari;
  const sample = await once(adapter, async endpoint => { assert.equal(endpoint, cdp); return browser(); });
  assert.equal(sample.ok, true);
  assert.deepEqual(calls.map(c => c.method), ['POST', 'DELETE', 'GET']);
  assert.equal(calls[0].url, 'https://api.getsolari.com/sessions');
  assert.deepEqual(JSON.parse(calls[0].body), { timeoutSeconds: 120 });
  assert.equal(calls[0].headers.Authorization, 'Bearer private-test-key');
  assert.ok(calls.every(c => c.redirect === 'error'));
  assert.equal(calls[1].url, `https://api.getsolari.com/sessions/${signed}`);
  assert.equal(solariContract.reserve_seconds * solariContract.hourly_usd_credit / 3600, 0.0075);
  assert.ok(!JSON.stringify(sample).includes(signed));
});

test('Solari retains cleanup for missing or unsafe endpoints and failed connections', async () => {
  for (const endpoint of [null, 'wss://evil.example/cdp/session', 'wss://api.getsolari.com/cdp/wrong', cdp + '?token=secret', cdp]) {
    const { calls, fetcher } = mock({ endpoint });
    const sample = await once(solariAdapter({ apiKey: 'key' }, fetcher), async () => { throw new Error(`connection failed ${cdp} key`); });
    assert.equal(sample.ok, false);
    assert.ok(calls.some(c => c.method === 'DELETE'));
    assert.ok(!JSON.stringify(sample).includes(signed));
    assert.ok(!JSON.stringify(sample).includes('evil.example'));
  }
});

test('Solari does not accept asynchronous DELETE alone as confirmed cleanup', async () => {
  const { calls, fetcher } = mock({ state: 'active' });
  const sample = await once(solariAdapter({ apiKey: 'key' }, fetcher, async () => {}), browser);
  assert.equal(sample.ok, false);
  assert.equal(sample.stage, 'release');
  assert.ok(sample.cleanup_error);
  assert.equal(calls.filter(c => c.method === 'GET').length, 5);
});

test('Solari discards error bodies, capability paths and raw transport errors', async () => {
  for (const status of [401, 402, 429, 503]) {
    const adapter = solariAdapter({ apiKey: 'never-print' }, async () => new Response(`never-print ${cdp}`, { status }));
    const sample = await once(adapter);
    assert.equal(sample.ok, false);
    assert.equal(sample.http_status, status);
    assert.equal(sample.error_kind, status === 401 ? 'auth' : [402,429].includes(status) ? 'quota' : 'vendor_5xx');
    assert.ok(!JSON.stringify(sample).includes(signed));
    assert.ok(!JSON.stringify(sample).includes('never-print'));
  }
});

test('an ambiguous Solari create requires cleanup review and cannot silently retry', async () => {
  for (const fetcher of [async () => { throw new Error('transport failed'); }, async () => new Response('{}', { status: 201 })]) {
    const sample = await once(solariAdapter({ apiKey: 'key' }, fetcher));
    assert.equal(sample.ok, false);
    assert.ok(sample.cleanup_error);
  }
});

test('Solari refuses an unbounded remote session and still deletes it', async () => {
  const { calls, fetcher } = mock();
  const adapter = solariAdapter({ apiKey: 'key' }, async (url, options) => {
    if (options.method === 'POST') return new Response(JSON.stringify({ sessionId: signed, cdpEndpoint: cdp, expiresAt: new Date(Date.now() + 3600000).toISOString() }), { status: 201 });
    return fetcher(url, options);
  });
  let connected = false;
  const sample = await once(adapter, async () => { connected = true; return browser(); });
  assert.equal(sample.ok, false);
  assert.equal(connected, false);
  assert.ok(calls.some(call => call.method === 'DELETE'));
});
