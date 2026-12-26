import test from 'node:test';
import assert from 'node:assert/strict';
import providers from '../../providers.json' with { type: 'json' };
import { sandboxRouterDataset } from '../../site/src/lib/sandbox-router.mjs';

test('review-only pricing and access remain unverified in the router', () => {
  const provider = structuredClone(providers.find(p => p.id === 'runloop'));
  for (const field of ['pricing', 'free_access']) {
    Object.assign(provider.claims[field], { status: 'unverified', verified_at: null, reviewed_at: '2026-12-18' });
  }
  const { facts } = sandboxRouterDataset([provider]).rows[0];
  for (const fact of [facts.price, facts.free_tier]) {
    assert.equal(fact.state, 'unknown');
    assert.equal(fact.review.verified_at, null);
    assert.equal(fact.review.reviewed_at, '2026-12-18');
    assert.equal(fact.review.checked_at, '2026-12-18');
  }
});

test('direct and quoted evidence preserve independent dates for active secondary memberships', () => {
  const provider = structuredClone(providers.find(p => p.id === 'e2b'));
  provider.category = 'browser';
  provider.coverage = { categories: ['browser', 'sandboxes'], archived: false };
  const archived = { ...provider, id: 'archived', coverage: { ...provider.coverage, archived: true } };
  Object.assign(provider.claims.pricing, { verified_at: '2026-12-10', reviewed_at: '2026-12-18' });
  const { rows } = sandboxRouterDataset([provider, archived]);
  assert.deepEqual(rows.map(r => r.id), [provider.id]);
  const { price, billing_unit } = rows[0].facts;
  for (const fact of [price, billing_unit]) {
    assert.equal(fact.evidence.verified_at, '2026-12-10');
    assert.equal(fact.evidence.reviewed_at, '2026-12-18');
    assert.equal(fact.evidence.checked_at, '2026-12-10');
  }
});
