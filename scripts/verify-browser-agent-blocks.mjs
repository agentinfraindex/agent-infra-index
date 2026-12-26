import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { browserBlockSpecs } from '../site/src/lib/browser-agent-blocks.mjs';
import { callTool } from '../site/src/lib/mcp.mjs';
import { findSolutions } from '../site/src/lib/solutions.mjs';
const root = path.resolve(process.argv[2] ?? 'site/dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = JSON.parse(read('data/browser-agent-blocks.json'));
const html = read('guides/browser-agent-blocks/index.html');
const markdown = read('guides/browser-agent-blocks/index.md');
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '';
const providers = JSON.parse(read('data/providers.json')).providers.filter(p => p.categories.includes('browser'));
assert.deepEqual(data.rows.map(row => row.id).sort(), providers.map(p => p.id).sort());
assert.doesNotMatch(main, /\b(best|fastest|winner|cheapest|most reliable|unbeatable)\b/i);
assert.ok(markdown.includes('We have not measured block rates'));
assert.equal((html.match(/aria-label="Newsletter signup"/g) ?? []).length, 1);
for (const row of data.rows) {
  assert.ok(html.includes(`id="${row.id}"`));
  assert.ok(markdown.includes(row.name));
  for (const [field, fact] of Object.entries(row.facts)) {
    if (browserBlockSpecs[row.id]?.[field]) {
      assert.equal(fact.state, 'partial', row.id + '.' + field + ' requires a fresh quote or removal of the unsupported guide entry');
    }
    for (const text of [fact.display, fact.plan]) assert.ok(markdown.includes(text), `${row.id}: ${text}`);
    for (const evidence of fact.evidence) {
      for (const text of [evidence.verified_at, evidence.review_after, evidence.source_url, evidence.review_label].filter(Boolean)) assert.ok(markdown.includes(text), `${row.id}: ${text}`);
    }
  }
}
for (const file of ['docs/index.html', 'c/browser/index.html', 'jobs/browser-bot-detection/index.html', 'jobs/managed-playwright/index.html', 'llms-full.txt', 'sitemap.xml', 'changes/index.html']) assert.ok(read(file).includes(data.url), file);
const bundle = JSON.parse(fs.readFileSync(new URL('../site/src/data/mcp.generated.json', import.meta.url)));
const query = 'my browser agent keeps getting blocked';
const guide = bundle.referenceGuides.find(guide => guide.id === data.id);
assert.deepEqual(guide.providers, data.rows.map(row => row.id));
assert.ok(callTool('search_providers', {query}, bundle).task_guides.some(guide => guide.url === data.url));
for (const result of [findSolutions(JSON.parse(read('data/solutions.json')), query), callTool('find_solutions', {query}, bundle)]) {
  assert.equal(result.guides[0].url, data.url);
  assert.equal(result.total_matches, 0);
  assert.equal(result.status, 'needs_clarification');
}
for (const match of html.matchAll(/href="([^"]+)"/g)) {
  const href = match[1].replaceAll('&amp;', '&');
  if (!href.startsWith('/') || href.startsWith('//')) continue;
  const pathname = decodeURIComponent(new URL(href, 'https://agentinfraindex.com').pathname);
  assert.ok(fs.existsSync(path.join(root, pathname, pathname.endsWith('/') ? 'index.html' : '')), href);
}
console.log(`Browser blocks: ${data.rows.length} providers, exact HTML/Markdown/JSON facts, source dates, plan limits, one signup, links and task/MCP search verified.`);
