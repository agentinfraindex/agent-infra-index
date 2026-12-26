import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateProviders, claimState, claimPresentation, providerClaims, reconcileClaimReviews } from '../../site/src/lib/claims.mjs';
const claim = (value = '$10 per month') => ({ value, status: 'confirmed', verified_at: '2026-10-18', review_after: '2026-11-01', scope: {}, evidence: { url: 'https://example.com/pricing', note: 'Plan X was $10 per month on October 18.' } });
const provider = () => ({ id: 'example', name: 'Example', homepage: 'https://example.com/', claims: { description: claim('Run isolated code workloads through a hosted development environment API.'), pricing: claim(), free_access: claim('free_plan'), agent_instructions: { ...claim('Read the official documentation before setup.'), evidence: { ...claim().evidence, sources: [{ label: 'Documentation', url: 'https://example.com/pricing' }] } } } });
const now = '2026-10-20T00:00:00Z';

test('provider identity and homepage must be valid strings without coercion', () => {
  for (const id of [undefined, null, 123]) {
    assert.throws(() => validateProviders([{ ...provider(), id }], now), /provider id/);
  }
  for (const name of [undefined, null, 123, '', '   ']) {
    assert.throws(() => validateProviders([{ ...provider(), name }], now), /provider name/);
  }
  for (const homepage of [undefined, null, ['https://example.com'], 'invalid', 'http://example.com', 'javascript:alert(1)']) {
    assert.throws(() => validateProviders([{ ...provider(), homepage }], now), /provider homepage/);
  }
});

test('free access requires an own access key and rejects coercible arrays', () => {
  for (const value of ['constructor', 'toString', '__proto__', ['trial']]) {
    const p = provider();
    p.claims.free_access.value = value;
    assert.throws(() => validateProviders([p], now), /Unknown access type/);
  }
});

test('optional review dates must be real calendar days', () => {
  for (const reviewed_at of ['2026-02-30', '2026-1-01', '', 20261018, ['2026-10-18']]) {
    const p = provider();
    p.claims.pricing.reviewed_at = reviewed_at;
    assert.throws(() => validateProviders([p], now), /reviewed_at/);
  }
  for (const reviewed_at of [undefined, null, '2026-10-18']) {
    const p = provider();
    p.claims.free_access.reviewed_at = reviewed_at;
    assert.doesNotThrow(() => validateProviders([p], now));
  }
});

test('card requirements accept booleans and preserve the published free-access vocabulary', () => {
  for (const card_required of [undefined, null, false, true, 'yes', 'no', 'unknown']) {
    const p = provider();
    p.claims.free_access.card_required = card_required;
    assert.equal(validateProviders([p], now)[0].claims.free_access.card_required, card_required);
  }
  for (const card_required of ['true', 'false', '', 0, 1, ['yes'], {}]) {
    const p = provider();
    p.claims.free_access.card_required = card_required;
    assert.throws(() => validateProviders([p], now), /card_required/);
  }
  const p = provider();
  p.claims.pricing.card_required = 'yes';
  assert.throws(() => validateProviders([p], now), /card_required/);
});

