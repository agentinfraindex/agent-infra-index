import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import data from '../../providers.json' with { type: 'json' };
import { readCatalog } from '../../site/src/lib/catalog.mjs';
import { providerClaims } from '../../site/src/lib/claims.mjs';
import { loadSnapshots, snapshotSlug } from '../../site/src/lib/benchmark-snapshots.mjs';
import { browserLatency } from '../../site/src/lib/browser-latency.mjs';
import { pricingComparison, pricingDatasets } from '../../site/src/lib/pricing-comparisons.mjs';
import { comparisonCharts } from '../../site/src/lib/comparison-charts.mjs';
import { monthlyPlan, monthlyUsd } from '../../site/src/lib/monthly.mjs';

// Mirror the site's data loader, including any local review queue that marks claims for review.
const queuePath = new URL('../../data/review/queue.json', import.meta.url);
const queue = fs.existsSync(queuePath) ? JSON.parse(fs.readFileSync(queuePath, 'utf8')) : { items: [] };
const { providers: catalogProviders } = readCatalog(data);
const providers = catalogProviders.map(p => ({ ...p, freshness: providerClaims(p, queue) }));
const snapshots = loadSnapshots();
// Exercise each comparison on its actual review date.
const reviewDay = id => id.endsWith('-monthly') ? '2026-12-31' : '2026-12-21';
const pricing = id => pricingComparison(id, catalogProviders, reviewDay(id));
const row = (dataset, id) => dataset.rows.find(r => r.provider_id === id);
const plotted = dataset => dataset.rows.filter(r => !r.exclusion_reason);
const latency = (week, batches = snapshots) => browserLatency(week, batches, providers);
const [w43] = latency('2026-W43');

test('all four pricing datasets include every listing, dated evidence and explicit exclusions', () => {
  const counts = { 'web-data': [12, 6], 'memory-entry': [20, 9], 'browser-monthly': [20, 11], 'sandbox-monthly': [39, 23] };
  assert.deepEqual([...pricingDatasets].sort(), Object.keys(counts).sort());
  for (const id of pricingDatasets) {
    const dataset = pricing(id);
    assert.equal(dataset.schema_version, 1);
    assert.equal(dataset.json_url, '/data/pricing/' + id + '.json');
    assert.deepEqual([dataset.rows.length, plotted(dataset).length], counts[id]);
    const listed = catalogProviders.filter(p => !p.coverage.archived && p.coverage.categories.includes(dataset.category));
    assert.deepEqual(dataset.rows.map(r => r.provider_id).sort(), listed.map(p => p.id).sort());
    for (const p of listed) {
      const r = row(dataset, p.id);
      assert.equal(r.source_url, p.claims.pricing.evidence.url);
      assert.equal(r.verified_at, p.claims.pricing.verified_at);
      assert.equal(r.review_after, p.claims.pricing.review_after);
      if (r.exclusion_reason) assert.ok(r.explanation);
      else assert.equal(r.review_state, 'confirmed');
    }
  }
});

