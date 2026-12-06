import test from 'node:test';
import assert from 'node:assert/strict';
import { admitInquiry, classifyInquiry, cleanInquiryRecords, defaultLimits, promoteInquiry,
  repairInquiry, reviewQuarantine } from '../../site/src/lib/inquiry-admission.mjs';
import { address, day, fixture, jsonProvider, provider, sponsor, verified } from './fixtures/inquiry-db.mjs';

const submit = (options, inquiry) => admitInquiry(options, inquiry, verified);
const getRow = (f, id) => f.sql.prepare('SELECT * FROM inquiry_admissions WHERE id = ?').get(id);
const used = (f, bucket) => f.sql.prepare('SELECT used FROM inquiry_budgets WHERE day = ? AND bucket = ?')
  .get(Math.floor(f.now / day), bucket)?.used ?? 0;
const nextLease = f => { f.now += defaultLimits.leaseMs; };
const trapped = inquiry => ({ ...inquiry, honeypot: true });

test('classification requires the complete combination and treats inbox, autofill and missing timing neutrally', () => {
  const inquiry = provider();
  const reasons = () => classifyInquiry(inquiry, true).reasons;
  assert.deepEqual(reasons(), []);
  inquiry.fields.website += '/?utm_source=sample';
  inquiry.fields.pricing_url = 'https://EXAMPLE.com:443/#pricing';
  for (const timing of [null, undefined, 2000, -1]) {
    inquiry.fillMs = timing;
    assert.deepEqual(reasons(), []);
  }
  inquiry.fillMs = 1999;
  assert.deepEqual(reasons(), ['tracked_fast_repeat']);
  inquiry.fields.pricing_url = 'https://example.com/pricing';
  assert.deepEqual(reasons(), []);
  for (const [local, domain, expected] of [['DIR-123', 'REG.example.com', ['directory_contact']],
    ['dir-123', 'sub.reg.example.com', []], ['contact', 'mailinator.com', ['disposable_contact']],
    ['contact', 'sub.mailinator.com', []]]) {
    inquiry.fields.email = address(local, domain);
    assert.deepEqual(reasons(), expected);
  }
  assert.deepEqual(classifyInquiry(trapped(inquiry), false).reasons, []);
});

