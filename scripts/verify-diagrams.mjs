import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSnapshots, snapshotSlug } from '../site/src/lib/benchmark-snapshots.mjs';
import { batchTiming } from '../site/src/lib/batch-timing.mjs';
import { seconds } from '../site/src/lib/benchmarks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'site/dist');
const read = (relative) => fs.readFileSync(path.join(dist, relative), 'utf8');
const diagrams = (html) => [...html.matchAll(/<svg\b[^>]*data-editorial-diagram[^>]*>[\s\S]*?<\/svg>/g)].map((match) => match[0]);
const stripDiagrams = (html) => html.replace(/<svg\b[^>]*data-editorial-diagram[^>]*>[\s\S]*?<\/svg>/g, '');

const pages = [
  ['index.html', ['infrastructure-map', 'infrastructure-map']],
  ['benchmarks/index.html', ['benchmark-pipeline', 'benchmark-pipeline', 'sandbox-workload', 'sandbox-workload', 'browser-workload', 'browser-workload']],
  ['docs/index.html', ['evidence-tracks', 'evidence-tracks']],
];

for (const [relative, expected] of pages) {
  const html = read(relative);
  const found = diagrams(html);
  assert.equal(found.length, expected.length, `${relative}: unexpected diagram count`);
  assert.deepEqual(found.map((svg) => svg.match(/data-diagram="([^"]+)"/)?.[1]), expected, `${relative}: diagram identities changed`);
  for (const svg of found) {
    const opening = svg.match(/^<svg\b[^>]*>/)?.[0] ?? '';
    assert.match(opening, /role="img"/, `${relative}: diagram must have role=img`);
    const labelled = opening.match(/aria-labelledby="([^"]+)"/)?.[1].split(/\s+/) ?? [];
    assert.equal(labelled.length, 2, `${relative}: diagram must reference title and description`);
    assert.match(svg, new RegExp(`<title id="${labelled[0]}">`), `${relative}: missing referenced title`);
    assert.match(svg, new RegExp(`<desc id="${labelled[1]}">`), `${relative}: missing referenced description`);
    assert.doesNotMatch(svg, /<filter\b|box-shadow|mermaid|<script\b/i, `${relative}: diagrams stay static, shadow-free SVG`);
    assert.doesNotMatch(svg, /Browser Use/i, `${relative}: held-back Browser Use data must not appear in diagrams`);
  }
}

const providers = JSON.parse(fs.readFileSync(path.join(root, 'providers.json'), 'utf8'));
const taxonomy = JSON.parse(fs.readFileSync(path.join(root, 'data/coverage/categories.json'), 'utf8'));
const registry = JSON.parse(fs.readFileSync(path.join(root, 'data/coverage/registry.json'), 'utf8'));
const homeText = stripDiagrams(read('index.html'));
for (const category of taxonomy.categories.filter((item) => item.state === 'active')) {
  const count = registry.providers.filter((entry) => entry.state !== 'archived' && entry.categories.includes(category.id) && providers.some((provider) => provider.id === entry.provider_id)).length;
  assert.ok(homeText.includes(category.short.replaceAll('&', '&amp;')), `home: missing HTML category label ${category.short}`);
  assert.ok(homeText.includes(`${count} provider${count === 1 ? '' : 's'}`), `home: missing HTML count for ${category.id}`);
}

const benchmarkText = stripDiagrams(read('benchmarks/index.html'));
for (const phrase of ['no automatic benchmark schedule', 'up to 10 runs', 'Successful samples only', 'Raw JSON']) {
  assert.ok(benchmarkText.includes(phrase), `benchmarks: nearby HTML must retain “${phrase}”`);
}

const snapshots = loadSnapshots();
for (const week of new Set(snapshots.map(s => s.week))) {
  const html = read(`benchmarks/weeks/${week}/index.html`);
  const figures = [...html.matchAll(/<figure class="batch-timing"[^>]*>[\s\S]*?<\/figure>/g)].map(match => match[0]);
  const saved = snapshots.filter(s => s.week === week);
  assert.equal(figures.length, saved.length, `${week}: missing batch`);
  for (const snapshot of saved) {
    const figure = figures.find(f => f.includes(`href="/benchmarks/results/${snapshotSlug(snapshot)}/"`));
    assert.ok(figure, `${week}: missing dated batch`);
    const chart = batchTiming(snapshot);
    assert.ok(figure.includes(chart.count));
    if (!chart.svg) {
      assert.ok(figure.includes(chart.message));
      assert.doesNotMatch(figure, /<svg|<table/);
      continue;
    }
    assert.ok(figure.includes(chart.svg), `${week}: plotted marks differ from saved timings`);
    assert.match(figure, /<\/svg>\s*<\/div>\s*<table\b/, 'chart must have an adjacent table');
    const table = figure.match(/<table\b[\s\S]*?<\/table>/)[0];
    const cells = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(m => m[1].replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replace(/\s+/g, ''));
    for (const row of chart.rows) {
      assert.ok(cells.includes([row.label, seconds(row.median), seconds(row.p90)].join('').replace(/\s+/g, '')), `${week}: ${row.key} table values`);
    }
    assert.ok(figure.includes(`href="${chart.url}"`));
    const png = fs.readFileSync(path.join(dist, chart.url));
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
}

const docsText = stripDiagrams(read('docs/index.html'));
for (const phrase of ['Provider CSV', 'Latest benchmark JSON', 'A source fetch is not verification', 'Successful samples do not establish uptime']) {
  assert.ok(docsText.includes(phrase), `docs: nearby HTML must retain “${phrase}”`);
}

console.log(`Verified ${pages.reduce((total, [, expected]) => total + expected.length, 0)} responsive inline SVG diagrams, accessibility text, HTML equivalents and timing figures for ${snapshots.length} saved batches.`);
