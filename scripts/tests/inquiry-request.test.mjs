import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedBody, checkRequest, maxBodyBytes, parseInquiry } from '../../site/src/lib/inquiry-request.mjs';
import { cleanExpiredLimits, retryAfter } from '../../site/src/lib/submission-limit.mjs';
import { verifyTurnstile } from '../../site/src/lib/inquiry-turnstile.mjs';
import { address, fixture, provider, jsonProvider, sponsor } from './fixtures/inquiry-db.mjs';

const request = (body, headers) => new Request('https://example.org/', { method: 'POST', body, headers, duplex: 'half' });
const parse = (body, kind = 'provider', headers) => parseInquiry(request(body, headers), kind);
const json = fields => parse(JSON.stringify(fields), 'provider', { 'content-type': 'Application/JSON; charset=utf-8' });
const bad = { status: 400 };

test('both form encodings preserve optional fields and separate guard data', async () => {
  for (const inquiry of [provider(), sponsor()]) {
    for (const Form of [URLSearchParams, FormData]) {
      const form = new Form();
      for (const [key, value] of Object.entries(inquiry.fields)) form.set(key, value);
      form.set('cf-turnstile-response', 'sample');
      form.set('company_website', 'filled');
      const result = await parse(form, inquiry.kind);
      assert.equal(result.fillMs, null);
      assert.equal(result.honeypot, true);
      assert.equal(result.token, 'sample');
      assert.equal(result.fields.company_website, undefined);
      assert.equal(result.fields['cf-turnstile-response'], undefined);
      assert.equal(result.fields.website, inquiry.fields.website || '');
    }
  }
});

test('stream cap handles split chunks, false or absent lengths, and early rejection', async () => {
  for (const headers of [{}, { 'content-length': '1' }]) {
    for (const extra of [0, 1]) {
      let cancelled = false;
      let reads = 0;
      const stream = new ReadableStream({ pull(controller) {
        if (reads++ === 0) controller.enqueue(new Uint8Array(maxBodyBytes - 3));
        else if (reads === 2) controller.enqueue(new Uint8Array(3 + extra));
        else controller.close();
      }, cancel() { cancelled = true; } }, { highWaterMark: 0 });
      const result = boundedBody(request(stream, headers));
      if (extra) {
        await assert.rejects(result, { status: 413 });
        assert.equal(cancelled, true);
      } else assert.equal((await result).length, maxBodyBytes);
    }
  }
  const declared = request('', { 'content-type': 'application/json', 'content-length': String(maxBodyBytes + 1) });
  assert.throws(() => checkRequest(declared, 'provider'), { status: 413 });
  await assert.rejects(boundedBody(declared), { status: 413 });
  assert.equal(declared.bodyUsed, false);
});

test('rejects unsupported methods, media types, malformed encodings and multipart boundaries', async () => {
  assert.throws(() => checkRequest(new Request('https://example.org'), 'provider'), { status: 405 });
  for (const type of ['text/application/json', 'application/jsonp', 'x-multipart/form-data']) {
    await assert.rejects(parse('{}', 'provider', { 'content-type': type }), { status: 415 });
  }
  await assert.rejects(parse('{}', 'sponsor', { 'content-type': 'application/json' }), { status: 415 });
  for (const [body, type] of [[Uint8Array.of(255), 'application/json'], ['{', 'application/json'],
    ['notes=%FF', 'application/x-www-form-urlencoded'], ['invalid', 'multipart/form-data']]) {
    await assert.rejects(parse(body, 'provider', { 'content-type': type }), bad);
  }
});

test('rejects repeated and unknown fields, uploaded files, raw overlength, controls and unsafe URLs', async () => {
  for (const Form of [FormData, URLSearchParams]) {
    for (const [key, value] of [['name', 'extra'], ['__proto__', 'extra'], ['notes', ' '.repeat(2001)],
      ['notes', 'bad\x00text'], ['pricing_url', 'https://127.0.0.1'], ['pricing_url', 'https://' + address('credential')],
      ['pricing_url', 'file:///'], ['pricing_url', 'https://localhost'], ['notes', '<script>'], ['email', 'invalid']]) {
      const form = new Form();
      for (const entry of Object.entries(provider().fields)) form.append(...entry);
      form.append(key, value);
      await assert.rejects(parse(form), bad);
    }
  }
  const file = new FormData();
  for (const entry of Object.entries(provider().fields)) file.append(...entry);
  file.append('notes', new Blob(['attachment']), 'sample.txt');
  await assert.rejects(parse(file), bad);
});

test('JSON retains strict vendor, correction and workload fields, sponsor accepts independent contacts', async () => {
  const fields = { ...jsonProvider().fields, provider_id: 'example', benchmark_note: 'Measure throughput.', notes: 'Updated terms.' };
  assert.deepEqual((await json(fields)).fields, fields);
  for (const diff of [{ email: address('contact', 'example.org') }, { category: 'invalid' }, { submitter_role: 'other' },
    { honeypot: 'extra' }, { benchmark_note: 'a'.repeat(2001) }, { website: 'ftp://example.com' }]) {
    await assert.rejects(json({ ...fields, ...diff }), bad);
  }
  const form = new URLSearchParams({ ...sponsor().fields, website: 'https://example.org', offering: 'paid_research' });
  await assert.rejects(parse(form, 'sponsor'), bad);
  form.set('message', 'Research request');
  assert.equal((await parse(form, 'sponsor')).fields.email, address('contact'));
});