test('observe records matches, quarantine retains verified traps and invalid submissions cost no storage', async t => {
  const f = fixture(t);
  const inquiry = trapped(provider());
  const ordinary = await submit(f, inquiry);
  assert.equal(ordinary.status, 'ready');
  assert.deepEqual(JSON.parse(getRow(f, ordinary.id).reasons), ['verified_honeypot']);
  assert.equal(getRow(f, ordinary.id).payload, null);
  f.ruleMode = 'quarantine';
  const second = { ...trapped(provider('Second')), token: crypto.randomUUID() };
  const result = await submit(f, second);
  const row = getRow(f, result.id);
  assert.equal(result.status, 'quarantine');
  assert.equal(row.review_due, f.now + 14 * day);
  assert.equal(row.rule_version, 1);
  assert.deepEqual(JSON.parse(row.payload).fields.name, 'Second');
  assert.ok(!row.payload.includes(second.token));
  assert.equal(row.payload.includes('honeypot'), false);
  assert.equal((await admitInquiry(f, provider('Denied'), { allowed: false, reason: 'invalid' })).status, 'challenge');
  assert.equal((await admitInquiry(f, provider('Denied'), { allowed: false, reason: 'unavailable' })).status, 'unavailable');
  assert.equal((await submit(f, provider(''))).status, 'invalid');
  assert.equal((await submit({ ...f, intakeMode: 'hold' }, sponsor())).status, 'hold');
  assert.equal(f.puts.length, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM inquiry_admissions').get().n, 2);
});

for (const [bucket, make, expected] of [
  ['provider', provider, 'ready'], ['sponsor', sponsor, 'ready'], ['json', jsonProvider, 'ready'],
  ['quarantine_provider', n => trapped(provider(n)), 'quarantine'],
  ['quarantine_sponsor', n => trapped(sponsor(n)), 'quarantine'], ['kv', provider, 'ready'],
]) {
  test('concurrent requests reserve the last ' + bucket + ' slot once', async t => {
    const f = fixture(t, { [bucket]: 1 });
    f.ruleMode = 'quarantine';
    const results = await Promise.all(['First', 'Second'].map(n => submit(f, make(n))));
    assert.deepEqual(results.map(r => r.status).sort(), ['capacity', expected]);
    assert.equal(used(f, bucket), 1);
    assert.equal(f.puts.length, expected === 'quarantine' ? 0 : 1);
    assert.equal(results.find(r => r.status === 'capacity').retryAfter, 86400);
    f.now += day;
    assert.equal((await submit(f, make('Next day'))).status, expected);
  });
}

test('JSON counts inside provider capacity and sponsor retains independent slots', async t => {
  const f = fixture(t, { provider: 2, json: 1, sponsor: 1 });
  assert.equal((await submit(f, jsonProvider('First'))).status, 'ready');
  assert.equal((await submit(f, jsonProvider('Second'))).status, 'capacity');
  assert.equal((await submit(f, provider('Third'))).status, 'ready');
  assert.equal((await submit(f, provider('Fourth'))).status, 'capacity');
  assert.equal((await submit(f, sponsor())).status, 'ready');
  assert.equal(used(f, 'kv'), 3);
});

test('simultaneous normalized repeats share one key and keep distinct contacts, corrections and workloads', async t => {
  const f = fixture(t);
  const first = provider();
  const second = provider();
  first.fields.website = 'https://EXAMPLE.com:443/p?a=1&utm_source=sample#top';
  second.fields.website = 'https://example.com/p?a=1';
  const results = await Promise.all([submit(f, first), submit(f, second)]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(f.puts.length, 1);
  assert.equal((await submit(f, first)).duplicate, true);
  const correction = jsonProvider();
  for (const fields of [{ provider_id: 'first' }, { provider_id: 'second' }, { notes: 'Changed evidence' },
    { benchmark_note: 'Different workload' }, { pricing_url: 'https://example.org/pricing' }]) {
    assert.equal((await submit(f, { ...correction, fields: { ...correction.fields, ...fields } })).duplicate, undefined);
  }
  const paid = sponsor();
  for (const local of ['one', 'two']) {
    paid.fields.email = address(local);
    assert.equal((await submit(f, paid)).duplicate, undefined);
  }
  second.fields.website = 'https://example.com/p?a=2';
  assert.equal((await submit(f, second)).duplicate, undefined);
  f.now += day - 1;
  assert.equal((await submit(f, first)).duplicate, true);
  f.now++;
  assert.notEqual((await submit(f, first)).id, results[0].id);
  assert.equal(f.puts.length, 10);
});

test('failed transactional reservation rolls back the fingerprint, admission and all counters', async t => {
  const f = fixture(t);
  f.sql.exec("CREATE TRIGGER stop_charge BEFORE INSERT ON inquiry_budgets WHEN NEW.bucket = 'kv' BEGIN SELECT RAISE(ABORT, 'test'); END;");
  await assert.rejects(submit(f, provider()));
  for (const table of ['inquiry_admissions', 'inquiry_budgets', 'inquiry_fingerprints']) {
    assert.equal(f.sql.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0);
  }
  assert.equal(f.puts.length, 0);
  f.sql.exec('DROP TRIGGER stop_charge');
  assert.equal((await submit(f, provider())).status, 'ready');
});

test('failed put stays pending, repairs obey the daily put cap and retry identical staged bytes', async t => {
  const f = fixture(t, { kv: 1, repairAgeMs: 2 * day });
  const put = f.kv.put;
  let staged;
  f.kv.put = (key, value) => { staged = { key, value }; throw new Error('unavailable'); };
  const inquiry = provider();
  const first = await submit(f, inquiry);
  assert.equal(first.status, 'pending_kv');
  assert.equal((await submit(f, inquiry)).status, 'pending_kv');
  nextLease(f);
  assert.equal((await repairInquiry(f, first.id)).status, 'capacity');
  f.kv.put = put;
  f.now += day;
  const results = await Promise.all([submit(f, inquiry), repairInquiry(f, first.id)]);
  assert.ok(results.some(r => r.status === 'ready'));
  assert.ok(results.every(r => r.id === first.id));
  assert.deepEqual(f.puts, [staged.key]);
  assert.match(staged.key, /^sub:.*Z:[0-9a-f]{12}$/);
  assert.equal(f.values.get(staged.key), staged.value);
  assert.equal(getRow(f, first.id).payload, null);
  assert.equal(used(f, 'kv'), 1);
});

test('lost receipt and delayed KV visibility recover without changing key or content', async t => {
  const f = fixture(t);
  f.sql.exec("CREATE TRIGGER stop_ready BEFORE UPDATE ON inquiry_admissions WHEN NEW.state = 'ready' BEGIN SELECT RAISE(ABORT, 'test'); END;");
  const { id, status } = await submit(f, sponsor());
  assert.equal(status, 'pending_kv');
  const [key] = f.puts;
  const original = f.values.get(key);
  assert.match(key, /^sponsor:.*Z:[0-9a-f]{12}$/);
  nextLease(f);
  const get = f.kv.get;
  f.kv.get = () => null;
  assert.equal((await repairInquiry(f, id)).status, 'pending_kv');
  assert.deepEqual(f.puts, [key, key]);
  assert.equal(f.values.get(key), original);
  f.kv.get = get;
  f.sql.exec('DROP TRIGGER stop_ready');
  nextLease(f);
  assert.equal((await repairInquiry(f, id)).status, 'ready');
  assert.equal(f.puts.length, 2);
  assert.equal(used(f, 'sponsor'), 1);
});

test('stale reservations remain staged for review and are never acknowledged as duplicates', async t => {
  const f = fixture(t, { maxClaims: 1 });
  f.kv.put = () => { throw new Error('unavailable'); };
  const first = await submit(f, provider());
  f.now += day;
  await cleanInquiryRecords(f.db, f.now);
  assert.deepEqual(await submit(f, provider()), { status: 'needs_review', id: first.id });
  assert.ok(getRow(f, first.id).payload);
});

test('overdue quarantine retains its body and ceiling until a review decision, promotion recovers once', async t => {
  const f = fixture(t, { unresolved: 1 });
  f.ruleMode = 'quarantine';
  const { id } = await submit(f, trapped(provider()));
  await reviewQuarantine(f.db, id, 'held');
  f.now += 15 * day;
  await cleanInquiryRecords(f.db, f.now);
  assert.equal((await submit(f, trapped(sponsor()))).status, 'capacity');
  assert.ok(getRow(f, id).review_due < f.now && getRow(f, id).payload);
  const put = f.kv.put;
  f.kv.put = () => { throw new Error('unavailable'); };
  assert.equal((await promoteInquiry(f, id)).status, 'pending_kv');
  f.kv.put = put;
  nextLease(f);
  assert.equal((await promoteInquiry(f, id)).status, 'ready');
  assert.equal((await promoteInquiry(f, id)).status, 'ready');
  assert.equal(getRow(f, id).decision, 'promoted');
  assert.equal(used(f, 'provider'), 1);
  assert.equal(used(f, 'kv'), 2);
  const second = await submit(f, trapped(sponsor()));
  assert.equal(second.status, 'quarantine');
  await reviewQuarantine(f.db, second.id, 'dismissed');
  await cleanInquiryRecords(f.db, f.now);
  assert.equal(getRow(f, second.id).payload, null);
});

test('repair preserves conflicting KV content and leaves the staged record for review', async t => {
  const f = fixture(t);
  f.kv.put = () => { throw new Error('unavailable'); };
  const { id } = await submit(f, provider());
  const row = getRow(f, id);
  f.values.set(row.kv_key, 'other content');
  nextLease(f);
  assert.equal((await repairInquiry(f, id)).status, 'needs_review');
  assert.equal(getRow(f, id).repair_issue, 'kv_conflict');
  f.values.delete(row.kv_key);
  nextLease(f);
  assert.equal((await repairInquiry(f, id)).status, 'needs_review');
  assert.equal(getRow(f, id).payload, row.payload);
  assert.equal(used(f, 'kv'), 1);
});
