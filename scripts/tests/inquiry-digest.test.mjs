import test from 'node:test';
import assert from 'node:assert/strict';
import { admitInquiry } from '../../site/src/lib/inquiry-admission.mjs';
import { sendInquiryDigest } from '../../site/src/lib/inquiry-digest.mjs';
import { address, day, fixture, provider, sponsor, verified } from './fixtures/inquiry-db.mjs';

const slotMs = day / 4;

test('a 16-item verified burst costs zero KV puts and yields one bounded digest per nonempty slot', async t => {
  const f = fixture(t);
  f.ruleMode = 'quarantine';
  const sent = [];
  const send = digest => { sent.push(digest); return true; };
  const run = () => sendInquiryDigest({ ...f, mode: 'digest', send });
  assert.equal((await run()).status, 'idle');
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM inquiry_digest_slots').get().n, 0);
  for (let i = 0; i < 16; i++) {
    const inquiry = provider('Listing ' + i);
    inquiry.fields.email = address('dir-' + i, 'reg.example.org');
    inquiry.fields.notes = 'Private request text';
    inquiry.token = crypto.randomUUID();
    assert.equal((await admitInquiry(f, inquiry, verified)).status, 'quarantine');
    f.now += 60000;
  }
  assert.deepEqual(f.puts, []);
  await Promise.all([run(), run(), run()]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].references.length, 10);
  assert.equal(sent[0].quarantine, 10);
  assert.equal(sent[0].provider, 10);
  assert.equal(sent[0].sponsor, 0);
  assert.equal(sent[0].oldestAgeSeconds, 960);
  f.now += slotMs;
  await run();
  assert.equal(sent[1].references.length, 6);
  assert.equal(new Set(sent.flatMap(d => d.references)).size, 16);
  for (const digest of sent) {
    assert.deepEqual(Object.keys(digest).sort(), ['oldestAgeSeconds', 'provider', 'quarantine', 'references', 'sponsor']);
    for (const ref of digest.references) assert.match(ref, /^[0-9a-f-]{36}$/);
    assert.doesNotMatch(JSON.stringify(digest), /Private|Listing|https?:|@|example|dir-/);
  }
  f.now += slotMs;
  assert.equal((await run()).status, 'idle');
});

test('ambiguous send or crashed sender keeps slot and batch attached for review', async t => {
  const f = fixture(t);
  const { id } = await admitInquiry(f, sponsor(), verified);
  let calls = 0;
  const run = () => sendInquiryDigest({ ...f, mode: 'digest', send: async () => {
    calls++;
    assert.equal(f.sql.prepare('SELECT state FROM inquiry_digest_slots').get().state, 'needs_review');
    throw new Error('uncertain');
  } });
  assert.equal((await run()).status, 'needs_review');
  assert.equal(f.sql.prepare('SELECT digest_slot FROM inquiry_admissions WHERE id = ?').get(id).digest_slot, f.now / slotMs);
  await admitInquiry(f, provider(), verified);
  await run();
  f.now += slotMs;
  const sent = [];
  await sendInquiryDigest({ ...f, mode: 'digest', send: d => { sent.push(d); return true; } });
  assert.equal(calls, 1);
  assert.equal(sent[0].provider, 1);
  assert.ok(!sent[0].references.includes(id));
  const states = f.sql.prepare('SELECT state FROM inquiry_digest_slots ORDER BY slot').all().map(s => s.state);
  assert.deepEqual(states, ['needs_review', 'delivered']);
});

test('four UTC slots share all senders and carry backlog forward across midnight', async t => {
  const f = fixture(t);
  let sends = 0;
  const send = () => { sends++; return true; };
  const run = () => sendInquiryDigest({ ...f, mode: 'digest', batchSize: 1, send });
  for (let i = 0; i < 5; i++) await admitInquiry(f, sponsor('Company ' + i), verified);
  assert.equal((await sendInquiryDigest({ ...f, send })).status, 'off');
  for (let slot = 0; slot < 4; slot++) {
    await Promise.all([run(), run()]);
    f.now += slotMs - 1;
    await run();
    f.now++;
  }
  assert.equal(sends, 4);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM inquiry_admissions WHERE digest_slot IS NULL').get().n, 1);
  await run();
  assert.equal(sends, 5);
});

test('pending KV is invisible to mail, and an unconfirmed transport result consumes the slot', async t => {
  const f = fixture(t);
  f.kv.put = () => { throw new Error('unavailable'); };
  await admitInquiry(f, provider(), verified);
  let sends = 0;
  const run = () => sendInquiryDigest({ ...f, mode: 'digest', send: () => { sends++; } });
  assert.equal((await run()).status, 'idle');
  await admitInquiry({ ...f, ruleMode: 'quarantine' }, { ...sponsor(), honeypot: true }, verified);
  assert.equal((await run()).status, 'needs_review');
  assert.equal((await run()).status, 'idle');
  assert.equal(sends, 1);
});
