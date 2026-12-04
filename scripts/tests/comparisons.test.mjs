import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { comparisonBatch, comparisonPairs } from '../../site/src/lib/comparisons.mjs';
import { loadSnapshots, makeSnapshot, snapshotSlug } from '../../site/src/lib/benchmark-snapshots.mjs';
import { providerCard } from '../../site/src/lib/social-cards.mjs';
import { resultBadge } from '../../site/src/lib/badges.mjs';
import { readCatalog } from '../../site/src/lib/catalog.mjs';

const providers = readCatalog(JSON.parse(fs.readFileSync(new URL('../../providers.json', import.meta.url)))).providers;
const snapshots = loadSnapshots();
const steel = providers.find(p => p.id === 'steel');
const batch = (samples, date = '2026-11-09T06:00:00Z') => makeSnapshot('2026-W46', {
  kind: 'browser', provider: 'steel', name: 'Steel', slug: 'steel', methodology_version: 2, date, samples,
});

test('all measured same-category pairs have a unique alphabetical canonical slug; no listed-only providers', () => {
  const throughW48 = snapshots.filter(s => s.week <= '2026-W48');
  const pairs = comparisonPairs(providers, throughW48);
  assert.equal(pairs.length, 24);
  assert.equal(pairs.filter(p => p.category === 'sandboxes').length, 3);
  assert.equal(pairs.filter(p => p.category === 'browser').length, 21);
  assert.equal(new Set(pairs.map(p => p.url)).size, 24);
  assert.deepEqual(comparisonPairs([...providers].reverse(), [...throughW48].reverse()), pairs);
  for (const pair of pairs) {
    const [a, b] = pair.batches;
    assert.ok(a.provider.id < b.provider.id);
    assert.equal(a.provider.category, b.provider.category);
    assert.equal(a.data.workflow, b.data.workflow);
    assert.equal(pair.slug, `${a.provider.id}-vs-${b.provider.id}`);
    assert.equal(pair.url, `/compare/${pair.slug}/`);
    assert.doesNotMatch(pair.summary, /winner|fastest|best overall/i);
  }
  assert.deepEqual(pairs.filter(p => p.slug.includes('browser-use-cloud')).map(p => p.slug).sort(),
    ['browserbase', 'browserless', 'hyperbrowser', 'kernel', 'solari', 'steel'].map(slug => `browser-use-cloud-vs-${slug}`));
  assert.ok(pairs.some(p => p.slug === 'daytona-vs-e2b'));
  assert.ok(!pairs.some(p => /cloudbrowser|sandbox0/.test(p.slug)));
  assert.deepEqual(comparisonPairs(providers, []), []);
  assert.equal(comparisonBatch({ ...steel, category: 'sandboxes' }, snapshots), null);
  assert.ok(!comparisonPairs(providers.map(p => ({ ...p, coverage: { archived: true } })), snapshots).length);
});

test('comparison numbers and saved batch identity equal the latest badge and share card, without pooling', () => {
  for (const pair of comparisonPairs(providers, snapshots)) for (const b of pair.batches) {
    assert.deepEqual(b.data, providerCard(b.provider.id, snapshots).data);
    assert.deepEqual(b.data, resultBadge(b.provider.id, snapshots).data);
    assert.equal(b.resultUrl, `/benchmarks/results/${snapshotSlug(b.snapshot)}/`);
    const times = b.snapshot.result.samples.filter(s => s.ok).map(s => s.total_ms).filter(Number.isFinite).sort((a, b) => a - b);
    assert.equal(b.p95, times[Math.ceil(times.length * .95) - 1] ?? null);
  }
  const mixed = comparisonPairs(providers, snapshots.filter(s => s.week <= '2026-W45')).find(p => p.slug === 'browserbase-vs-browserless');
  assert.deepEqual(mixed.batches.map(b => b.data.week), ['2026-W43', '2026-W45']);
  assert.equal(mixed.batches[1].data.successful, 7);
  assert.equal(mixed.batches[1].data.recorded, 10);
  assert.equal(mixed.batches[1].data.referenceErrors, 3);
  assert.equal(mixed.batches[1].timingSamples, 7);
  assert.match(mixed.summary, /different weeks/);
  assert.match(mixed.summary, /7 of 10 samples/);
  assert.match(mixed.summary, /reference-error samples are excluded from timing/);
  assert.match(mixed.summary, /do not establish provider reliability/);
});

