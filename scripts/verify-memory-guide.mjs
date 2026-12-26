import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { callTool } from '../site/src/lib/mcp.mjs';
const dist = process.argv[2] ?? 'site/dist';
const read = file => fs.readFileSync(path.join(dist,file),'utf8');
const data = JSON.parse(read('data/memory-guide.json'));
const html = read('jobs/give-your-agent-memory/index.html');
const md = read('jobs/give-your-agent-memory/index.md');
assert.equal((html.match(/data-public-subscribe-link/g) ?? []).length,1);
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
assert.doesNotMatch(main,/\b(best|fastest|winner|ranked)\b/i);
for (const row of data.rows) {
  assert.ok(html.includes(`id="${row.id}"`));
  assert.ok(html.includes(`href="${row.url}"`));
  assert.ok(md.includes(row.requirements));
  for (const claim of Object.values(row.claims)) {
    assert.ok(md.includes(claim.label));
    assert.ok(md.includes(claim.source_url));
    assert.ok(md.includes(claim.verified_at));
    assert.ok(md.includes(claim.review_after));
  }
  for (const fact of Object.values(row.claims.free_access.scope)) assert.ok(md.includes(fact));
}
assert.match(main,/href="\/free-tier\/"/);
for (const file of ['jobs/index.html','c/memory/index.html','docs/index.html','llms-full.txt','sitemap.xml']) assert.ok(read(file).includes(data.url),file);
const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
assert.ok(scripts.some(s => s['@graph']?.some(a => a['@type']==='Article' && a.dateModified===data.updated)));
const bundle = JSON.parse(fs.readFileSync(new URL('../site/src/data/mcp.generated.json',import.meta.url),'utf8'));
const [guide] = bundle.referenceGuides;
assert.deepEqual(guide.providers,data.rows.map(r => r.id));
assert.equal(guide.source_url,data.source_url);
for (const row of data.rows) assert.ok(callTool('search_providers',{query:row.id},bundle).task_guides.some(g => g.url===data.url));
console.log(`Memory guide: ${data.rows.length} saved provider rows, HTML/Markdown dates and limits, one signup, JSON-LD, discovery and MCP links verified.`);
