import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browserUseAdapter, browserUseContract } from '../browsers/browser-use.mjs';
import { adapters } from '../browsers/adapters.mjs';
import { once } from '../browsers/run.mjs';

const id = '11111111-2222-3333-4444-555555555555';
const cdp = 'wss://cdp.browser-use.example/session?capability=placeholder';
const httpsCdp = 'https://private-session.cdp.browser-use.example?capability=placeholder';
function mock({ endpoint = cdp, status = 201 } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, ...options });
    if (options.method === 'POST') return new Response(JSON.stringify({ id, cdpUrl: endpoint, liveUrl: 'https://private.example/live' }), { status });
    return new Response(JSON.stringify({ id, status: 'stopped' }));
  };
  return { calls, fetcher };
}
const browser = () => ({ contexts: () => [{ pages: () => [{
  setDefaultTimeout() {}, goto: async () => ({ ok: () => true }),
  $$eval: async selector => selector === 'li.t' ? 30 : Array(30).fill('Title'), screenshot: async () => {},
}] }], close: async () => {} });

test('Browser Use uses the documented V4 CDP create and explicit stop contract', async () => {
  const { calls, fetcher } = mock();
  const adapter = adapters({ BROWSER_USE_API_KEY: 'test-placeholder-key' }, fetcher)['browser-use-cloud'];
  const sample = await once(adapter, async endpoint => { assert.equal(endpoint, cdp); return browser(); });
  assert.equal(sample.ok, true);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PATCH']);
  assert.equal(calls[0].url, 'https://api.browser-use.com/api/v4/browsers');
  assert.equal(calls[1].url, `https://api.browser-use.com/api/v4/browsers/${id}`);
  assert.equal(calls[0].headers['X-Browser-Use-API-Key'], 'test-placeholder-key');
  assert.deepEqual(JSON.parse(calls[0].body), { timeout: 5, proxyCountryCode: 'us', solveCaptchas: false, enableRecording: false });
  assert.deepEqual(JSON.parse(calls[1].body), { action: 'stop' });
  assert.ok(calls.every(call => call.redirect === 'error'));
  assert.equal(browserUseContract.timeout_minutes, 5);
  assert.equal(browserUseContract.ready_timeout_ms, 30000);
  assert.ok(!JSON.stringify(sample).includes('capability=placeholder'));
});

test('Browser Use polls a nullable create CDP URL and stops the known browser if readiness fails',async()=>{
  let reads=0;const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,...options});
    if(options.method==='POST')return new Response(JSON.stringify({id,status:'active',cdpUrl:null}),{status:201});
    if(options.method==='GET')return new Response(JSON.stringify({id,status:'active',cdpUrl:++reads===1?null:cdp}));
    return new Response(JSON.stringify({id,status:'stopped'}));};
  const adapter=browserUseAdapter({apiKey:'test-placeholder-key'},fetcher,{wait:async()=>{},clock:()=>0});
  const sample=await once(adapter,async endpoint=>{assert.equal(endpoint,cdp);return browser();});
  assert.equal(sample.ok,true);assert.deepEqual(calls.map(call=>call.method),['POST','GET','GET','PATCH']);

  const stopped=[];let now=0;
  const neverReady=browserUseAdapter({apiKey:'test-placeholder-key'},async(url,options)=>{
    stopped.push(options.method);return new Response(JSON.stringify({id,status:options.method==='PATCH'?'stopped':'active',cdpUrl:null}),{status:options.method==='POST'?201:200});
  },{wait:async()=>{now=30000;},clock:()=>now});
  const failed=await once(neverReady);assert.equal(failed.ok,false);assert.equal(failed.error_kind,'timeout');
  assert.deepEqual(stopped,['POST','GET','PATCH']);assert.equal(failed.cleanup_error,undefined);
});

test('Browser Use accepts the HTTPS CDP discovery URL returned by the service', async () => {
  const { calls, fetcher } = mock({ endpoint: httpsCdp });
  const sample = await once(browserUseAdapter({ apiKey: 'test-placeholder-key' }, fetcher), async endpoint => {
    assert.equal(endpoint, httpsCdp);
    return browser();
  });
  assert.equal(sample.ok, true);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PATCH']);
  assert.ok(!JSON.stringify(sample).includes('private-session.cdp.browser-use.example'));
});

test('Browser Use retains explicit stop after missing, unsafe or failed CDP connection', async () => {
  for (const endpoint of [null, 'http://cdp.browser-use.example', 'wss://user:pass@cdp.browser-use.example', cdp]) {
    const { calls, fetcher } = mock({ endpoint });
    const sample = await once(browserUseAdapter({ apiKey: 'test-placeholder-key' }, fetcher), async () => {
      throw new Error(`connection failed ${cdp} test-placeholder-key`);
    });
    assert.equal(sample.ok, false);
    assert.ok(calls.some(call => call.method === 'PATCH'));
    assert.ok(!JSON.stringify(sample).includes('cdp.browser-use.example'));
    assert.ok(!JSON.stringify(sample).includes('test-placeholder-key'));
  }
});

test('Browser Use discards raw API errors and flags an ambiguous create for cleanup review', async () => {
  for (const status of [401, 402, 429, 503]) {
    const sample = await once(browserUseAdapter({ apiKey: 'test-placeholder-key' }, async () =>
      new Response(`test-placeholder-key ${cdp}`, { status })));
    assert.equal(sample.ok, false);
    assert.equal(sample.http_status, status);
    assert.ok(!JSON.stringify(sample).includes('test-placeholder-key'));
    assert.ok(!JSON.stringify(sample).includes('cdp.browser-use.example'));
  }
  for (const fetcher of [async () => { throw new Error('transport failed'); }, async () => new Response('{}', { status: 201 })]) {
    const sample = await once(browserUseAdapter({ apiKey: 'test-placeholder-key' }, fetcher));
    assert.equal(sample.ok, false);
    assert.ok(sample.cleanup_error);
  }
});