test('saved W46 publication updates Browserless comparisons, card and badge without changing older batches', () => {
  const saved = snapshots.filter(s => s.week <= '2026-W46');
  const mixed = comparisonPairs(providers, saved).find(p => p.slug === 'browserbase-vs-browserless');
  const b = mixed.batches[1];
  assert.deepEqual(mixed.batches.map(b => b.data.week), ['2026-W43', '2026-W46']);
  assert.equal(b.data.successful, 10);
  assert.equal(b.data.recorded, 10);
  assert.equal(b.data.referenceErrors, 0);
  assert.equal(b.timingSamples, 10);
  assert.equal((b.data.median / 1000).toFixed(2), '3.49');
  assert.deepEqual(b.data, providerCard('browserless', saved).data);
  const badge = resultBadge('browserless', saved);
  assert.deepEqual(b.data, badge.data);
  assert.equal(badge.value, '2026-W46 · 10/10 · p50 3.49 s');
  assert.match(mixed.summary, /different weeks/);
  assert.match(mixed.summary, /10 of 10 samples in 2026-W46/);
});

test('a later W46 batch replaces older data even when it has fewer successes; tie selection matches cards', () => {
  const later = batch([{ ok: false, error_kind: 'reference', total_ms: 99999 }]);
  const all = [...snapshots, later];
  const selected = comparisonBatch(steel, all);
  assert.equal(selected.data.week, '2026-W46');
  assert.equal(selected.data.successful, 0);
  assert.equal(selected.data.median, null);
  assert.equal(selected.p95, null);
  assert.deepEqual(selected.data, resultBadge('steel', all).data);
  const tie = batch([{ ok: true, total_ms: 50 }]);
  const tied = [...all, tie];
  assert.deepEqual(comparisonBatch(steel, tied).data, providerCard('steel', tied).data);
  assert.deepEqual(comparisonBatch(steel, [...tied].reverse()), comparisonBatch(steel, tied));
  const pair = comparisonPairs(providers, all).find(p => p.slug === 'kernel-vs-steel');
  assert.match(pair.summary, /0 of 1 samples in 2026-W46/);
  assert.match(pair.description, /2026-W43 \/ 2026-W46/);
});

test('p50/p95 exclude failed and reference samples; empty, missing, zero and nearest-rank values stay honest', () => {
  const selected = comparisonBatch(steel, [batch([
    { ok: true, total_ms: 100 }, { ok: true, total_ms: 300 },
    { ok: false, error_kind: 'reference', total_ms: 99999 }, { ok: false, error_kind: 'timeout', total_ms: 88888 },
  ])]);
  assert.equal(selected.data.median, 200);
  assert.equal(selected.p95, 300);
  assert.equal(selected.timingSamples, 2);
  assert.equal(selected.data.recorded, 4);
  assert.equal(selected.data.referenceErrors, 1);
  for (const samples of [[], [{ ok: false, error_kind: 'reference' }], [{ ok: true }]]) {
    const empty = comparisonBatch(steel, [batch(samples)]);
    assert.equal(empty.p95, null);
    assert.equal(empty.timingSamples, 0);
  }
  const zero = comparisonBatch(steel, [batch([{ ok: true, total_ms: 0 }])]);
  assert.equal(zero.p95, 0);
  assert.equal(zero.data.median, 0);
  const twenty = comparisonBatch(steel, [batch(Array.from({ length: 20 }, (_, i) => ({ ok: true, total_ms: i + 1 })))]);
  assert.equal(twenty.p95, 19);
});

test('pricing and eligibility keep original claim values, dates, unresolved status and scope', () => {
  const before = JSON.stringify(providers);
  const pairs = comparisonPairs(providers, snapshots);
  const hyperbrowser = pairs.flatMap(p => p.batches).find(b => b.provider.id === 'hyperbrowser').provider;
  assert.equal(hyperbrowser.claims.free_access.status, 'unverified');
  assert.equal(hyperbrowser.claims.free_access.verified_at, null);
  assert.match(hyperbrowser.claims.free_access.scope.unresolved, /renewal period.*not established/);
  for (const b of pairs.flatMap(p => p.batches)) assert.equal(b.provider.claims, providers.find(p => p.id === b.provider.id).claims);
  assert.equal(JSON.stringify(providers), before);
});
