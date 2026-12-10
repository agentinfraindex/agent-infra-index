import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const dist = new URL('../site/dist/', import.meta.url);
const read = file => JSON.parse(fs.readFileSync(new URL(file, dist), 'utf8'));
// Read only already-built, publicly downloadable data. No private imports and
// no runtime fetch, KV, D1, logging, session storage or response-cache writes.
const data = {
  directory: read('data/providers.json'),
  solutions: read('data/solutions.json'),
  freeTier: read('data/free-tier.json'),
  schedule: read('data/benchmarks/schedule.json'),
  boards: Object.fromEntries(['browsers', 'sandboxes'].map(id => [id, read(`data/benchmarks/boards/${id}.json`)])),
  jobs: read('data/recommendations.json').jobs.map(({id, title, url, updated, limits, options}) => ({
    id, title, url, updated, limits, providers: options.map(option => option.id),
  })),
  referenceGuides: [read('data/memory-guide.json'), read('data/sandbox-router.json'), read('data/browser-agent-blocks.json'), read('data/shared-agent-memory.json'), read('data/sandbox-secrets.json'), read('data/agent-email-inboxes.json'), read('data/mcp-servers.json')].map(({id, title, url, updated, limits, source_url, keywords = [], rows}) => ({
    id, title, url, updated, limits, source_url, keywords, providers: rows.map(row => row.id),
  })),
};
// These guides have no provider listing rows.
for (const slug of ['claude-agent-guardrails', 'workload-authorization-grants']) {
  const { id, title, url, updated, limits, source_url, keywords } = read(`data/${slug}.json`);
  data.referenceGuides.push({ id, title, url, updated, limits, source_url, keywords, providers: [] });
}
const serialized = JSON.stringify(data);
if (Buffer.byteLength(serialized) > 2 * 1024 * 1024) throw new Error('MCP public bundle exceeds 2 MiB');
fs.writeFileSync(new URL('site/src/data/mcp.generated.json', root), serialized + '\n');
console.log(`MCP: bundled ${data.directory.providers.length} public providers and two exact boards (${Buffer.byteLength(serialized)} bytes).`);
