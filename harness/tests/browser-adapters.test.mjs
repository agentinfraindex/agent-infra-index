import test from 'node:test';
import assert from 'node:assert/strict';
import { adapters } from '../browsers/adapters.mjs';
import { once } from '../browsers/run.mjs';

const cases = [
  ['browserbase', 'connectUrl', 'POST', '/v1/sessions/a%2Fb'],
  ['steel', 'websocketUrl', 'POST', '/v1/sessions/a%2Fb/release'],
  ['hyperbrowser', 'wsEndpoint', 'PUT', '/api/session/a%2Fb/stop'],
  ['kernel', 'cdp_ws_url', 'DELETE', '/browsers/a%2Fb'],
];

function mockAdapter(provider, response) {
  const calls = [];
  const adapter = adapters({}, async (url, { method }) => {
    calls.push([method, new URL(url).pathname]);
    return Response.json(calls.length === 1 ? response : {});
  })[provider];
  return { adapter, calls };
}

for (const [provider, field, method, path] of cases) {
  test(`${provider} connects and releases using either session identifier`, async () => {
    for (const key of ['id', 'session_id']) {
      const { adapter, calls } = mockAdapter(provider, { [key]: 'a/b', [field]: 'wss://example.org' });
      const handle = await adapter.create();
      if (provider === 'steel') assert.equal(new URL(handle.cdp).searchParams.get('sessionId'), 'a/b');
      else assert.equal(handle.cdp, 'wss://example.org');
      handle.response[key] = 'changed';
      await handle.release();
      assert.deepEqual(calls.slice(1), [[method, path]]);
    }
  });
}

test('missing or invalid ids never issue a teardown request', async () => {
  for (const id of [undefined, null, '', '  ', {}, '..']) {
    const { adapter, calls } = mockAdapter('hyperbrowser', { id, wsEndpoint: 'wss://example.org' });
    await assert.rejects(adapter.create(), /missing session id/);
    assert.equal(calls.length, 1);
  }
});

test('missing CDP endpoint still allows release of the created session', async () => {
  const { adapter, calls } = mockAdapter('hyperbrowser', { session_id: 'alternate' });
  const result = await once(adapter, async () => assert.fail('unexpected connection'));
  assert.equal(result.ok, false);
  assert.deepEqual(calls.slice(1), [['PUT', '/api/session/alternate/stop']]);
});

test('when both identifiers are present teardown retains the provider-specific preference', async () => {
  for (const [provider, field, method, path] of cases) {
    const ids = provider === 'kernel' ? { session_id: 'a/b', id: 'other' } : { id: 'a/b', session_id: 'other' };
    const { adapter, calls } = mockAdapter(provider, { ...ids, [field]: 'wss://example.org' });
    await (await adapter.create()).release();
    assert.deepEqual(calls.slice(1), [[method, path]]);
  }
});
