import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../../providers.json' with { type: 'json' };
import { readCatalog } from '../../site/src/lib/catalog.mjs';
import { claimState, providerClaims, reconcileClaimReviews, validateProviders } from '../../site/src/lib/claims.mjs';
import { pricingDeadline, pricingReviewDays, reviewLabel } from '../../site/src/lib/pricing-review.mjs';
import { pricingComparison } from '../../site/src/lib/pricing-comparisons.mjs';
import { monthlyExample } from '../../site/src/lib/monthly.mjs';

const { providers } = readCatalog(data);
const listing = id => structuredClone(providers.find(p => p.id === id));

test('every published price and access deadline uses the original verification date', () => {
  for (const p of providers) for (const field of ['pricing', 'free_access']) {
    const claim = p.claims[field];
    assert.equal(claim.review_after, pricingDeadline(claim), p.id + '.' + field);
  }
});

test('software, OSS licenses and protocol-only claims expire at 30 UTC days', () => {
  for (const review_basis of ['software', 'protocol']) {
    const c = { review_basis, status: 'confirmed', verified_at: '2026-12-19', reviewed_at: '2027-01-01' };
    c.review_after = pricingDeadline(c);
    assert.equal(c.review_after, '2027-01-18');
    assert.equal(claimState(c, { now: '2027-01-17T23:59:59Z' }), 'confirmed');
    assert.equal(claimState(c, { now: '2027-01-18' }), 'overdue');
    assert.equal(reviewLabel(pricingReviewDays(c), c.review_after, false), '30-day review · due 2027-01-18');
  }
  for (const id of ['adf', 'anthropic-sandbox-runtime', 'chrome-devtools-mcp', 'stagehand']) {
    const { pricing, free_access } = listing(id).claims;
    assert.equal(pricingReviewDays(pricing), 30);
    assert.equal(pricingReviewDays(free_access), 30);
  }
});

test('metered plans, promotions, trials, credits and mixed software offers stay weekly', () => {
  for (const value of ['Metered hourly', 'Promotional price', 'trial', 'intro_credit', 'free_beta']) {
    const c = { value, status: 'confirmed', verified_at: '2026-12-28' };
    assert.equal(pricingDeadline(c), '2027-01-04');
    assert.equal(reviewLabel(pricingReviewDays(c), pricingDeadline(c), false), '7-day review · due 2027-01-04');
  }
  for (const id of ['hindsight', 'agent-barn', 'hol-guard', 'promptfoo', 'pipecat', 'coinbase-x402']) {
    const { pricing, free_access } = listing(id).claims;
    assert.equal(pricingReviewDays(pricing), 7);
    assert.equal(pricingReviewDays(free_access), 7);
  }
  const toolkit = listing('stripe-agent-toolkit').claims;
  assert.equal(pricingReviewDays(toolkit.free_access), 30);
  assert.equal(pricingReviewDays(toolkit.pricing), 7);
  const p = listing('e2b');
  p.claims.free_access.review_basis = 'software';
  p.claims.free_access.review_after = pricingDeadline(p.claims.free_access);
  assert.throws(() => validateProviders([p]), /Invalid pricing review basis/);
});

test('a review without verification starts no window', () => {
  const c = { status: 'unverified', verified_at: null, reviewed_at: '2026-12-31', review_basis: 'software' };
  assert.equal(pricingDeadline(c), null);
  assert.equal(pricingDeadline({ ...c, status: 'confirmed' }), null);
  assert.equal(claimState(c, { pending: true }), 'unverified');
  assert.match(reviewLabel(30, null, false), /awaiting verification/);
});

test('primary and supporting changes immediately interrupt both windows and keep reviews open', () => {
  for (const id of ['e2b', 'adf']) {
    const p = listing(id);
    const c = p.claims.pricing;
    const now = c.verified_at;
    const extra = 'https://example.org/terms';
    c.evidence.sources = [{ url: extra, label: 'Terms' }];
    for (const url of [extra, c.evidence.url]) {
      const item = { id: 'alert', provider_id: id, kind: 'source_change', status: 'open', url };
      const queue = { items: [item] };
      p.freshness = providerClaims(p, queue, now);
      assert.equal(p.freshness.pricing.state, 'needs_review');
      if (url === extra) assert.equal(p.freshness.free.state, 'confirmed');
      const [row] = pricingComparison('sandbox-monthly', [p], now).rows;
      assert.equal(row.exclusion_reason, 'needs_review');
      assert.match(reviewLabel(row.review_window_days, row.review_after, row.source_changed), /source changed, due now/);
      assert.equal(monthlyExample(p).monthly_example.usd, null);
      const next = reconcileClaimReviews([p], queue, now);
      const review = next.items.find(i => i.field === 'pricing');
      assert.equal(review.status, 'open');
      assert.equal(review.reason, 'needs_review');
      item.status = 'resolved';
      assert.equal(providerClaims(p, queue, now).pricing.current, true);
      assert.equal(reconcileClaimReviews([p], next, now).items.find(i => i.field === 'pricing').status, 'resolved');
      assert.equal(pricingDeadline(c), c.review_after);
    }
  }
});

test('an expired date remains visible when changed evidence also needs attention', () => {
  const p = listing('e2b');
  const { evidence, review_after } = p.claims.pricing;
  const queue = { items: [{ provider_id: p.id, kind: 'source_change', status: 'open', url: evidence.url }] };
  p.freshness = providerClaims(p, queue, review_after);
  const [row] = pricingComparison('sandbox-monthly', [p], review_after).rows;
  assert.equal(row.exclusion_reason, 'overdue');
  assert.equal(row.source_changed, true);
  assert.deepEqual(row.points, []);
  assert.equal(monthlyExample(p).monthly_example.usd, null);
});
