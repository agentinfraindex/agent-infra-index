import { displayUsd } from '../site/src/lib/monthly.mjs';
import { pageTitle } from '../site/src/lib/seo.mjs';
import { relatedLink } from '../site/src/lib/alternatives.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readCatalog } from '../site/src/lib/catalog.mjs';
import { loadSnapshots } from '../site/src/lib/benchmark-snapshots.mjs';
import { pricingPages, pricingGroups, PRICING_NOTICE, PRICING_HUB_TITLE, PRICING_HUB_DESCRIPTION } from '../site/src/lib/pricing.mjs';
import { ACCESS, claimPresentation, sourceContext } from '../site/src/lib/claims.mjs';
import { socialPreview } from '../site/src/lib/social-cards.mjs';
import { SITE } from '../site/src/lib/seo.mjs';

const text = html => html.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim();
const dist = process.argv[2] ?? 'site/dist';
const catalog = readCatalog(JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url))));
const queue = { items: [] };
const pages = pricingPages(catalog.providers, loadSnapshots());
const read = route => fs.readFileSync(path.join(dist, route, 'index.html'), 'utf8');
const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
const llms = fs.readFileSync(path.join(dist, 'llms-full.txt'), 'utf8');
const generated = fs.readdirSync(path.join(dist, 'p')).filter(id => fs.existsSync(path.join(dist, 'p', id, 'pricing/index.html')));
assert.deepEqual(generated.sort(), pages.map(p => p.provider.id).sort());
const titles = new Set(), descriptions = new Set();
for (const page of [{ url: '/pricing/', title: PRICING_HUB_TITLE, description: PRICING_HUB_DESCRIPTION }, ...pages]) {
  const html = read(page.url), main = html.match(/<main\b[^>]*>(.*?)<\/main>/s)[1];
  const md = fs.readFileSync(path.join(dist, page.url, 'index.md'), 'utf8');
  assert.equal(text(html.match(/<title>(.*?)<\/title>/s)[1]), pageTitle(`${page.title} | Agent Infra Index`));
  assert.equal(text(html.match(/name="description" content="([^"]*)"/)[1]), page.description);
  assert.ok(!titles.has(page.title) && !descriptions.has(page.description));
  titles.add(page.title); descriptions.add(page.description);
  assert.ok(html.includes(`rel="canonical" href="${SITE}${page.url}"`));
  assert.ok(html.includes(`property="og:image" content="${socialPreview(page.url).url}"`));
  assert.equal(sitemap.split(`<loc>${SITE}${page.url}</loc>`).length, 2);
  assert.ok(llms.includes(`${SITE}${page.url}index.md`));
  assert.doesNotMatch(text(main), /\b(best|cheapest|fastest|winner|ranked)\b/i);
  assert.ok(text(main).includes(PRICING_NOTICE));
  assert.ok(html.includes('data-public-subscribe-link') && html.includes('href="/subscribe/"'));
  assert.ok(html.match(/<footer\b.*?<\/footer>/s)[0].includes('href="/pricing/"'));
  if (!page.provider) continue;
  const p = page.provider;
  assert.ok(read(`/p/${p.id}/`).match(new RegExp(`href="${page.url}"[^>]*>Pricing</a>`)));
  const claims = [...main.matchAll(/<section\b[^>]*data-pricing-claim="([^"]+)"[^>]*>(.*?)<\/section>/gs)];
  assert.deepEqual(claims.map(c => c[1]), ['pricing', 'free_access']);
  for (const [ , field, section] of claims) {
    const claim = p.claims[field], value = field === 'pricing' ? claim.value ?? 'Not yet confirmed' : ACCESS[claim.value].label;
    assert.equal(text(section.match(/<p\b[^>]*data-saved-value[^>]*>(.*?)<\/p>/s)[1]), value);
    assert.ok(text(section).includes(claim.evidence.note));
    assert.ok(section.includes(`href="${claim.evidence.url}"`) && section.includes(`href="${p.pricing_url}"`));
    for (const source of claim.evidence.sources ?? []) assert.ok(section.includes(`href="${source.url}"`));
    if (claim.verified_at) assert.ok(section.includes(`datetime="${claim.verified_at}"`));
    if (claim.review_after) assert.ok(section.includes(`datetime="${claim.review_after}"`));
    const view = claimPresentation(claim, sourceContext(p, queue)[field]);
    assert.ok(section.includes(`data-state="${view.state}"`) && text(section).includes(view.label));
    assert.ok(text(section).includes(`Saved status: ${claim.status}`));
    for (const value of Object.values(claim.scope)) assert.ok(text(section).includes(String(value)));
    if (claim.review_note) assert.ok(text(section).includes(claim.review_note));
    assert.ok(md.includes(value) && md.includes(claim.evidence.url));
  }
  assert.equal(text(main.match(/<p\b[^>]*data-result[^>]*>(.*?)<\/p>/s)[1]), page.current.result);
  if (page.current.status) assert.ok(text(main).includes(page.current.status));
  assert.ok(text(main).includes(page.limits));
  assert.ok(main.includes(`href="/p/${p.id}/"`) && main.includes(`href="${relatedLink(p, catalog.providers).href}"`));
  assert.deepEqual([...main.matchAll(/href="(\/compare\/[^"/]+\/)"/g)].map(m => m[1]), page.comparisons.map(p => p.url));
  if (page.current.batch) for (const url of [page.current.batch.resultUrl, page.current.batch.weekUrl]) {
    assert.ok(main.includes(`href="${url}"`) && fs.existsSync(path.join(dist, url, 'index.html')));
  }
}
const hub = read('/pricing/');
const planTableCategories = ['memory', 'web-data', 'observability-evals', 'tools-mcp', 'voice-agents', 'inbox', 'durable-workflows', 'agent-file-storage', 'llm-gateways', 'real-time-messaging', 'agent-ops'];
for (const group of pricingGroups(catalog.providers, catalog.categories)) {
  const section = hub.match(new RegExp(`<section\\b[^>]*id="${planTableCategories.includes(group.id) ? group.id + '-list' : group.id}"[^>]*>(.*?)</section>`, 's'))[1];
  assert.deepEqual([...section.matchAll(/data-pricing-provider="([^"]+)"/g)].map(m => m[1]), group.providers.map(p => p.id));
  const rows = [...section.matchAll(/<li\b[^>]*data-pricing-provider="([^"]+)"[^>]*>(.*?)<\/li>/gs)];
  for (const [, id, html] of rows) {
    const claim = group.providers.find(p => p.id === id).claims.free_access;
    assert.ok(text(html).includes(ACCESS[claim.value].label) && text(html).includes(`(${claim.value})`));
    if (claim.verified_at) assert.ok(html.includes(`datetime="${claim.verified_at}"`));
    else assert.ok(text(html).includes('no confirmed verification date'));
  }
}
console.log(`Verified ${pages.length} provider pricing pages + category hub: exact claims/dates/scopes, freshness, saved results/status, order, metadata, discovery and signup`);
for (const path of ['/pricing/', '/free-tier/', '/free-tier/sandboxes/']) {
  const html = read(path);
  const rows = [...html.matchAll(/<tr\b[^>]*data-sandbox-hour="([^"]+)"[^>]*>(.*?)<\/tr>/gs)];
  const expected = pricingGroups(catalog.providers, catalog.categories).find(g => g.id === 'sandboxes')
    .providers;
  assert.ok(expected.length > 0);
  assert.deepEqual(rows.map(r => r[1]), expected.map(p => p.id));
  rows.forEach(([, id, row], i) => {
    const {scope, verified_at, reviewed_at, evidence} = expected[i].claims.pricing;
    assert.ok(row.includes(`href="${evidence.url}"`) && row.includes(`datetime="${verified_at ?? reviewed_at}"`), id);
    for (const field of ['compute_hour', 'default_size', 'hourly_rates']) assert.ok(text(row).includes(scope[field]), id);
  });
  assert.ok(html.includes('We did not run workloads or measure bills.'));
}

for (const route of ['/pricing/', '/free-tier/browser/']) {
  const html = read(route);
  assert.ok(html.includes('id="browser-hour"') && html.includes('proxies, CAPTCHA solving, storage'));
  const rows = [...html.matchAll(/<tr\b[^>]*data-browser-hour="([^"]+)"[^>]*>(.*?)<\/tr>/gs)];
  const expected = pricingGroups(catalog.providers, catalog.categories).find(g => g.id === 'browser')
    .providers.filter(p => p.claims.pricing.scope.browser_hour && p.claims.pricing.status === 'confirmed');
  assert.ok(expected.length > 0);
  assert.deepEqual(rows.map(r => r[1]), expected.map(p => p.id));
  rows.forEach(([, id, row], i) => {
    const { scope, verified_at, evidence } = expected[i].claims.pricing;
    for (const url of [evidence.url, expected[i].pricing_url]) assert.ok(row.includes('href="' + url + '"'), id);
    assert.ok(row.includes('datetime="' + verified_at + '"'), id);
    for (const field of ['browser_hour', 'browser_plan', 'browser_meter']) assert.ok(text(row).includes(scope[field]), id);
  });
}

const monthlyRows = [...hub.matchAll(/<tr\b[^>]*data-monthly="([^"]+)"[^>]*>(.*?)<\/tr>/gs)];
const markdown = fs.readFileSync(path.join(dist, 'pricing/index.md'), 'utf8');
const directory = JSON.parse(fs.readFileSync(path.join(dist, 'data/providers.json'), 'utf8'));
const examples = directory.providers.filter(p => p.monthly_example);
assert.ok(examples.length);
assert.deepEqual(monthlyRows.map(r => r[1]).sort(), examples.map(p => p.id).sort());
for (const [, id, row] of monthlyRows) {
  const { usd, terms, hours, verified_at, reviewed_at, source_url } = examples.find(p => p.id === id).monthly_example;
  const amount = displayUsd(usd);
  assert.ok(row.includes(`datetime="${verified_at ?? reviewed_at}"`) && row.includes(`href="${source_url}"`), id);
  assert.ok(text(row).includes(amount) && text(row).includes(terms), id);
  assert.ok(markdown.includes(`${hours} billed hours`) && markdown.includes(`| ${amount} | ${terms}`), id);
}
for (const route of ['/free-tier/sandboxes/', '/free-tier/browser/']) {
  assert.ok(read(route).includes('href="/pricing/#monthly-estimate"'));
}
console.log('Monthly examples match HTML, Markdown and provider JSON.');

for (const category of [...planTableCategories, 'a2a_hosting_payments']) {
  const anchor = category.replaceAll('_', '-');
  const expected = pricingGroups(catalog.providers, { [category]: {} })[0].providers;
  assert.ok(hub.includes(`href="#${anchor}"`));
  assert.ok(read(`/free-tier/${category}/`).includes(`href="/pricing/#${anchor}"`));
  for (const route of ['/pricing/', `/free-tier/${category}/`]) {
    const html = read(route);
    assert.equal(html.match(new RegExp(` id="${anchor}"`, "g"))?.length, 1);
    const rows = [...html.matchAll(new RegExp(`<tr\\b[^>]*data-${category}-price="([^"]+)"[^>]*>(.*?)</tr>`, "gs"))];
    if (category === 'a2a_hosting_payments') {
      const section = html.split('id="a2a-hosting-payments"')[1].split('</section>')[0];
      const groups = [...section.matchAll(/<table\b[^>]*>(.*?)<\/table>/gs)].map(([,table]) =>
        [...table.matchAll(/data-a2a_hosting_payments-price="([^"]+)"/g)].map(m => m[1]));
      const services = ['Hosting', 'A2A', 'Payments'];
      assert.deepEqual(groups.map(group => group.length), [3, 3, 5]);
      assert.deepEqual(groups, services.map(service => expected
        .filter(p => p.claims.pricing.scope.service === service).map(p => p.id)));
      assert.match(text(section), /model tokens.*networking and storage.*gas.*card-network fees.*enterprise add-ons.*tax/);
    } else assert.deepEqual(rows.map(row => row[1]), expected.map(p => p.id));
    const md = fs.readFileSync(path.join(dist, route, 'index.md'), 'utf8');
    assert.equal(rows.length, expected.length);
    for (const [, id, row] of rows) {
      const { pricing, free_access } = expected.find(p => p.id === id).claims;
      assert.ok(row.includes('href="' + pricing.evidence.url + '"') && row.includes('datetime="' + pricing.reviewed_at + '"'), id);
      if (pricing.verified_at && pricing.verified_at !== pricing.reviewed_at) {
        assert.ok(row.includes('datetime="' + pricing.verified_at + '"'), id);
      }
      const { entry_plan, billing_unit, usage_rate } = pricing.scope;
      const terms = [free_access.scope.included, entry_plan, billing_unit, usage_rate];
      if (category === 'durable-workflows' || category === 'agent-file-storage' || category === 'llm-gateways' || category === 'real-time-messaging' || category === 'agent-ops' || category === 'a2a_hosting_payments') {
        terms.push(free_access.scope.limits);
        if (pricing.scope.other_usage) terms.push(pricing.scope.other_usage);
      }
      for (const term of terms) {
        assert.ok(term && text(row).includes(term) && md.includes(term), id + ' ' + term);
      }
    }
  }
}
