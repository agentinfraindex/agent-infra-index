import assert from 'node:assert/strict';
import test from 'node:test';
import data from '../../providers.json' with { type: 'json' };
import { readCatalog } from '../../site/src/lib/catalog.mjs';
import { sandboxHours, browserHours } from '../../site/src/lib/pricing.mjs';
import { monthlyExample, monthlyPlan, monthlyUsd } from '../../site/src/lib/monthly.mjs';
import { publicDirectory } from '../../site/src/lib/public-directory.mjs';

const { providers, categories } = readCatalog(data);
const listing = id => providers.find(p => p.id === id);
const plan = id => monthlyPlan(id, listing(id).claims.pricing, listing(id).category);
const cost = (id, hours) => monthlyUsd(plan(id), hours);

test('examples cover exactly the two hourly tables and preserve reasons, dates and sources', () => {
  const listed = providers.map(p => ({ ...p, freshness: {} }));
  const rows = [...sandboxHours(listed), ...browserHours(listed)];
  const examples = publicDirectory(providers, categories, '2026-12-17').providers.filter(p => p.monthly_example);
  assert.deepEqual(examples.map(p => p.id).sort(), rows.map(r => r.id).sort());
  for (const { id, monthly_example: item } of examples) {
    const { scope, verified_at, evidence } = listing(id).claims.pricing;
    assert.equal(item.verified_at, verified_at);
    assert.equal(item.source_url, evidence.url);
    const hour = scope.browser_hour ?? scope.compute_hour;
    if (hour.startsWith('Unknown')) {
      assert.equal(item.usd, null);
      assert.equal(item.terms, scope.browser_meter ?? hour);
      assert.equal(cost(id, 0), null);
    } else {
      assert.ok(Number.isFinite(item.usd), id);
    }
  }
});

test('recurring allowances offset usage only, and introductory offers never recur', () => {
  assert.equal(cost('e2b', 100), 10.89);
  assert.equal(cost('steel', 25), 2.5);
  assert.equal(cost('browser-use-cloud', 0.5), 0.03);
  assert.equal(cost('modal', 100), 0);
  assert.equal(cost('modal', 2000), 11.4);
  assert.equal(cost('testmu-embody', 100), 11);
  assert.equal(cost('browserbase', 0), 20);
  assert.equal(cost('browserbase', 100), 20);
  assert.equal(cost('browserbase', 101), 20.12);
  assert.equal(cost('browserless', 200), 33);
  assert.equal(cost('hyperbrowser', 301), 30.1);
  assert.equal(cost('cloudflare-browser-rendering', 25), 6.35);
  assert.equal(cost('kernel', 100), 1);
  assert.equal(cost('solari', 201), 20.1);
  assert.equal(cost('scrapfly-cloud-browser', 277), 30);
  assert.equal(cost('scrapfly-cloud-browser', 278), null);
});

test('PC Place estimates running time for one 4 GB PC up to its 30-day cap', () => {
  const id = 'pc-place';
  const item = monthlyExample(listing(id)).monthly_example;
  assert.equal(item.hours, 100);
  assert.equal(item.usd, 1.60);
  assert.match(item.terms, /Paused disk charges count toward the cap but are excluded/);
  assert.equal(cost(id, 0), 0);
  assert.equal(cost(id, 499), 7.98);
  assert.equal(cost(id, 500), 8);
  assert.equal(cost(id, 30 * 24), 8);
  assert.equal(cost(id, 721), null);
  for (const key of ['compute_hour', 'hourly_rates', 'monthly_caps', 'plans', 'billing']) {
    const p = structuredClone(listing(id));
    p.claims.pricing.scope[key] = 'Terms changed';
    assert.equal(monthlyExample(p).monthly_example.usd, null, key);
  }
});

test('invalid hours, changed evidence and unconfirmed claims cannot produce a bill', () => {
  for (const hours of [null, '', -1, NaN, Infinity, 1000001]) assert.equal(cost('modal', hours), null);
  const p = structuredClone(listing('browserbase'));
  const claim = p.claims.pricing;
  claim.scope.browser_plan = 'Developer · $40/month';
  assert.equal(monthlyExample(p).monthly_example.usd, null);
  claim.scope.browser_plan = listing(p.id).claims.pricing.scope.browser_plan;
  claim.scope.browser_hour = '$0.22 overage';
  assert.equal(monthlyExample(p).monthly_example.usd, null);
  claim.status = 'unverified';
  assert.deepEqual(monthlyExample(p), {});
});

test('all sandbox listings have dated examples, including failed pricing reviews', () => {
  const listed = providers.filter(p => !p.coverage.archived && p.coverage.categories.includes('sandboxes'));
  const rows = sandboxHours(listed.map(p => ({ ...p, freshness: {} })));
  assert.deepEqual(rows.map(r => r.id).sort(), listed.map(p => p.id).sort());
  for (const id of ['runloop', 'codesandbox-sdk', 'sandbox0']) {
    const p = structuredClone(listing(id));
    const item = monthlyExample(p).monthly_example;
    assert.equal(item.usd, null);
    assert.equal(item.verified_at, null);
    assert.equal(item.reviewed_at, p.claims.pricing.reviewed_at);
    p.claims.pricing.scope.compute_hour = '$0.10';
    assert.deepEqual(monthlyExample(p), {});
  }
});

test('default VM pools precede the minimum and trial Pod-hours never recur', () => {
  assert.equal(plan('freestyle').rate, 4 * 0.04032 + 8 * 0.0129);
  assert.equal(cost('freestyle', 0), 50);
  assert.equal(cost('freestyle', 50), 50);
  assert.equal(cost('freestyle', 239), 50);
  assert.equal(cost('freestyle', 240), 50.25);
  assert.equal(cost('macswarm', 1), 1);
  assert.equal(cost('macswarm', 15), 15);
  for (const [id, key] of [['freestyle', 'paid_allowance'], ['freestyle', 'hourly_rates'], ['macswarm', 'hourly_rates']]) {
    const p = structuredClone(listing(id));
    p.claims.pricing.scope[key] = 'Terms changed';
    assert.equal(monthlyExample(p).monthly_example.usd, null);
  }
});

test('named plans charge only beyond their recurring pools and fail closed on rate changes', () => {
  assert.equal(cost('skyvern', 25), 29);
  assert.equal(cost('skyvern', 200), 35);
  assert.equal(cost('sandscale', 750), 25);
  assert.equal(cost('sandscale', 751), 25.10);
  assert.equal(cost('uno', 750), 5);
  assert.equal(cost('uno', 850), 6.20);
  assert.equal(cost('canter', 720), 12);
  assert.equal(cost('daytona', 100), 18.65);
  for (const id of ['daytona', 'upstash-box', 'northflank-sandboxes', 'canter', 'phron',
    'sandscale', 'uno', 'sidehop', 'simular-box', 'gpyou', 'skyvern']) {
    const p = structuredClone(listing(id));
    const scope = p.claims.pricing.scope;
    scope[id === 'skyvern' ? 'browser_meter' : 'hourly_rates'] = 'Terms changed';
    assert.equal(monthlyExample(p).monthly_example.usd, null, id);
  }
});
