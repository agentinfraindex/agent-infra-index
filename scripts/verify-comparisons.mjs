import { pageTitle } from '../site/src/lib/seo.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCatalog } from '../site/src/lib/catalog.mjs';
import { loadSnapshots } from '../site/src/lib/benchmark-snapshots.mjs';
import { comparisonPairs } from '../site/src/lib/comparisons.mjs';
import { seconds } from '../site/src/lib/benchmarks.mjs';
import { SITE } from '../site/src/lib/seo.mjs';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const text = html => html.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&').trim();

export function verifyComparisons(dist) {
  const providers = readCatalog(JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url)))).providers;
  const pairs = comparisonPairs(providers, loadSnapshots());
  const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
  const llms = fs.readFileSync(path.join(dist, 'llms-full.txt'), 'utf8');
  const hub = fs.readFileSync(path.join(dist, 'compare/index.html'), 'utf8');
  const hubMarkdown = fs.readFileSync(path.join(dist, 'compare/index.md'), 'utf8');
  const hubRows = [...hub.matchAll(/<li\b[^>]*data-comparison="([^"]+)"[^>]*>(.*?)<\/li>/gs)];
  assert.deepEqual(hubRows.map(row => row[1]).sort(), pairs.map(pair => pair.slug).sort(), 'hub lists exactly the generated pairs once');
  const hubLinks = [...hub.matchAll(/href="(\/compare\/[^"/]+\/)"/g)].map(match => match[1]);
  assert.deepEqual(hubLinks.sort(), pairs.map(pair => pair.url).sort(), 'hub pair links have no extras or duplicates');
  assert.ok(hub.includes(`rel="canonical" href="${SITE}/compare/"`), 'hub canonical');
  assert.ok(hub.includes('data-public-subscribe-link'), 'hub signup');
  assert.ok(sitemap.includes(`<loc>${SITE}/compare/</loc>`), 'hub sitemap');
  assert.ok(llms.includes(`${SITE}/compare/index.md`), 'hub llms');
  assert.match(text(hub), /weeks can differ/);
  assert.match(text(hub), /reference-page errors are not provider reliability failures/);
  const hubTitle = hub.match(/<title>(.*?)<\/title>/s)?.[1];
  const hubDescription = hub.match(/name="description" content="([^"]+)"/)?.[1];
  assert.ok(hubTitle && hubDescription, 'hub metadata');
  for (const category of new Set(pairs.map(pair => pair.category))) {
    const section = hub.match(new RegExp(`<section\\b[^>]*aria-labelledby="compare-${category}"[^>]*>(.*?)</section>`, 's'))?.[1];
    assert.ok(section, `hub category group: ${category}`);
    const slugs = [...section.matchAll(/data-comparison="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(slugs, pairs.filter(pair => pair.category === category).map(pair => pair.slug), `hub category pairs: ${category}`);
  }
  for (const pair of pairs) {
    const row = hubRows.find(row => row[1] === pair.slug)[2];
    assert.ok(row.includes(`href="${pair.url}"`) && text(row).includes(pair.name), `${pair.slug}: hub link`);
    for (const b of pair.batches) {
      const label = `${b.provider.name} · ${b.data.week}`;
      assert.ok(text(row).includes(label) && hubMarkdown.includes(label), `${pair.slug}: hub measured week`);
    }
    assert.ok(hubMarkdown.includes(`${SITE}${pair.url}`), `${pair.slug}: hub Markdown link`);
    assert.notEqual(escape(pageTitle(pair.title)), hubTitle, 'unique hub title');
    assert.notEqual(escape(pair.description), hubDescription, 'unique hub description');
  }
  for (const route of ['', 'benchmarks', ...new Set(pairs.map(pair => `c/${pair.category}`))]) {
    const page = fs.readFileSync(path.join(dist, route, 'index.html'), 'utf8');
    assert.ok(page.includes('href="/compare/"'), `hub backlink: /${route}`);
  }
  const titles = new Set(), descriptions = new Set();
  for (const pair of pairs) {
    const html = fs.readFileSync(path.join(dist, pair.url, 'index.html'), 'utf8');
    const markdown = fs.readFileSync(path.join(dist, pair.url, 'index.md'), 'utf8');
    assert.ok(html.includes(`<title>${escape(pageTitle(pair.title))}</title>`), `${pair.slug}: title`);
    assert.ok(html.includes(`name="description" content="${escape(pair.description)}"`), `${pair.slug}: description`);
    assert.ok(html.includes(`rel="canonical" href="${SITE}${pair.url}"`), `${pair.slug}: canonical`);
    assert.ok(!titles.has(pair.title) && !descriptions.has(pair.description), 'unique metadata');
    titles.add(pair.title); descriptions.add(pair.description);
    assert.ok(sitemap.includes(`<loc>${SITE}${pair.url}</loc>`), `${pair.slug}: sitemap`);
    assert.ok(llms.includes(`${SITE}${pair.url}index.md`), `${pair.slug}: llms`);
    assert.ok(html.includes('data-public-subscribe-link'), `${pair.slug}: signup`);
    const rows = new Map([...html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map(match => {
      const cells = [...match[1].matchAll(/<t[hd]\b[^>]*>(.*?)<\/t[hd]>/gs)].map(cell => text(cell[1]));
      return [cells[0], cells.slice(1)];
    }));
    const expected = {
      'Measured week': b => b.data.week,
      'Measured date (UTC)': b => b.data.date.slice(0, 10),
      'Method version': b => `v${b.data.version}`,
      'Successful runs / recorded samples': b => `${b.data.successful}/${b.data.recorded}`,
      'Reference-page errors': b => String(b.data.referenceErrors),
      'Successful samples with total timing': b => String(b.timingSamples),
      'p50 total · successful runs': b => seconds(b.data.median),
      'p95 total · successful runs': b => seconds(b.p95),
      'p90 total · share-card metric': b => seconds(b.data.p90),
    };
    for (const [label, value] of Object.entries(expected)) assert.deepEqual(rows.get(label), pair.batches.map(value), `${pair.slug}: ${label}`);
    for (const b of pair.batches) {
      for (const url of [b.resultUrl, b.weekUrl, `/p/${b.provider.id}/`, '/benchmarks/#methodology']) {
        assert.ok(html.includes(`href="${url}"`), `${pair.slug}: ${url}`);
        assert.ok(fs.existsSync(path.join(dist, url.split('#')[0], 'index.html')), `${pair.slug}: link target ${url}`);
      }
      for (const field of ['pricing', 'free_access']) {
        const claim = b.provider.claims[field];
        assert.ok(html.includes(`href="${claim.evidence.url}"`), `${pair.slug}: source`);
        assert.ok(html.includes(escape(claim.evidence.note)), `${pair.slug}: evidence`);
        if (claim.verified_at) assert.ok(html.includes(`datetime="${claim.verified_at}"`), `${pair.slug}: claim date`);
        for (const value of Object.values(claim.scope)) assert.ok(html.includes(escape(value)), `${pair.slug}: caveat`);
      }
      assert.ok(markdown.includes(b.data.week) && markdown.includes(`${b.data.successful}/${b.data.recorded}`), `${pair.slug}: Markdown evidence`);
      const providerHtml = fs.readFileSync(path.join(dist, 'p', b.provider.id, 'index.html'), 'utf8');
      assert.ok(providerHtml.includes(`href="${pair.url}"`), `${pair.slug}: provider backlink`);
    }
    const categoryHtml = fs.readFileSync(path.join(dist, 'c', pair.category, 'index.html'), 'utf8');
    assert.ok(categoryHtml.includes(`href="${pair.url}"`), `${pair.slug}: category backlink`);
  }
  return pairs.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({ comparison_pages_verified: verifyComparisons(process.argv[2] ?? 'site/dist') }));
}
