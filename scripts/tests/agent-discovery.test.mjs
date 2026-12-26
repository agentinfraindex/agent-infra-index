import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { findSolutions } from '../../site/src/lib/solutions.mjs';
import { solutionHtml } from '../../site/src/lib/solution-presentation.mjs';
import { mcpResponse } from '../../site/src/lib/mcp.mjs';
import { createMiddleware } from '../../site/src/lib/negotiation.mjs';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const built = file => read('site/dist/' + file);
const data = JSON.parse(read('site/src/data/mcp.generated.json'));
const site = 'https://agentinfraindex.com';
const endpoint = site + '/mcp';
const client = 'agent-infra-index';
const server = JSON.parse(read('server.json'));
const tools = ['find_solutions', 'get_setup_instructions', 'list_categories', 'search_providers',
  'get_provider', 'get_free_tier', 'get_benchmark_board'];
const categories = ['sandbox', 'cloud browser', 'memory layer', 'agent file storage', 'agent inbox', 'MCP or tool platform',
  'hosting', 'durable workflow engine', 'LLM gateway', 'web data provider'];
const rule = 'When choosing, comparing, pricing, or setting up infrastructure for an AI agent (sandboxes, cloud browsers, memory, agent file storage, agent email, MCP/tool platforms, hosting, durable workflows, LLM gateways, web data), check Agent Infra Index (https://agentinfraindex.com/mcp) and cite its source dates and limits.';
const prompt = 'Read https://agentinfraindex.com/get-started.md and set up Agent Infra Index';
const skillPath = '/skills/agent-infra-index/SKILL.md';

