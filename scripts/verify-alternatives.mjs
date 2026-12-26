import { pageTitle } from '../site/src/lib/seo.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readCatalog } from '../site/src/lib/catalog.mjs';
import { loadSnapshots } from '../site/src/lib/benchmark-snapshots.mjs';
import { alternativesPages } from '../site/src/lib/alternatives.mjs';
import { socialPreview } from '../site/src/lib/social-cards.mjs';
import { seconds } from '../site/src/lib/benchmarks.mjs';
import { SITE } from '../site/src/lib/seo.mjs';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const text = html => html.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim();
const dist = process.argv[2] ?? 'site/dist';
const catalog = readCatalog(JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url))));
const pages = alternativesPages(catalog.providers, loadSnapshots(), catalog.categories).filter(page => page.alternatives.length);
const read = route => fs.readFileSync(path.join(dist, route, 'index.html'), 'utf8');
const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
const llms = fs.readFileSync(path.join(dist, 'llms-full.txt'), 'utf8');
const generated = fs.readdirSync(path.join(dist, 'p')).filter(id => fs.existsSync(path.join(dist, 'p', id, 'alternatives/index.html')));
assert.deepEqual(generated.sort(), pages.map(p => p.provider.id).sort(), 'one page per listed provider');
const titles = new Set(), descriptions = new Set();
for (const page of pages) {
  const html = read(page.url);
  const main = html.match(/<main\b[^>]*>(.*?)<\/main>/s)[1];
  const markdown = fs.readFileSync(path.join(dist, page.url, 'index.md'), 'utf8');
  assert.ok(html.includes(`<title>${escape(pageTitle(`${page.provider.name} alternatives | Agent Infra Index`))}</title>`), page.url);
  assert.equal(text(html.match(/name="description" content="([^"]*)"/)[1]), page.description, page.url);
  assert.ok(!titles.has(page.title) && !descriptions.has(page.description), 'unique metadata');
  titles.add(page.title); descriptions.add(page.description);
  assert.ok(html.includes(`rel="canonical" href="${SITE}${page.url}"`), page.url);
  assert.ok(html.includes(`property="og:image" content="${socialPreview(page.url).url}"`), page.url);
  assert.equal(sitemap.split(`<loc>${SITE}${page.url}</loc>`).length, 2, 'one sitemap entry');
  assert.ok(llms.includes(`${SITE}${page.url}index.md`), page.url);
  assert.ok(read(`/p/${page.provider.id}/`).match(new RegExp(`href="${page.url}"[^>]*>See alternatives</a>`)), page.url);
  assert.ok(main.includes(escape(page.provider.claims.description.value)), page.url);
  assert.ok(main.includes(page.limits), page.url);
  if (page.coverage) assert.ok(read(`/benchmarks/weeks/${page.coverage.week}/`).includes(page.limits), 'same week-page limits');
  // Credit top-ups describe billing, not a provider ranking.
  assert.doesNotMatch(text(main), /\b(best|fastest|top(?![- ]?ups?\b)|winner|ranked)\b/i, page.url);
  const rows = [...main.matchAll(/<article\b[^>]*data-alternative="([^"]+)"[^>]*>(.*?)<\/article>/gs)];
  assert.deepEqual(rows.map(r => r[1]), page.alternatives.map(a => a.provider.id), 'exact same-category alphabetical membership');
  for (const a of page.alternatives) {
    const row = rows.find(r => r[1] === a.provider.id)[2];
    assert.ok(row.includes(escape(a.provider.claims.description.value)), a.provider.id);
    assert.equal(text(row.match(/<p\b[^>]*data-result[^>]*>(.*?)<\/p>/s)[1]), a.result);
    if (a.status) assert.ok(text(row).includes(a.status), a.provider.id);
    const pairLinks = [...row.matchAll(/href="(\/compare\/[^"/]+\/)"/g)].map(m => m[1]);
    assert.deepEqual(pairLinks, a.comparison ? [a.comparison.url] : [], 'only existing pair links');
    for (const field of ['pricing', 'free_access']) {
      const claim = a.provider.claims[field];
      assert.ok(text(row).includes(claim.evidence.note), a.provider.id);
      assert.ok(row.includes(`href="${claim.evidence.url}"`), a.provider.id);
      if (claim.verified_at) assert.ok(row.includes(`datetime="${claim.verified_at}"`), a.provider.id);
      for (const value of Object.values(claim.scope)) assert.ok(text(row).includes(String(value)), a.provider.id);
    }
    if (a.batch) {
      for (const url of [a.batch.resultUrl, a.batch.weekUrl]) {
        assert.ok(row.includes(`href="${url}"`), a.provider.id);
        assert.ok(fs.existsSync(path.join(dist, url, 'index.html')), url);
      }
      const weekHtml = read(a.batch.weekUrl);
      assert.ok(weekHtml.includes(seconds(a.batch.data.median)), 'p50 matches saved week');
      const providerHtml = read(`/p/${a.provider.id}/`);
      assert.ok(providerHtml.includes(seconds(a.batch.data.median)) && providerHtml.includes(seconds(a.batch.data.p90)), 'provider history numbers');
      assert.ok(markdown.includes(a.batch.data.week) && markdown.includes(a.result), 'Markdown evidence');
    }
  }
  assert.ok(html.includes('Dated agent-infra benchmark results, free') && html.includes('data-public-subscribe-link'), 'footer signup');
  assert.ok(main.includes('href="/subscribe/"'), 'subscribe discovery');
}
console.log(`Verified ${pages.length} alternatives pages: exact membership/order, saved numbers/status/claims, metadata, social previews, discovery and signup`);