test('search keeps discrete modes, disjoint ranges, open bounds and conditional credits distinct', () => {
  const dataset = pricing('web-data');
  const rates = id => row(dataset, id).prices;
  assert.deepEqual(rates('exa').map(p => [p.mode, p.kind, p.usd]),
    [['lite', 'point', 4], ['auto', 'point', 7], ['deep', 'point', 12]]);
  assert.deepEqual(rates('linkup').map(p => [p.mode, p.kind, p.min_usd, p.max_usd]),
    [['standard', 'range', 5, 6], ['deep', 'range', 50, 55]]);
  assert.equal(rates('keenable')[0].usd, 4);
  assert.equal(rates('you-com')[0].usd, 5);
  assert.deepEqual(rates('parallel').map(p => [p.kind, p.min_usd, p.max_usd]), [['starting_at', 1, null]]);
  const fire = row(dataset, 'firecrawl');
  assert.equal(fire.derived, true);
  assert.equal(fire.results_per_request, 10);
  assert.equal(fire.prices[0].kind, 'conditional');
  assert.equal(fire.prices[0].usd, 10);
  assert.match(fire.assumptions, /2,000 credits.*\$5.*Hobby.*subscription and included credits/);
  for (const id of ['tavily', 'jina-reader', 'crawl4ai', 'social-fetch']) {
    assert.equal(rates(id)[0].kind, 'unknown');
    assert.equal(rates(id)[0].min_usd, null);
    assert.equal(rates(id)[0].max_usd, null);
  }
  for (const svg of Object.values(comparisonCharts(dataset)[0])) {
    const series = id => svg.split('data-series="' + id + '"')[1].split('</g>')[0];
    assert.equal(series('exa').match(/<circle/g).length, 3);
    assert.equal(series('linkup').match(/<path/g).length, 2);
    assert.match(series('parallel'), /from \$1/);
    assert.match(series('firecrawl'), /<circle[^>]+fill="white".*\$10/);
  }
});

test('DataRoute plots only the paid organic search rate on its review date', () => {
  const provider = structuredClone(catalogProviders.find(p => p.id === 'dataroute'));
  const comparison = () => pricingComparison('web-data', [provider], '2027-01-01').rows[0];
  const rate = comparison();
  assert.equal(rate.results_per_request, 10);
  assert.deepEqual(rate.prices.map(p => [p.mode, p.usd]), [['search_serp', 8]]);
  assert.equal(row(pricing('web-data'), 'dataroute').exclusion_reason, 'unverified');
  provider.claims.pricing.scope.usage_rate = 'Web-to-Markdown costs $1.50 per 1,000 calls.';
  assert.equal(comparison().exclusion_reason, 'evidence_changed');
});

test('memory distinguishes zero fixed fees, subscriptions, minimums, GBP and unknown costs', () => {
  const dataset = pricing('memory-entry');
  assert.deepEqual(Object.fromEntries(plotted(dataset).map(r => [r.provider_id, r.monthly_fixed_amount])), {
    cognee: 0, hindsight: 0, 'upstash-vector': 0, zilliz: 0, letta: 20, supermemory: 19, pinecone: 20, weaviate: 45, zep: 125,
  });
  for (const r of dataset.rows) {
    assert.equal(r.total_workload_cost_usd, null);
    assert.equal(r.comparable_on_usd_axis, !r.exclusion_reason);
    if (r.monthly_fixed_amount === 0) assert.equal(r.commitment_kind, 'metered');
  }
  assert.equal(row(dataset, 'weaviate').commitment_kind, 'minimum');
  assert.equal(row(dataset, 'vaas-x').currency, 'GBP');
  assert.equal(row(dataset, 'vaas-x').exclusion_reason, 'different_currency');
  assert.equal(row(dataset, 'qdrant').monthly_fixed_amount, null);
  assert.equal(row(dataset, 'pgvector').exclusion_reason, 'self_hosted');
});

