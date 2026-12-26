import test from 'node:test';
import assert from 'node:assert/strict';
import { webTransport, webTrials } from '../web-data/latency.mjs';
import { deployedKey, textFacts, validFacts } from '../web-data/normalize.mjs';

test('web-data normalization uses the extraction fields and deployed fixture routes', () => {
  const facts = textFacts('# Sample\nItem ID A-1\nPrice 3 USD per month\nRegion West');
  assert.equal(validFacts(facts), true);
  assert.equal(facts.price_amount, 3);
  assert.equal(validFacts({ ...facts, price_amount: '3' }), false);
  assert.equal(validFacts({ ...facts, extra: null }), false);
  const origin = 'https://example.org';
  const url = origin + '/pages/clean.html';
  const key = { origin, records: [{ url, provenance: { title: { url } } }] };
  const deployed = deployedKey(key);
  assert.equal(deployed.origin, 'https://agentinfraindex.com/web-data-fixture/v1');
  assert.equal(deployed.records[0].url, deployed.origin + '/pages/clean.html');
  assert.equal(deployed.records[0].provenance.title.url, deployed.records[0].url);
  assert.equal(key.records[0].url, url);
});

test('web-data transport reads bounded JSON and failed requests remain untimed', async t => {
  const responses = [
    Response.json({ results: [] }),
    new Response('private error body', { status: 429 }),
    Response.json({ text: 'x'.repeat(1024 * 1024) }),
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  const send = webTransport('exa', '');
  assert.deepEqual(await send('https://example.org', {}), { results: [] });
  await assert.rejects(send('https://example.org', {}), /request failed/);
  await assert.rejects(send('https://example.org', {}), /too large/);
  const trials = await webTrials('exa', async () => { throw new Error('offline'); });
  assert.deepEqual(trials.map(t => t.track), ['search', 'extract']);
  assert.ok(trials.every(t => t.success_rate === 0 && t.samples.every(s => !s.ok && s.latency_ms === null)));
});
