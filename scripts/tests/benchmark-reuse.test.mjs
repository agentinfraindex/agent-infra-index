import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkReuse, reusePermission } from '../../site/src/lib/benchmark-reuse.mjs';
import { loadSnapshots, makeSnapshot, snapshotSlug } from '../../site/src/lib/benchmark-snapshots.mjs';
import { serializeJsonLd } from '../../site/src/lib/seo.mjs';

const snapshots = loadSnapshots();
test('each saved week has parseable Dataset metadata, measured providers and exact sample counts', () => {
  const before = structuredClone(snapshots);
  for (const week of new Set(snapshots.map(s => s.week))) {
    const saved = snapshots.filter(s => s.week === week);
    const reuse = benchmarkReuse(week, snapshots);
    const schema = JSON.parse(serializeJsonLd(reuse.dataset));
    assert.equal(schema['@type'], 'Dataset');
    assert.equal(schema.creator.name, 'Agent Infra Index');
    assert.match(schema.name, new RegExp(week));
    assert.deepEqual(schema.about.map(p => p.name).sort(), [...new Set(saved.map(s => s.provider.name))].sort());
    assert.equal(reuse.recorded, saved.flatMap(s => s.result.samples).length);
    assert.equal(reuse.completed, saved.flatMap(s => s.result.samples).filter(s => s.ok).length);
    assert.equal(schema.variableMeasured.filter(v => v.name.startsWith('Recorded')).reduce((n, v) => n + v.value, 0), reuse.recorded);
    assert.equal(schema.variableMeasured.filter(v => v.name.startsWith('Completed')).reduce((n, v) => n + v.value, 0), reuse.completed);
    assert.match(reuse.citation, new RegExp(`${reuse.recorded} recorded samples`));
    assert.ok(reuse.citation.endsWith(schema.url));
    assert.equal(schema.license, `${schema.url}#reuse-permission`);
    assert.equal(reuse.data.reuse_permission, reusePermission);
    assert.deepEqual(schema.distribution.map(d => d.encodingFormat), ['application/json', 'text/csv']);
    assert.ok(schema.distribution.every(d => d.contentUrl.includes(`/weeks/${week}.`) && !d.contentUrl.includes('/latest.')));
    for (const field of ['offers', 'aggregateRating', 'datePublished']) assert.equal(schema[field], undefined);
    for (const { snapshot_url, ...batch } of reuse.data.batches) {
      assert.deepEqual(batch, saved.find(s => snapshotSlug(s) === snapshotSlug(batch)));
      assert.ok(snapshot_url.endsWith(`/snapshots/${snapshotSlug(batch)}.json`));
    }
  }
  assert.deepEqual(snapshots, before);
});

test('saved W46–W48 citations preserve their measurement dates, providers and batch counts', () => {
  const w46 = benchmarkReuse('2026-W46', snapshots);
  assert.equal(w46.dateLabel, '2026-11-09 to 2026-11-14 UTC');
  const dates = snapshots.filter(s => s.week === '2026-W46').map(s => s.result.date).sort();
  assert.equal(w46.dataset.temporalCoverage, dates.join('/'));
  assert.match(w46.citation, /20 recorded samples across 2 saved batches \/ 2 measured providers/);
  const w47 = benchmarkReuse('2026-W47', snapshots);
  assert.equal(w47.dataset.temporalCoverage, snapshots.find(s => s.week === '2026-W47').result.date);
  assert.deepEqual(w47.dataset.about.map(p => p.name), ['Browserless']);
  assert.match(w47.citation, /Measured 2026-11-16 UTC; 10 recorded samples across 1 saved batch \/ 1 measured provider/);
  const w48 = benchmarkReuse('2026-W48', snapshots);
  assert.deepEqual(w48.dataset.about.map(p => p.name), ['Browser Use Cloud']);
  assert.match(w48.citation, /Measured 2026-11-23 UTC; 10 recorded samples across 1 saved batch \/ 1 measured provider/);
  assert.equal(benchmarkReuse('2099-W01', snapshots), null);
});

test('reference failures stay recorded; timings and raw outcomes are not recomputed or pooled', () => {
  const reuse = benchmarkReuse('2026-W45', snapshots);
  assert.equal(reuse.recorded, 10);
  assert.equal(reuse.completed, 7);
  assert.ok(reuse.limits.includes('Reference-page errors are not provider reliability failures.'));
  assert.match(reuse.summaryCsv, /,10,7,/);
  assert.match(reuse.summaryCsv, /reference/);
  assert.equal(reuse.data.batches[0].result.summary.total_ms_p50, snapshots.find(s => s.week === '2026-W45').result.summary.total_ms_p50);
  assert.doesNotMatch(reuse.citation, /70%|reliability|uptime|fastest|best/);
});

// Use only the historical baseline and in-memory revisions in this scenario.
test('future week and multiple revisions generate dated citations/downloads without pooling or hardcoded weeks', () => {
  const baseline = snapshots.filter(s => s.week === '2026-W47');
  const [base] = baseline;
  const make = (date, version = 2) => makeSnapshot('2026-W48', { ...base.result,
    name: base.provider.name, slug: base.provider.slug, caveat: base.provider.caveat,
    date, methodology_version: version });
  const first = make('2026-11-23T06:00:00Z', 1), second = make('2026-11-23T07:00:00Z');
  const reuse = benchmarkReuse('2026-W48', [...baseline, second, first]);
  assert.match(reuse.citation, /2026-W48.*2026-11-23 UTC; 20 recorded samples across 2 saved batches \/ 1 measured provider/);
  assert.equal(reuse.dataset.temporalCoverage, '2026-11-23T06:00:00Z/2026-11-23T07:00:00Z');
  assert.equal(reuse.jsonUrl, '/data/benchmarks/weeks/2026-W48.json');
  assert.equal(reuse.csvUrl, '/data/benchmarks/weeks/2026-W48.csv');
  assert.match(reuse.chartUrl, /benchmarks-2026-W48-/);
  assert.equal(reuse.summaryCsv.trim().split('\r\n').length, 3);
  assert.equal(reuse.dataset.variableMeasured.length, 4);
  assert.match(reuse.dataset.description, /Initial method: cleanup was not verified/);
  assert.deepEqual(reuse, benchmarkReuse('2026-W48', [first, second, ...baseline]));
  assert.deepEqual(benchmarkReuse('2026-W47', baseline), benchmarkReuse('2026-W47', [...baseline, first, second]));
});

test('JSON-LD safely serializes special characters in measured provider names', () => {
  const fixture = structuredClone(snapshots.find(s => s.week === '2026-W47'));
  fixture.provider.name = 'A </script> & "B"';
  const encoded = serializeJsonLd(benchmarkReuse(fixture.week, [fixture]).dataset);
  assert.ok(!encoded.includes('<'));
  assert.equal(JSON.parse(encoded).about[0].name, fixture.provider.name);
});
