import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSnapshots } from '../site/src/lib/benchmark-snapshots.mjs';
import { providerResultsPages, independence } from '../site/src/lib/provider-results.mjs';
import { batchTiming } from '../site/src/lib/batch-timing.mjs';
import { seconds } from '../site/src/lib/benchmarks.mjs';
import { categoryResultsBoards } from '../site/src/lib/category-results.mjs';

const root = path.resolve(process.argv[2] ?? 'site/dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pages = providerResultsPages(loadSnapshots());
const boards = categoryResultsBoards(loadSnapshots());
const sitemap = read('/sitemap.xml');
const llms = read('/llms-full.txt'), agents = read('/agents.md');
for (const page of pages) {
  const html = read(page.path + 'index.html'), md = read(page.path + 'index.md');
  for (const text of [page.citation, independence, page.snapshot.method.limits, page.snapshot.result.date, page.schedule.next_due]) {
    assert.ok(html.includes(text), `${page.path}: HTML missing ${text}`);
    assert.ok(md.includes(text), `${page.path}: Markdown missing ${text}`);
  }
  assert.ok(html.includes(`<link rel="canonical" href="${page.url}"`));
  assert.ok(html.includes(`property="og:image" content="${page.preview.url}"`));
  assert.match(html, /property="og:image:height" content="675"/);
  assert.match(html, /data-copy-citation/);
  assert.match(html, /data-copy-badge/);
  assert.ok(html.includes(`${page.path}?utm_source=badge`));
  assert.ok(read(`/p/${page.slug}/index.html`).includes(`href="${page.path}"`));
  const board = boards.find(board => board.kind === page.snapshot.result.kind);
  const updated = [page.updated, board?.updated].filter(Boolean).sort().at(-1);
  assert.ok(sitemap.includes(`<loc>${page.url}</loc><lastmod>${updated}</lastmod>`));
  for (const index of [llms, agents]) assert.ok(index.includes(page.url + 'index.md'));
  for (const week of page.weeks) {
    const url = `/benchmarks/weeks/${week}/`;
    assert.ok(html.includes(`href="${url}"`));
    assert.ok(read(url + 'index.html').includes(`href="${page.path}"`));
  }
  for (const row of batchTiming(page.snapshot).rows) {
    for (const value of [row.median, row.p90]) assert.ok(html.includes(seconds(value)));
  }
  assert.equal(read(page.csvUrl), page.summaryCsv);
  assert.deepEqual(JSON.parse(read(page.jsonUrl)), page.snapshot);
  const png = fs.readFileSync(path.join(root, page.chartUrl));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137,80,78,71,13,10,26,10]));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 675);
  // Every local link in the page must resolve in the built site. External
  // newsletter/vendor embeds are never requested by this verifier.
  for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"?#]*)(?:[?#][^"]*)?"/g)) {
    const file = path.join(root, href, href.endsWith('/') ? 'index.html' : '');
    assert.ok(fs.existsSync(file), `${page.path}: broken local link ${href}`);
  }
}
const providers = JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url)));
for (const provider of providers.filter(p => !pages.some(page => page.slug === p.id))) {
  const route = `/p/${provider.id}/results/`;
  assert.ok(!fs.existsSync(path.join(root, route)), `Unmeasured results page: ${route}`);
  assert.ok(!sitemap.includes(route));
  assert.ok(!llms.includes(route));
  assert.ok(!agents.includes(route));
}
console.log(`Verified ${pages.length} provider results pages, Markdown, evidence, percentiles, badges, discovery links and 1200x675 PNGs; unmeasured providers excluded.`);