test('monthly curves sample the existing models, including allowances, plan minimums and prepaid limits', () => {
  for (const id of ['browser-monthly', 'sandbox-monthly']) {
    const dataset = pricing(id);
    for (const r of dataset.rows) {
      if (r.exclusion_reason) {
        assert.deepEqual(r.points, []);
        assert.equal(r.base_usd, null);
        continue;
      }
      const provider = providers.find(p => p.id === r.provider_id);
      const model = monthlyPlan(provider.id, provider.claims.pricing, dataset.category);
      assert.equal(r.included_usage_value_usd, model.included);
      assert.equal(r.rate_usd_per_billed_hour, model.rate);
      assert.equal(r.points[0].usd, model.base);
      for (const { hours, usd } of r.points) assert.equal(usd, monthlyUsd(model, hours));
      for (const h of [0, ...dataset.checkpoints]) assert.ok(r.points.some(p => p.hours === h));
      if (r.included_hours <= 400) assert.ok(r.points.some(p => p.hours === r.included_hours));
      if (dataset.category === 'sandboxes') {
        assert.ok(provider.claims.pricing.scope.default_size.startsWith(r.configuration));
        assert.equal(r.resource_equivalent, false);
      }
    }
  }
  const browser = pricing('browser-monthly');
  const prepaid = row(browser, 'scrapfly-cloud-browser');
  assert.equal(prepaid.unknown_after_hours, 200000 / 720);
  assert.deepEqual(prepaid.points.filter(p => p.usd !== null).at(-1), { hours: 200000 / 720, usd: 30 });
  assert.equal(prepaid.points.at(-1).usd, null);
  assert.equal(row(browser, 'browserless').billing_period, 'annual');
  assert.equal(row(browser, 'browserbase').points.find(p => p.hours === 150).usd, 26);
  const sandbox = pricing('sandbox-monthly');
  assert.match(row(sandbox, 'modal').configuration, /0.125 physical cores and 128 MiB/);
  assert.deepEqual(Object.fromEntries(plotted(sandbox).map(r => [r.provider_id, r.points.at(-1).usd])), {
    archil: 38, beam: 24, blinkvm: 23.04, boat: 20, e2b: 43.56, freestyle: 92.57,
    heaven: 12.96, instabox: 20, luxor: 66.24, macswarm: 400, modal: 0, 'testmu-embody': 47,
    'simular-box': 80, canter: 6.67, daytona: 74.6, gpyou: 3.2, 'northflank-sandboxes': 13.33,
    'pc-place': 6.4, phron: 2.32, sandscale: 25, sidehop: 32, uno: 5, 'upstash-box': 4.44,
  });
});

test('BitFetcher prices billed time without applying signup credit or rounding usage up to a purchase', () => {
  const provider = catalogProviders.find(p => p.id === 'bitfetcher');
  const { pricing, free_access } = provider.claims;
  const dataset = pricingComparison('browser-monthly', [provider], pricing.verified_at);
  const rate = row(dataset, provider.id);
  assert.equal(free_access.value, 'intro_credit');
  assert.equal(free_access.card_required, 'no');
  assert.equal(rate.rate_usd_per_billed_hour, 2 * 60 * 0.50 / 1000);
  assert.equal(rate.included_usage_value_usd, 0);
  assert.equal(rate.one_time_credits_applied, false);
  assert.equal(rate.points.find(p => p.hours === 100).usd, 6);
  assert.match(rate.terms, /\$5 minimum.*traffic.*reCAPTCHA/);
});

test('the Kitesurf beta has no Browser Run hourly rate or monthly curve', () => {
  const kite = catalogProviders.find(p => p.id === 'kitesurf');
  const dataset = pricingComparison('browser-monthly', [kite], kite.claims.pricing.verified_at);
  const beta = row(dataset, kite.id);
  assert.equal(kite.claims.free_access.value, 'free_beta');
  assert.equal(beta.exclusion_reason, 'incompatible_unit');
  assert.equal(beta.rate_usd_per_billed_hour, null);
  assert.deepEqual(beta.points, []);
});

test('example configurations stay distinct from defaults and require matching evidence', () => {
  const sandbox = pricing('sandbox-monthly');
  assert.equal(row(sandbox, 'modal').comparison_basis, 'vendor_default_configuration');
  for (const id of ['pc-place', 'daytona', 'phron', 'uno', 'canter', 'sandscale', 'upstash-box']) {
    const r = row(sandbox, id);
    assert.equal(r.comparison_basis, 'vendor_example_configuration');
    assert.equal(r.resource_equivalent, false);
    const provider = structuredClone(catalogProviders.find(p => p.id === id));
    provider.claims.pricing.scope.default_size = 'Different size';
    const changed = pricingComparison('sandbox-monthly', [provider], reviewDay('sandbox-monthly'));
    assert.equal(changed.rows[0].exclusion_reason, 'evidence_changed');
    assert.deepEqual(comparisonCharts(changed), []);
  }
});