test('shared limiter hashes by window and key, reserves the final attempt once and bounds scheduled cleanup', async t => {
  const { db, sql, hmacKey } = fixture(t);
  const ip = '192.0.2.1';
  const reserve = async (req, kind) => {
    checkRequest(req, kind);
    return retryAfter(db, req.headers.get('cf-connecting-ip'), 599000, hmacKey);
  };
  for (const inquiry of [provider(), jsonProvider(), sponsor(), sponsor()]) {
    const headers = { 'cf-connecting-ip': ip };
    let body = new URLSearchParams(inquiry.fields);
    if (inquiry.format === 'json') {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(inquiry.fields);
    }
    assert.equal(await reserve(request(body, headers), inquiry.kind), 0);
  }
  assert.deepEqual((await Promise.all(Array.from({ length: 2 }, () => retryAfter(db, ip, 599000, hmacKey)))).sort(), [0, 1]);
  assert.equal(await retryAfter(db, '192.0.2.2', 599000, hmacKey), 0);
  assert.equal(await retryAfter(db, ip, 600000, hmacKey), 0);
  assert.equal(await retryAfter(db, ip, 600000, crypto.randomUUID()), 0);
  assert.equal(sql.prepare('SELECT COUNT(DISTINCT client) AS n FROM submission_limits').get().n, 4);
  assert.equal(sql.prepare('SELECT client FROM submission_limits WHERE client = ?').get(ip), undefined);
  await assert.rejects(retryAfter(db, '', 600000, hmacKey));
  for (let i = 0; i < 110; i++) sql.prepare('INSERT INTO submission_limits VALUES (0, ?, 1)').run(String(i));
  assert.equal((await cleanExpiredLimits(db, 600000)).meta.changes, 100);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM submission_limits WHERE window = 1').get().n, 2);
});

test('Turnstile binds success to hostname and action and distinguishes retryable failures', async () => {
  const hostname = 'example.org';
  const action = 'submit';
  const options = { hostname, action, mode: 'enforce', secret: crypto.randomUUID(), token: crypto.randomUUID() };
  const response = data => async () => Response.json(data);
  const good = { hostname, action, success: true };
  assert.deepEqual(await verifyTurnstile({ ...options, fetch: response(good) }), { verified: true, allowed: true, reason: 'verified' });
  for (const data of [{ ...good, hostname: 'sub.example.org' }, { ...good, action: 'sponsor' },
    { success: false, 'error-codes': ['timeout-or-duplicate'] }]) {
    assert.equal((await verifyTurnstile({ ...options, fetch: response(data) })).allowed, false);
    assert.equal((await verifyTurnstile({ ...options, mode: 'observe', fetch: response(data) })).allowed, true);
  }
  let calls = 0;
  for (const token of ['', 't'.repeat(2049)]) {
    assert.equal((await verifyTurnstile({ ...options, token, fetch: () => calls++ })).reason, 'invalid');
  }
  assert.equal((await verifyTurnstile({ mode: 'off', fetch: () => calls++ })).reason, 'off');
  assert.equal(calls, 0);
  for (const fetch of [response({}), response({ success: true }), () => new Promise(() => {}), async () => new Response('bad'), async () => new Response(null, { status: 503 }),
    (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', reject))]) {
    assert.equal((await verifyTurnstile({ ...options, timeoutMs: 5, fetch })).reason, 'unavailable');
  }
});

test('browser guard renders an optional refreshable widget and measures elapsed time on its enclosing form', async t => {
  const { createRequire } = await import('node:module');
  const { fileURLToPath } = await import('node:url');
  const { runInNewContext } = await import('node:vm');
  const root = fileURLToPath(new URL('../../site/', import.meta.url));
  const resolve = createRequire(new URL('../../site/package.json', import.meta.url)).resolve;
  const { getViteConfig } = await import(resolve('astro/config'));
  const { createServer } = await import(resolve('vite'));
  const { experimental_AstroContainer: Container } = await import(resolve('astro/container'));
  const config = await getViteConfig({ root, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] } }, { root, logLevel: 'silent' })({ mode: 'test', command: 'serve' });
  const server = await createServer({ ...config, configFile: false });
  t.after(() => server.close());
  const { default: Guard } = await server.ssrLoadModule('/src/components/InquiryGuard.astro');
  const container = await Container.create();
  const render = props => container.renderToString(Guard, { props });
  assert.doesNotMatch(await render({ action: 'submit' }), /class="cf-turnstile"/);
  const html = await render({ action: 'sponsor', sitekey: crypto.randomUUID() });
  assert.match(html, /class="cf-turnstile"[^>]*data-action="sponsor"[^>]*data-refresh-expired="auto"/);
  assert.match(html, /aria-hidden="true" hidden[^>]*>\s*<input[^>]*name="company_website"[^>]*tabindex="-1"[^>]*autocomplete="off"/);
  let now = 100;
  const timing = { value: '' };
  const form = new EventTarget();
  form.elements = { namedItem: key => key === 'fill_ms' && timing };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document: { currentScript: { closest: tag => tag === 'form' && form } }, performance: { now: () => now },
  });
  now += 150;
  form.dispatchEvent(new Event('submit'));
  assert.equal(timing.value, '150');
});

test('standalone limiter tests share a process-local fallback and a missing configured key fails closed', async t => {
  const { db } = fixture(t);
  const ip = '192.0.2.3';
  const limits = { attempts: 1, secondsPerWindow: 60 };
  assert.equal(await retryAfter(db, ip, 1000, undefined, limits), 0);
  assert.equal(await retryAfter(db, ip, 2000, undefined, limits), 58);
  await assert.rejects(retryAfter(db, ip, 2000, null), /Missing HMAC key/);
});
