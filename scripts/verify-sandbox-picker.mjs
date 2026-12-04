import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve(process.argv[2] ?? 'site/dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('sandboxes/picker/index.html');
const data = JSON.parse(read('data/sandbox-picker.json'));
const banned = /\b(best|fastest|cheapest|lowest price|top|leading|#1|winner|most reliable|unbeatable)\b/i;
const mainCopy = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
  .replace(/<script\b[\s\S]*?<\/script>/g, ' ').replace(/<style\b[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ') ?? '';
assert.doesNotMatch(mainCopy, banned);
assert.doesNotMatch(html, /(?:NaN|undefined)/);
assert.doesNotMatch(JSON.stringify(data), /(?:NaN|undefined)/);
const expectedCoverage = [
  data.coverage.listed,
  data.coverage.measured,
  data.coverage.free_access,
  data.coverage.pricing,
  data.coverage.concurrency,
  data.coverage.gpu,
  data.coverage.persistence,
  data.coverage.interfaces,
  data.coverage.self_host,
  data.coverage.past_review,
  data.coverage.unconfirmed,
  data.coverage.rates,
].join('|');
assert.ok(html.includes(`data-coverage="${expectedCoverage}"`));
assert.equal(data.rows.length, data.coverage.listed);
for (const row of data.rows) {
  assert.ok(html.includes(`data-provider="${row.id}"`), row.id);
  assert.ok(html.includes(`>${row.name}</a>`), row.name);
  for (const claim of Object.values(row.claims)) {
    assert.ok(html.includes(claim.verified_at ?? 'not recorded'), `${row.id} verified date`);
    assert.ok(html.includes(claim.review_after ?? 'not recorded'), `${row.id} review date`);
  }
}
const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
assert.ok(image, 'og:image');
assert.ok(fs.existsSync(path.join(root, new URL(image).pathname)), image);
for (const match of html.matchAll(/href="([^"]+)"/g)) {
  const href = match[1].replaceAll('&amp;', '&');
  if (!href.startsWith('/') || href.startsWith('//')) continue;
  const url = new URL(href, 'https://agentinfraindex.com');
  const pathname = decodeURIComponent(url.pathname);
  const target = pathname.endsWith('/') ? path.join(root, pathname, 'index.html') : path.join(root, pathname);
  assert.ok(fs.existsSync(target), `Unresolved internal link: ${href}`);
}
console.log(`Sandbox picker: ${data.coverage.listed} providers, ${data.coverage.measured} measurements, ${data.coverage.rates} rate rows, dated claims, links, JSON and social image verified.`);
