import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readCatalog } from '../site/src/lib/catalog.mjs';

const dist = process.argv[2] ?? 'site/dist';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const catalog = readCatalog(JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url))));
const { categories } = JSON.parse(read('data/free-tier.json'));
const hub = read('free-tier/index.md');
const sitemap = read('sitemap.xml');
const discovery = read('llms-full.txt');
assert.deepEqual(categories.map(group => group.id).sort(), Object.keys(catalog.activeCategories).sort());

for (const group of categories) {
  const route = '/free-tier/' + group.id + '/';
  const markdown = read(route + 'index.md');
  assert.ok(sitemap.includes(route + '</loc>') && discovery.includes(route + 'index.md'));
  assert.ok(hub.includes(group.category));
  const listed = catalog.providers.filter(p => !p.coverage.archived && p.coverage.categories.includes(group.id));
  assert.deepEqual(group.offers.map(o => o.id).sort(), listed.map(p => p.id).sort());
  for (const offer of group.offers) {
    assert.ok(['yes', 'no', 'unknown'].includes(offer.card_required));
    assert.match(offer.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(offer.source, /^https:\/\//);
    for (const value of [offer.name, offer.included, offer.checked, offer.source]) {
      assert.ok(markdown.includes(value) && hub.includes(value), offer.id + ': ' + value);
    }
  }
}
const offers = catalog.providers.filter(p => !p.coverage.archived);
for (const route of ['/', '/free-tier/', '/benchmarks/', ...offers.map(p => '/p/' + p.id + '/')]) {
  const main = read(route + 'index.html').match(/<main\b[^>]*>(.*?)<\/main>/s)[1];
  assert.ok(main.includes('https://agentinfraindex.com/subscribe/'), route);
}
console.log(`Verified ${categories.length} free-tier sheets, ${offers.length} listings, Markdown/JSON agreement and tagged signup placements.`);
