import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSnapshots, latestProviderSnapshot } from '../site/src/lib/benchmark-snapshots.mjs';
import { seconds } from '../site/src/lib/benchmarks.mjs';
import { categoryResultsBoards, boardLimits, boardPermission, boardEmbedSnippets, boardImageOrigin } from '../site/src/lib/category-results.mjs';

const root = path.resolve(process.argv[2] ?? 'site/dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const snapshots = loadSnapshots(), boards = categoryResultsBoards(snapshots);
const literal = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const board of boards) {
  const html = read(board.path + 'index.html'), md = read(board.path + 'index.md');
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, json]) => JSON.parse(json));
  assert.deepEqual(schemas.filter(s => s['@type'] === 'Dataset'), [board.dataset]);
  assert.doesNotMatch(html, /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
  for (const text of [board.citation, board.dateNote, boardLimits, boardPermission]) {
    assert.ok(html.includes(text), `HTML missing ${text}`);
    assert.ok(md.includes(text), `Markdown missing ${text}`);
  }
  assert.ok(html.includes(`<link rel="canonical" href="${board.url}"`));
  assert.ok(html.includes(`property="og:image" content="${board.preview.url}"`));
  assert.ok(read('/sitemap.xml').includes(`<loc>${board.url}</loc><lastmod>${board.updated}</lastmod>`));
  for (const file of ['/llms-full.txt', '/agents.md']) assert.ok(read(file).includes(board.url + 'index.md'));
  for (const route of ['/benchmarks/', '/compare/', `/c/${board.category}/`, ...board.rows.map(row => new URL(row.results_url).pathname)]) {
    for (const format of ['html', 'md']) assert.ok(read(route + 'index.' + format).includes(board.path), `${route}: missing board link`);
  }
  assert.deepEqual(JSON.parse(read(board.jsonUrl)), board.data);
  assert.equal(read(board.csvUrl), board.summaryCsv);
  const order = [...html.matchAll(/data-board-provider="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(order, board.rows.map(row => row.provider));
  for (const row of board.rows) {
    const source = latestProviderSnapshot(row.provider, snapshots.filter(s => s.result.kind === board.kind));
    assert.deepEqual(JSON.parse(read(new URL(row.snapshot_url).pathname)), source);
    const tr = html.match(new RegExp(`<tr data-board-provider="${row.provider}"[^>]*>([\\s\\S]*?)</tr>`))?.[1];
    assert.ok(tr, `Missing ${row.provider} row`);
    for (const key of ['total_ms_p50', 'total_ms_p90', 'create_ms_p50']) {
      assert.equal(row[key], source.result.summary[key] ?? null);
      assert.ok(tr.includes(seconds(row[key])));
      assert.ok(md.includes(seconds(row[key])));
      if (Number.isFinite(row[key])) {
        assert.doesNotMatch(tr, new RegExp(literal(row[key])));
        assert.doesNotMatch(md, new RegExp(literal(row[key])));
        if (key !== 'create_ms_p50') {
          assert.ok(board.svg.includes(seconds(row[key])));
          assert.doesNotMatch(board.svg, new RegExp(literal(row[key])));
        }
      }
    }
    assert.ok(board.citation.includes(`total p50 ${seconds(row.total_ms_p50)}, p90 ${seconds(row.total_ms_p90)}`));
    for (const key of ['total_ms_p50', 'total_ms_p90']) if (Number.isFinite(row[key])) assert.doesNotMatch(board.citation, new RegExp(literal(row[key])));
    for (const value of [row.measured_at, row.next_retest_due, row.snapshot_url, row.batch_url, row.limits]) {
      assert.ok(html.includes(value)); assert.ok(md.includes(value));
    }
    if (row.error_counts.reference) {
      assert.ok(tr.includes(`${row.error_counts.reference} reference-page`));
      assert.ok(md.includes(`${row.error_counts.reference} reference-page`));
    }
  }
  for (const url of [board.jsonUrl, board.csvUrl, board.chartUrl]) {
    assert.ok(html.includes(`href="${url}"`)); assert.ok(md.includes(url));
  }
  const png = fs.readFileSync(path.join(root, board.chartUrl));
  assert.deepEqual(fs.readFileSync(path.join(root, board.embedChartUrl)), png, 'Stable embed chart must match the current saved chart');
  assert.ok(read('/_headers').includes(`${board.embedChartUrl}\n  Cache-Control: public, no-cache`));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137,80,78,71,13,10,26,10]));
  assert.equal(png.readUInt32BE(16), 1200); assert.equal(png.readUInt32BE(20), 675);
  for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"?#]*)(?:[?#][^"]*)?"/g)) {
    assert.ok(fs.existsSync(path.join(root, href, href.endsWith('/') ? 'index.html' : '')), `Broken link ${href}`);
  }
  const snippets = boardEmbedSnippets(board);
  const decode = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
  for (const route of [board.path, ...board.rows.map(row => new URL(row.results_url).pathname)]) {
    const page = read(route + 'index.html'), markdown = read(route + 'index.md');
    assert.equal((page.match(/data-embed-board=/g) ?? []).length, 1, route);
    for (const format of ['html', 'markdown']) {
      const block = page.match(new RegExp(`<pre id="embed-board-${board.slug}-${format}"[^>]*><code[^>]*>([\\s\\S]*?)</code></pre>`))?.[1];
      assert.ok(block, `${route}: missing ${format} snippet`);
      assert.equal(decode(block), snippets[format]);
      assert.ok(markdown.includes(snippets[format]), `${route}: missing ${format} Markdown export`);
    }
  }
  // Validate every copied destination and anchor, including absolute URLs.
  for (const [, href] of snippets.html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const url = new URL(href);
    assert.equal(url.origin, url.pathname === board.embedChartUrl ? boardImageOrigin : 'https://agentinfraindex.com');
    const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    assert.ok(fs.existsSync(file), `Broken snippet URL: ${href}`);
    if (url.hash) assert.ok(fs.readFileSync(file, 'utf8').includes(`id="${url.hash.slice(1)}"`), `Missing snippet anchor: ${href}`);
  }
}
const home = read('/index.html');
const field = home.match(/<section class="latest-field"[\s\S]*?<\/section>/)?.[0];
assert.ok(field);
assert.equal((home.match(/data-public-subscribe-link/g) ?? []).length, 1, 'Home must retain a single signup');
assert.ok(home.includes('id="home-task"'));
assert.ok(home.indexOf('id="home-task"') < home.indexOf('id="newsletter"'));
assert.ok(home.indexOf('id="newsletter"') < home.indexOf('id="shortcuts-heading"'));
assert.ok(home.indexOf('id="shortcuts-heading"') < home.indexOf('class="latest-field"'));
assert.match(home, /Agent Infra Free-Tier Cheat Sheet/);
assert.match(home, /Get the Tuesday brief/);
assert.doesNotMatch(field, /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
for (const board of boards) {
  assert.ok(field.includes(`src="${board.chartUrl}"`));
  assert.ok(field.includes(`href="${board.path}"`));
  assert.ok(field.includes(board.dateNote)); assert.ok(field.includes(boardLimits));
}
console.log(`Verified ${boards.length} category boards, exact saved rows, Dataset/Markdown/downloads, home signup, all share-kit embeds/links and stable 1200x675 charts.`);
