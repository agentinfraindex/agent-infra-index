import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readCatalog } from '../site/src/lib/catalog.mjs';
import { loadSnapshots } from '../site/src/lib/benchmark-snapshots.mjs';
import { loadBenchmarks } from '../site/src/lib/benchmarks.mjs';
import { benchmarkReuse, chartWidth, chartHeight, reusePermission } from '../site/src/lib/benchmark-reuse.mjs';

const root = path.resolve(process.argv[2] ?? 'site/dist');
const catalog = readCatalog(JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url))));
const snapshots = loadSnapshots();
const weeks = [...new Set(snapshots.map(s => s.week))];
const pages = weeks.map(week => [`/benchmarks/weeks/${week}/`, week]);
const latest = loadBenchmarks();
if (latest) pages.push(['/benchmarks/', latest.week]);
for (const [route, week] of pages) {
  const reuse = benchmarkReuse(week, snapshots, catalog.providers);
  const html = fs.readFileSync(path.join(root, route, 'index.html'), 'utf8');
  const md = fs.readFileSync(path.join(root, route, 'index.md'), 'utf8');
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, text]) => JSON.parse(text));
  const datasets = schemas.filter(schema => schema['@type'] === 'Dataset');
  assert.equal(datasets.length, 1, route);
  assert.deepEqual(datasets[0], reuse.dataset, route);
  assert.match(html, /id="reuse-permission"/);
  assert.match(html, /data-copy-citation/);
  for (const text of [reuse.citation, reusePermission, reuse.batchNote, ...reuse.limits]) assert.ok(md.includes(text), `${route}: Markdown missing ${text}`);
  for (const url of [reuse.jsonUrl, reuse.csvUrl, reuse.chartUrl]) {
    assert.ok(html.includes(`href="${url}"`), `${route}: HTML download missing`);
    assert.ok(md.includes(url), `${route}: Markdown download missing`);
  }
  const json = JSON.parse(fs.readFileSync(path.join(root, reuse.jsonUrl), 'utf8'));
  assert.deepEqual(json, reuse.data, route);
  assert.equal(fs.readFileSync(path.join(root, reuse.csvUrl), 'utf8'), reuse.summaryCsv, route);
  for (const { snapshot_url, ...batch } of json.batches) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, new URL(snapshot_url).pathname), 'utf8')), batch, route);
  }
  const png = fs.readFileSync(path.join(root, reuse.chartUrl));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(png.readUInt32BE(16), chartWidth);
  assert.equal(png.readUInt32BE(20), chartHeight);
}
console.log(`Verified citation, Dataset JSON-LD, Markdown, saved JSON/CSV and 1200x675 charts on ${pages.length} benchmark pages.`);