test('overdue, unverified, flagged and changed evidence removes marks without dropping listings', () => {
  for (const [id, provider, field] of [
    ['web-data', 'exa', 'usage_rate'], ['web-data', 'firecrawl', 'billing_unit'],
    ['memory-entry', 'cognee', 'entry_plan'], ['browser-monthly', 'browserbase', 'browser_plan'],
    ['sandbox-monthly', 'e2b', 'default_size'],
  ]) {
    const p = structuredClone(catalogProviders.find(p => p.id === provider));
    const claim = p.claims.pricing;
    const check = (reason, date = reviewDay(id)) => {
      const dataset = pricingComparison(id, [p], date);
      assert.equal(dataset.rows[0].exclusion_reason, reason);
      assert.deepEqual(comparisonCharts(dataset), []);
      assert.equal(dataset.rows[0].prices?.[0].min_usd ?? dataset.rows[0].monthly_fixed_amount ?? dataset.rows[0].rate_usd_per_billed_hour ?? null, null);
    };
    check('overdue', claim.review_after);
    p.freshness = { pricing: { current: false, state: 'needs_review' } };
    check('needs_review');
    delete p.freshness;
    claim.status = 'unverified';
    check('unverified');
    claim.status = 'confirmed';
    claim.scope[field] = 'Terms changed';
    check('evidence_changed');
  }
});

test('W43 uses exact saved browser totals, immutable sources and successful counts', () => {
  assert.equal(w43.rows.length, 20);
  assert.equal(row(w43, 'bitfetcher').exclusion_reason, 'unmeasured');
  assert.equal(row(w43, 'kitesurf').exclusion_reason, 'unmeasured');
  assert.equal(w43.methodology_version, 2);
  assert.deepEqual(plotted(w43).map(r => [r.provider_id, (r.total_ms_p50 / 1000).toFixed(6), (r.total_ms_p90 / 1000).toFixed(6)]), [
    ['browserbase', '3.289277', '4.143558'], ['browserless', '2.996642', '3.879129'],
    ['hyperbrowser', '2.356528', '3.607051'], ['kernel', '2.089369', '6.389564'], ['steel', '3.139940', '3.919010'],
  ]);
  for (const r of plotted(w43)) {
    const s = snapshots.find(s => s.provider.id === r.provider_id && s.week === w43.week);
    assert.equal(r.total_ms_p50, s.result.summary.total_ms_p50);
    assert.equal(r.total_ms_p90, s.result.summary.total_ms_p90);
    assert.ok(r.snapshot_url.endsWith(snapshotSlug(s) + '.json'));
    assert.deepEqual([r.completed, r.recorded], [10, 10]);
  }
  assert.equal(row(w43, 'solari').exclusion_reason, 'different_week');
  assert.equal(row(w43, 'anchor-browser').exclusion_reason, 'unmeasured');
  assert.equal(row(w43, 'modal'), undefined);
});

test('scatter requires two distinct providers in the same workflow, week and method', () => {
  const week = '2026-W46';
  assert.equal(plotted(latency(week)[0]).length, 2);
  assert.equal(row(latency(week)[0], 'solari').completed, 9);
  assert.deepEqual(latency('2026-W48'), []);
  const [a, b] = structuredClone(snapshots.filter(s => s.week === week));
  assert.deepEqual(latency(week, [a, a]), []);
  b.method.version = b.result.methodology_version = 1;
  assert.deepEqual(latency(week, [a, b]), []);
  b.method.version = b.result.methodology_version = 2;
  b.result.summary.total_ms_p90 = null;
  assert.deepEqual(latency(week, [a, b]), []);
  const newer = structuredClone(a);
  newer.result.date = '2026-11-15T23:00:00Z';
  newer.result.samples.forEach(s => { s.ok = false; });
  assert.deepEqual(latency(week, [...snapshots, newer]), []);
});