test('pricing expires on its UTC deadline even when yesterday was confirmed', () => {
  assert.equal(claimState(claim(), { now: '2026-10-31T23:59:59Z' }), 'confirmed');
  assert.equal(claimState(claim(), { now: '2026-11-01T00:00:00Z' }), 'overdue');
  assert.equal(claimPresentation(claim(), { now: '2026-11-02' }).date, 'Oct 18, 2026');
});
test('pricing confirmation never independently verifies free access', () => {
  const p = provider(); p.claims.free_access.status = 'unverified'; p.claims.free_access.verified_at = null; p.claims.free_access.review_after = null;
  const view = providerClaims(p, { items: [] }, now);
  assert.equal(view.pricing.current, true); assert.equal(view.free.current, false); assert.equal(view.access.known, false);
});
test('a source check timestamp cannot refresh verification or erase unresolved changes', () => {
  const p = provider();
  p.claims.pricing.checked_at = '2026-11-10T00:00:00Z';
  assert.equal(providerClaims(p, { items: [] }, '2026-11-10').pricing.state, 'overdue');
  const items = [{ provider_id: p.id, kind: 'source_change', url: 'https://example.com/pricing', status: 'open' }];
  assert.equal(providerClaims(p, { items }, now).pricing.state, 'needs_review');
  items[0].status = 'resolved';
  assert.equal(providerClaims(p, { items }, now).pricing.state, 'confirmed');
});
test('source outages do not imply discontinuation and unrelated sources do not taint claims', () => {
  const p = provider();
  const queue = { items: [{ provider_id: p.id, kind: 'source_unavailable', url: 'https://example.com/pricing', status: 'open' }] };
  assert.equal(providerClaims(p, queue, now).pricing.state, 'source_unavailable');
  p.claims.free_access.evidence.url = 'https://example.com/docs/free';
  assert.equal(providerClaims(p, queue, now).free.state, 'confirmed');
});
test('trial and introductory credits are not ongoing free access', () => {
  for (const value of ['intro_credit', 'trial', 'paid_only', 'free_software', 'free_listing']) {
    const p = provider(); p.claims.free_access.value = value;
    assert.equal(providerClaims(p, { items: [] }, now).access.ongoing, false);
  }
});
test('invalid or future verification cannot render as confirmed', () => {
  const p = provider();
  p.claims.pricing.verified_at = '2026-02-30';
  assert.throws(() => validateProviders([p]), /Invalid claim date/);
  p.claims.pricing.verified_at = '2026-10-31';
  assert.equal(claimState(p.claims.pricing, { now }), 'unverified');
  assert.throws(() => validateProviders([p], now), /Future verification date/);
  p.claims.pricing.review_after = '2026-10-20';
  assert.throws(() => validateProviders([p]), /Invalid verification window/);
});
test('claim queue preserves other pending evidence and resolves only after substantive confirmation', () => {
  const p = provider(); p.claims.free_access.status = 'unverified'; p.claims.free_access.verified_at = null; p.claims.free_access.review_after = null;
  const pending = { id: 'example:source-change:one:two', kind: 'source_change', provider_id: 'example', status: 'open', first_seen: now };
  let queue = reconcileClaimReviews([p], { items: [pending] }, now);
  assert.equal(queue.items.length, 2);
  const review = queue.items.find(i => i.kind === 'claim_review');
  queue = reconcileClaimReviews([p], queue, '2026-10-21');
  assert.equal(queue.items.find(i => i.id === review.id).first_seen, new Date(now).toISOString());
  assert.equal(queue.items.find(i => i.id === pending.id).status, 'open');
  p.claims.free_access = claim('free_plan');
  queue = reconcileClaimReviews([p], queue, '2026-10-22');
  assert.equal(queue.items.find(i => i.id === review.id).status, 'resolved');
  assert.equal(queue.items.find(i => i.id === pending.id).status, 'open');
});
test('canonical provider claims validate without legacy provider-wide booleans', () => {
  const providers = validateProviders(JSON.parse(fs.readFileSync(new URL('../../providers.json', import.meta.url))));
  assert.ok(providers.length > 0);
  assert.equal(providers.filter(p => 'verified' in p || 'free_tier' in p).length, 0);
});

test('supporting billing sources are validated and their pending changes affect related claims',()=>{
 const p=provider(),url='https://example.com/billing';p.claims.pricing.evidence.sources=[{label:'Billing requirements',url}];
 assert.ok(validateProviders([p],now));
 const queue={items:[{provider_id:p.id,kind:'source_change',status:'open',url}]};
 assert.equal(providerClaims(p,queue,now).pricing.state,'needs_review');assert.equal(providerClaims(p,queue,now).guide.state,'confirmed');
 for(const source of [{label:'Unsafe',url:'javascript:alert(1)'},{label:'Credentials',url:'https://user:pass@example.com'},{label:'',url}]){p.claims.pricing.evidence.sources=[source];assert.throws(()=>validateProviders([p],now),/supporting sources/);}
});

test('description expiry and source changes are independent of pricing and setup dates', () => {
 const p=provider();p.claims.description.evidence.url='https://example.com/purpose';p.claims.description.review_after='2026-10-21';
 const before=structuredClone(p.claims.pricing),queue={items:[]};
 assert.equal(providerClaims(p,queue,'2026-10-21').description.state,'overdue');
 assert.equal(providerClaims(p,queue,'2026-10-21').pricing.state,'confirmed');
 const reviews=reconcileClaimReviews([p],queue,'2026-10-21');
 assert.equal(reviews.items.find(i=>i.field==='description')?.reason,'overdue');
 p.claims.description.review_after='2026-11-18';
 const changed={items:[{provider_id:p.id,kind:'source_change',url:'https://example.com/purpose',status:'open'}]};
 assert.equal(providerClaims(p,changed,'2026-10-21').description.state,'needs_review');
 assert.equal(providerClaims(p,changed,'2026-10-21').guide.state,'confirmed');
 assert.deepEqual(p.claims.pricing,before);
});
test('brief descriptions reject missing, oversized, multiline and markup values', () => {
 for(const value of [null,'Best platform.', 'x '.repeat(100),'Run code\nin a hosted environment with file access and tools.','Run <b>code</b> in a hosted environment with file access and tools.']) {
  const p=provider();p.claims.description.value=value;assert.throws(()=>validateProviders([p],now),/Invalid brief description/);
 }
 const p=provider();delete p.claims.description;assert.throws(()=>validateProviders([p],now),/description claim/);
});