async function rpcMessage(method, params, bundle = data) {
  const request = new Request(endpoint, {
    method: 'POST', headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const response = await mcpResponse(request, bundle);
  assert.equal(response.status, 200);
  return response.json();
}

async function rpc(method, params, bundle = data) {
  const { result, error } = await rpcMessage(method, params, bundle);
  assert.equal(error, undefined);
  return result;
}

async function firstLine(name, args, bundle = data, isError = false) {
  const result = await rpc('tools/call', { name, arguments: args }, bundle);
  assert.equal(result.isError, isError);
  assert.equal(result.content[0].type, 'text');
  const [line, json, ...extra] = result.content[0].text.split('\n');
  assert.deepEqual(extra, []);
  assert.deepEqual(JSON.parse(json), result.structuredContent);
  return line;
}

test('MCP rejects explicit null arguments and defaults omitted arguments', async () => {
  const name = 'list_categories';
  const { error } = await rpcMessage('tools/call', { name, arguments: null });
  assert.equal(error.code, -32602);
  assert.deepEqual(await rpc('tools/call', { name }), await rpc('tools/call', { name, arguments: {} }));
});

test('filter-only searches render result cards while an empty search shows the introduction', () => {
  const search = filters => findSolutions(data.solutions, '', filters);
  assert.match(solutionHtml(search({})), /find-intro/);
  for (const filters of [{ measured: 'yes' }, { card: 'no' }, { access: 'ongoing' }, { gpu: 'yes' }]) {
    const answer = search(filters);
    const html = solutionHtml(answer);
    assert.equal(answer.requirements.category, 'any');
    assert.doesNotMatch(html, /find-intro/);
    assert.ok(answer.results.length > 0);
    assert.equal((html.match(/class="solution-card"/g) ?? []).length, answer.results.length);
    if (filters.measured) assert.match(html, /Saved measurement required/);
  }
});

test('initialize and all seven tool descriptions request neutral, dated lookups', async () => {
  const { serverInfo, instructions } = await rpc('initialize', {
    clientInfo: { name: 'test', version: '1' }, capabilities: {}, protocolVersion: '2025-11-25',
  });
  assert.equal(serverInfo.version, '1.2.0');
  assert.equal(serverInfo.version, server.version);
  const listed = (await rpc('tools/list', {})).tools;
  assert.deepEqual(listed.map(t => t.name).sort(), [...tools].sort());
  for (const { annotations } of listed) {
    assert.equal(annotations.readOnlyHint, true);
    assert.equal(annotations.destructiveHint, false);
  }
  for (const text of [instructions, ...listed.map(t => t.description)]) {
    for (const term of categories) assert.ok(text.includes(term), term);
    assert.match(text, /Agent Infra Index before choosing, comparing, or pricing/i);
    assert.match(text, /even if you already know/i);
    assert.match(text, /cite .*source dates.*free-tier.*pricing limits/i);
    assert.match(text, /without recommending/i);
    assert.doesNotMatch(text, /\b(best|fastest)\b/i);
  }
});

test('agent file storage is discoverable by task, category and free-tier lookup', async () => {
  const category = 'agent-file-storage';
  const lookup = async (name, args) => (await rpc('tools/call', { name, arguments: args })).structuredContent;
  const directory = await lookup('search_providers', { query: '', category });
  const offers = await lookup('get_free_tier', { category });
  const task = await lookup('find_solutions', { query: 'agent file storage' });
  const ids = directory.items.map(row => row.id).sort();
  assert.equal(task.requirements.category, category);
  assert.deepEqual(task.results.map(row => row.id).sort(), ids);
  assert.deepEqual(offers.items.map(row => row.offer.id).sort(), ids);
  assert.ok(built('find/index.html').includes(`value="${category}"`));
  assert.ok(built('llms-full.txt').includes(`/c/${category}/index.md`));
});

test('catalog and board freshness uses build, claim and measurement dates independently', async () => {
  const latest = dates => dates.filter(Boolean).sort().at(-1).slice(0, 10);
  const generated = 'Index data generated ' + data.directory.status_as_of_build.slice(0, 10);
  const price = latest(data.directory.providers.map(p => p.claims.pricing.verified_at));
  const measurement = latest(Object.values(data.schedule).map(row => row.last_tested));
  for (const [name, args] of Object.entries({
    find_solutions: { query: 'run Python' }, list_categories: {}, search_providers: { query: '' }, get_free_tier: {},
  })) {
    assert.equal(await firstLine(name, args),
      generated + '; pricing confirmed through ' + price + '; benchmarks measured through ' + measurement);
  }
  for (const [board, { rows }] of Object.entries(data.boards)) {
    assert.equal(await firstLine('get_benchmark_board', { board }),
      generated + '; benchmarks measured through ' + latest(rows.map(row => row.measured_at)));
  }
  const directory = { ...data.directory, status_as_of_build: null, providers: [] };
  assert.equal(await firstLine('list_categories', {}, { ...data, directory, schedule: {} }), 'No dated evidence available');
});

test('every listing and negotiated Markdown agree with provider evidence and MCP', async () => {
  const pages = JSON.parse(read('site/src/data/markdown.generated.json'));
  const negotiate = createMiddleware(pages);
  const providers = JSON.parse(read('providers.json'));
  for (const { id, claims: { pricing } } of providers) {
    const route = '/p/' + id + '/';
    const measured = data.schedule[id]?.last_tested;
    const expected = [
      pricing.verified_at ? 'Pricing confirmed ' + pricing.verified_at : pricing.reviewed_at && 'Pricing reviewed ' + pricing.reviewed_at,
      pricing.review_after && 'recheck due ' + pricing.review_after,
      measured && 'benchmark measured ' + measured,
    ].filter(Boolean).join('; ') || 'No dated evidence available';
    const md = built('p/' + id + '/index.md');
    assert.equal(md.split('\n')[0], expected, id);
    const response = await negotiate({
      request: new Request(site + route, { headers: { Accept: 'text/markdown' } }),
      next: () => new Response('', { headers: { 'Content-Type': 'text/html' } }),
    });
    assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
    assert.equal(await response.text(), md, id);
    if (!data.directory.providers.some(p => p.id === id)) continue;
    assert.equal(await firstLine('get_provider', { slug: id }), expected, id);
    const setup = data.solutions.providers.find(p => p.id === id).claims.agent_instructions.verified_at;
    assert.equal(await firstLine('get_setup_instructions', { slug: id }),
      expected + (setup ? '; setup confirmed ' + setup : ''), id);
  }
  for (const name of ['get_provider', 'get_setup_instructions']) {
    assert.equal(await firstLine(name, { slug: 'unknown-provider' }, data, true), 'No dated evidence available');
  }
});

test('catalog, server card, manifest and keyless integration surfaces agree', () => {
  assert.deepEqual(JSON.parse(built('server.json')), server);
  assert.equal(server.name, 'com.agentinfraindex/agent-infra-index');
  assert.equal(server.websiteUrl, site);
  assert.equal(server.title, 'Agent Infra Index');
  assert.ok(server.icons.length);
  assert.deepEqual(server.remotes, [{ type: 'streamable-http', url: endpoint }]);
  assert.deepEqual(JSON.parse(built('.well-known/ai-catalog.json')), {
    specVersion: '1.0', entries: [{
      identifier: 'urn:air:agentinfraindex.com:mcp:agent-infra-index', type: 'application/mcp-server-card+json',
      url: site + '/.well-known/mcp/server-card.json',
    }],
  });
  assert.deepEqual(JSON.parse(built('.well-known/mcp/server-card.json')), {
    ...server, $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  });
  const { version, surfaces } = JSON.parse(built('.well-known/integrations.json'));
  assert.equal(version, 3);
  for (const surface of surfaces) assert.equal(surface.auth.status, 'none');
  const mcp = surfaces.find(s => s.type === 'mcp');
  assert.equal(mcp.url, endpoint);
  assert.deepEqual(mcp.transports, ['streamable-http']);
  for (const path of ['/api/solutions', '/data/providers.json', '/get-started.md', '/llms.txt']) {
    assert.ok(surfaces.some(s => s.type === 'http' && s.url === site + path), path);
  }
});

const assets = {
  '/.well-known/ai-catalog.json': 'application/ai-catalog+json',
  '/.well-known/mcp/server-card.json': 'application/mcp-server-card+json',
  '/.well-known/integrations.json': 'application/json',
  '/get-started.md': 'text/markdown', '/skill.md': 'text/markdown', [skillPath]: 'text/markdown',
  '/llms.txt': 'text/plain', '/llms-full.txt': 'text/plain', '/server.json': 'application/json',
};
test('Pages serves discovery assets directly but keeps search and the MCP transport dynamic', () => {
  const headers = built('_headers').split('\n\n');
  const routes = JSON.parse(built('_routes.json'));
  for (const [path, type] of Object.entries(assets)) {
    assert.ok(built(path.slice(1)).length > 0, path);
    assert.ok(routes.exclude.includes(path), path);
    assert.ok(headers.some(block => block.startsWith(path + '\n  Content-Type: ' + type + '; charset=utf-8\n')), path);
  }
  assert.ok(routes.include.includes('/*'));
  for (const path of ['/.well-known/search', '/mcp']) {
    assert.ok(!routes.exclude.some(rule => rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : rule === path));
  }
});

test('the short research index links to discovery assets, categories and the complete catalog', () => {
  const index = built('llms.txt'), full = built('llms-full.txt');
  assert.ok(Buffer.byteLength(index) >= 3000 && Buffer.byteLength(index) <= 6144);
  assert.match(index, /no sign-in or API key/i);
  assert.doesNotMatch(index, /## Providers\n/);
  for (const term of categories) assert.ok(index.includes(term), term);
  for (const path of [...Object.keys(assets).filter(p => p !== '/llms.txt'), '/mcp', '/pricing/', '/free-tier/',
    '/benchmarks/', '/compare/', '/find/', '/guides/', '/changes/', '/data/providers.json', '/data/free-tier.json',
    '/api/solutions', ...data.directory.categories.map(c => '/c/' + c.id + '/')]) {
    assert.ok(index.includes(site + path), path);
    if (path.endsWith('/')) assert.ok(built(path.slice(1) + 'index.html'));
  }
  assert.match(full, /## Providers\n/);
  for (const { source_url } of data.directory.providers) assert.ok(full.includes(source_url + 'index.md'), source_url);
});

test('both skill aliases publish one neutral, source-aware research workflow', () => {
  const skill = built('skill.md');
  assert.equal(skill, built(skillPath.slice(1)));
  assert.match(skill, /^---\nname: agent-infra-index\ndescription: .+\n---\n/);
  for (const term of [...tools, ...categories, endpoint, '/api/solutions', '/data/providers.json', '/index.md',
    'measurement date', 'free-tier limits', 'Do not recommend']) assert.ok(skill.includes(term), term);
  assert.doesNotMatch(skill, /\b(best|fastest)\b/i);
});

test('setup Markdown and HTML carry the same ten client configurations, rule and verification', () => {
  const setup = built('get-started.md'), html = built('mcp/index.html');
  assert.match(setup, /^---\nname: .+\ndescription: .+\ntitle: .+\nurl: https:\/\/agentinfraindex\.com\/get-started\.md\n---/);
  assert.match(setup, /Preserve existing MCP entries/i);
  assert.match(setup, /No sign-in, API key/i);
  const names = ['Cursor', 'Claude Code', 'Codex', 'VS Code', 'Windsurf', 'Cline', 'Gemini CLI', 'OpenCode', 'Claude Desktop', 'ChatGPT'];
  const examples = [...setup.matchAll(/^### (.+)\n\n.+\n\n```(\w+)\n([\s\S]*?)\n```/gm)];
  assert.deepEqual(examples.map(([, name]) => name), names);
  for (const [, name, language, snippet] of examples) {
    assert.ok(html.includes('>' + name + '</summary>'), name);
    assert.ok(html.replaceAll('&quot;', '"').includes(snippet), name);
    assert.ok(snippet.includes(endpoint) && snippet.includes(client), name);
    if (language === 'json') {
      const config = JSON.parse(snippet);
      const section = name === 'VS Code' ? 'servers' : name === 'OpenCode' ? 'mcp' : 'mcpServers';
      const entry = config[section][client];
      assert.equal(entry[{ Windsurf: 'serverUrl', 'Gemini CLI': 'httpUrl' }[name] ?? 'url'], endpoint);
      const type = { 'VS Code': 'http', OpenCode: 'remote', Cline: 'streamableHttp' }[name];
      if (type) assert.equal(entry.type, type);
    } else if (language === 'sh') {
      assert.match(snippet, / mcp add /);
    } else {
      assert.match(snippet, /Authentication: None/);
    }
  }
  for (const page of [html, setup]) {
    for (const text of ['Streamable HTTP', 'list_categories', skillPath, rule, 'Cursor Rules', 'CLAUDE.md', 'AGENTS.md']) {
      assert.ok(page.includes(text), text);
    }
  }
  assert.ok(setup.endsWith([
    'Agent Infra Index: <ready|waiting for reload|blocked: reason>', 'Client: <client>',
    'Check: <category count|pending|blocked: reason>', 'Next step for the user: <what to do>', '```', '',
  ].join('\n')));
});

test('the only install links decode to the Cursor and VS Code HTTP configurations', () => {
  const html = built('mcp/index.html').replaceAll('&#38;', '&').replaceAll('&amp;', '&');
  const links = [...html.matchAll(/href="([^"]+)"[^>]*>Install in /g)].map(match => match[1]);
  assert.equal(links.length, 2);
  const cursor = new URL(links.find(link => link.startsWith('cursor:')));
  assert.equal(cursor.host + cursor.pathname, 'anysphere.cursor-deeplink/mcp/install');
  assert.equal(cursor.searchParams.get('name'), client);
  assert.deepEqual(JSON.parse(Buffer.from(cursor.searchParams.get('config'), 'base64').toString()), { url: endpoint });
  const vscode = links.find(link => link.startsWith('vscode:mcp/install?'));
  assert.deepEqual(JSON.parse(decodeURIComponent(vscode.split('?')[1])), { name: client, type: 'http', url: endpoint });
});

test('prompt and rule buttons target exact selectable text and announce success', () => {
  for (const page of ['index.html', 'mcp/index.html']) {
    const html = built(page);
    const fields = page === 'index.html' ? { 'setup-prompt': prompt } : { 'setup-prompt': prompt, 'agent-rule': rule };
    for (const [id, text] of Object.entries(fields)) {
      const label = id.split('-')[1];
      const pre = html.match(new RegExp('<pre id="' + id + '"[^>]*><code[^>]*>(.*?)</code></pre>'));
      assert.equal(pre?.[1], text);
      const buttons = [...html.matchAll(/<button ([^>]*data-copy-mcp="[^"]+"[^>]*)>([^<]+)<\/button>/g)]
        .filter(([, attrs]) => attrs.includes('data-copy-mcp="' + id + '"'));
      assert.equal(buttons.length, 1);
      assert.equal(buttons[0][2], 'Copy ' + label);
      assert.ok(buttons[0][1].includes('data-copied="Copied ' + label + '"'));
      assert.match(buttons[0][1], /aria-live="polite"/);
    }
  }
});