test('all five charts use static, labelled, escaped SVG with marks only for eligible providers', () => {
  for (const dataset of [...pricingDatasets.map(pricing), structuredClone(w43)]) {
    const panels = comparisonCharts(dataset);
    assert.equal(panels.length, dataset.id === 'browser-monthly' ? 2 : dataset.id === 'sandbox-monthly' ? plotted(dataset).length : 1);
    const svg = panels.map(p => p.svg).join('');
    for (const r of dataset.rows) assert.equal(svg.includes('data-series="' + r.provider_id + '"'), !r.exclusion_reason);
    for (const chart of panels.flatMap(p => [p.svg, p.mobile].filter(Boolean))) {
      assert.match(chart, /^<svg[^>]+viewBox="[^"]+"[^>]+role="img">\s*<title>.+<\/title><desc>.+<\/desc>/);
      assert.doesNotMatch(chart, /NaN|Infinity|undefined|<script|onload=|quadrant|frontier|score/i);
    }
    for (const r of dataset.rows) r.name = 'A & <B> "C"';
    assert.match(comparisonCharts(dataset)[0].svg, /A &amp; &lt;B&gt; &quot;C&quot;/);
  }
});

const dist = new URL('../../site/dist/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, dist), 'utf8');
test('built endpoints, inline marks and exported tables agree across pricing, free-tier and week pages',
  { skip: !fs.existsSync(new URL('pricing/index.html', dist)) && 'Build the site first' }, () => {
    function checkPage(route, dataset) {
      const html = read(route + '/index.html'), md = read(route + '/index.md');
      const figure = html.split('data-comparison="' + dataset.id + '"')[1].split('</figure>')[0];
      assert.match(figure, /<details[^>]*>.*<table.*<caption.*scope="col".*scope="row"/s);
      assert.doesNotMatch(md, /<svg|utm_source=agentinfraindex/i);
      assert.ok(md.includes(dataset.json_url));
      for (const panel of comparisonCharts(dataset)) {
        assert.ok(figure.includes(panel.svg));
        if (panel.mobile) assert.ok(figure.includes(panel.mobile));
      }
      const table = md.split('Values, exclusions and sources').find(block =>
        block.includes(dataset.json_url) && block.includes(dataset.title + ' · ')).split('Download ')[0];
      for (const r of dataset.rows) {
        assert.ok(table.includes(r.name));
        if (r.exclusion_reason) assert.ok(table.includes(r.explanation));
        if (r.snapshot_url || r.source_url) assert.ok(table.includes(r.snapshot_url ?? r.source_url));
      }
      if (dataset.week === '2026-W43') assert.ok(table.includes('| 3.289277 | 4.143558 | 10 / 10 |'));
      if (dataset.id === 'web-data' && !row(dataset, 'linkup').exclusion_reason)
        assert.ok(table.includes('| standard | 5 | 6 |') && table.includes('| deep | 50 | 55 |'));
    }
    for (const id of pricingDatasets) {
      const json = JSON.parse(read('data/pricing/' + id + '.json'));
      assert.deepEqual(json, pricingComparison(id, providers));
      checkPage('pricing', json);
      if (['web-data', 'memory-entry'].includes(id)) checkPage('free-tier/' + json.category, json);
    }
    for (const week of new Set(snapshots.map(s => s.week))) {
      const json = JSON.parse(read('data/benchmarks/weeks/' + week + '.json'));
      assert.deepEqual(json.browser_latency, latency(week));
      const route = 'benchmarks/weeks/' + week;
      assert.equal(read(route + '/index.html').includes('data-comparison="browser-latency-'), json.browser_latency.length > 0);
      for (const dataset of json.browser_latency) checkPage(route, dataset);
    }
  });
