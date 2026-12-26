import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readCatalog } from '../site/src/lib/catalog.mjs';
import { callTool } from '../site/src/lib/mcp.mjs';

const root = path.resolve(process.argv[2] ?? 'site/dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = JSON.parse(read('data/sandbox-router.json'));
const html = read('guides/sandbox-router/index.html');
const markdown = read('guides/sandbox-router/index.md');
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '';
const providers = JSON.parse(fs.readFileSync(new URL('../providers.json', import.meta.url), 'utf8'));
const listedSandboxes = readCatalog(providers).providers
  .filter(provider => !provider.coverage.archived && provider.coverage.categories.includes('sandboxes'));

assert.equal(data.rows.length, listedSandboxes.length);
assert.deepEqual(data.rows.map(row => row.id).sort(), listedSandboxes.map(provider => provider.id).sort());
assert.doesNotMatch(main, /\b(best|fastest|winner|cheapest|most reliable|leading|unbeatable)\b/i);
assert.doesNotMatch(JSON.stringify(data), /(?:NaN|undefined)/);
for (const row of data.rows) {
  assert.ok(html.includes(`id="${row.id}"`), row.id);
  assert.ok(html.includes(`href="${row.url}"`), row.url);
  assert.ok(markdown.includes(row.name), row.name);
  const { claims } = listedSandboxes.find(provider => provider.id === row.id);
  for (const [key, fact] of Object.entries(row.facts)) {
    assert.ok(markdown.includes(fact.display), `${row.id}: ${fact.display}`);
    const evidence = fact.evidence ?? fact.review;
    const source = fact.source_url ?? evidence?.source_url;
    if (evidence) {
      const field = evidence.field ?? { price: 'pricing', free_tier: 'free_access' }[key];
      const claim = claims[field];
      assert.equal(evidence.verified_at, claim.verified_at ?? null, row.id);
      assert.equal(evidence.reviewed_at, claim.reviewed_at ?? null, row.id);
      assert.equal(evidence.checked_at, claim.verified_at ?? claim.reviewed_at ?? null, row.id);
    }
    const date = fact.measured_at?.slice(0, 10) ?? evidence?.checked_at;
    if (source) assert.ok(markdown.includes(source), `${row.id}: ${source}`);
    if (date) {
      const datedLabel = `${fact.measured_at ? 'measured' : 'checked'} ${date}`;
      assert.ok(markdown.includes(datedLabel), `${row.id}: ${datedLabel}`);
    }
  }
}
for (const file of ['docs/index.html', 'c/sandboxes/index.html', 'jobs/short-python-sandbox/index.html', 'llms-full.txt', 'sitemap.xml', 'changes/index.html']) {
  assert.ok(read(file).includes(data.url), `${file}: router link`);
}
const bundle = JSON.parse(fs.readFileSync(new URL('../site/src/data/mcp.generated.json', import.meta.url), 'utf8'));
const guide = bundle.referenceGuides.find(item => item.id === data.id);
assert.ok(guide);
assert.deepEqual(guide.providers, data.rows.map(row => row.id));
const result = callTool('search_providers', { query: 'route between sandbox providers' }, bundle);
assert.equal(result.total, 0);
assert.ok(result.task_guides.some(item => item.url === data.url));

for (const match of html.matchAll(/href="([^"]+)"/g)) {
  const href = match[1].replaceAll('&amp;', '&');
  if (!href.startsWith('/') || href.startsWith('//')) continue;
  const url = new URL(href, 'https://agentinfraindex.com');
  const pathname = decodeURIComponent(url.pathname);
  const target = pathname.endsWith('/') ? path.join(root, pathname, 'index.html') : path.join(root, pathname);
  assert.ok(fs.existsSync(target), `Unresolved internal link: ${href}`);
}
console.log(`Sandbox router: ${data.rows.length} listed providers, ${data.coverage.startup.partial} saved create-stage measurements, dated claim/source links, JSON, Markdown and MCP search verified.`);
