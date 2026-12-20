import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checks, runSmokeTest, runWithRetries, parseArgs, formatReport } from '../verify-live.mjs';
import { parseArgs as parseDeployArgs, preflight, wranglerArgs } from '../deploy-pages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Serves healthy responses unless the named fault is enabled.
async function mockServer(faults = new Set()) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let body = '';
    for await (const chunk of req) body += chunk;
    const send = (status, type, text) => { res.writeHead(status, { 'Content-Type': type }); res.end(text); };
    const functionsDown = faults.has('functions-down');
    if (url.pathname === '/' && (req.headers.accept ?? '').includes('text/markdown')) {
      if (functionsDown) return send(200, 'text/html; charset=utf-8', '<html></html>');
      return send(200, 'text/markdown; charset=utf-8', '# Agent Infra Index\n');
    }
    if (url.pathname === '/') return send(faults.has('root-404') ? 404 : 200, 'text/html; charset=utf-8', '<!doctype html><html><body>Home</body></html>');
    if (url.pathname === '/pricing/') return send(200, 'text/html; charset=utf-8', '<html></html>');
    if (url.pathname === '/mcp') {
      if (functionsDown) return send(405, 'text/html', '');
      const message = JSON.parse(body);
      if (message.method === 'initialize') {
        const name = faults.has('wrong-server') ? 'other-server' : 'agent-infra-index';
        return send(200, 'application/json', JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name, version: '1.1.0' } } }));
      }
      if (message.method === 'tools/list') {
        const tools = faults.has('no-tools') ? [] : [{ name: 'search_providers' }];
        return send(200, 'application/json', JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { tools } }));
      }
    }
    if (url.pathname === '/api/solutions') return send(200, 'application/json; charset=utf-8', JSON.stringify({ schema_version: 1, results: [] }));
    if (url.pathname === '/api/recommendations') return send(200, 'application/json', JSON.stringify({ schema_version: 1, tasks: [{ id: 'managed-playwright' }] }));
    if (url.pathname === '/api/setup') return send(200, 'application/json; charset=utf-8', JSON.stringify({ provider: url.searchParams.get('provider'), instructions: '# Setup' }));
    if (url.pathname === '/data/pricing/web-data.json') {
      if (faults.has('bad-json')) return send(200, 'application/json', '{not json');
      return send(200, 'application/json', JSON.stringify({ schema_version: 1, rows: [{ provider_id: 'exa' }] }));
    }
    return send(404, 'text/plain', 'not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

const failed = report => report.results.filter(r => !r.ok).map(r => r.name);

test('smoke test passes against a healthy mock deployment', async () => {
  const mock = await mockServer();
  try {
    const report = await runSmokeTest(mock.base);
    assert.equal(report.results.length, checks.length);
    assert.deepEqual(failed(report), []);
    assert.equal(report.ok, true);
    assert.match(formatReport(report), /All 9 checks passed\./);
  } finally { await mock.close(); }
});

test('smoke test fails when Pages Functions are missing', async () => {
  const mock = await mockServer(new Set(['functions-down']));
  try {
    const report = await runSmokeTest(mock.base);
    assert.equal(report.ok, false);
    assert.deepEqual(failed(report), [
      'GET / with Accept: text/markdown returns Markdown (middleware live)',
      'POST /mcp initialize returns serverInfo',
      'POST /mcp tools/list returns tools',
    ]);
    assert.match(report.results[2].error, /405 \(MCP function not responding\)/);
  } finally { await mock.close(); }
});

for (const [fault, name] of [
  ['root-404', 'GET / returns HTML'],
  ['wrong-server', 'POST /mcp initialize returns serverInfo'],
  ['no-tools', 'POST /mcp tools/list returns tools'],
  ['bad-json', 'GET /data/pricing/web-data.json returns JSON'],
]) {
  test(`smoke test reports the ${fault} fault`, async () => {
    const mock = await mockServer(new Set([fault]));
    try {
      const report = await runSmokeTest(mock.base);
      assert.equal(report.ok, false);
      assert.deepEqual(failed(report), [name]);
    } finally { await mock.close(); }
  });
}

test('smoke test reports unreachable hosts without throwing', async () => {
  const mock = await mockServer();
  const base = mock.base;
  await mock.close();
  const report = await runSmokeTest(base, { timeoutMs: 2000 });
  assert.equal(report.ok, false);
  assert.ok(report.results.every(r => /request failed/.test(r.error)));
});

test('retries stop once the deployment becomes healthy', async () => {
  const faults = new Set(['functions-down']);
  const mock = await mockServer(faults);
  let waits = 0;
  try {
    const report = await runWithRetries(mock.base, { attempts: 4, wait: async () => { waits++; faults.clear(); } });
    assert.equal(report.ok, true);
    assert.equal(report.attempts, 2);
    assert.equal(waits, 1);
  } finally { await mock.close(); }
});

test('retries give up after the configured attempts', async () => {
  const mock = await mockServer(new Set(['functions-down']));
  let waits = 0;
  try {
    const report = await runWithRetries(mock.base, { attempts: 3, wait: async () => { waits++; } });
    assert.equal(report.ok, false);
    assert.equal(report.attempts, 3);
    assert.equal(waits, 2);
  } finally { await mock.close(); }
});

test('smoke test arguments accept --url and reject unknown flags', () => {
  assert.equal(parseArgs([]).url, 'https://agentinfraindex.com');
  assert.deepEqual(parseArgs(['--url', 'https://preview.example/', '--attempts=2', '--delay', '10', '--json']),
    { url: 'https://preview.example/', attempts: 2, delayMs: 10, json: true });
  assert.throws(() => parseArgs(['--nope']), /Unknown argument/);
  assert.throws(() => parseArgs(['--url', 'ftp://example.com']), /http/);
});

test('deploy preflight requires Pages Functions and a built site', () => {
  assert.deepEqual(preflight({ rootDir: root, skipBuild: false, exists: () => true }), []);
  const missingFunctions = preflight({ rootDir: root, exists: file => !file.endsWith(path.join('functions', 'mcp.js')) });
  assert.equal(missingFunctions.length, 1);
  assert.match(missingFunctions[0], /site\/functions\/mcp\.js is missing/);
  assert.deepEqual(preflight({ rootDir: root, skipBuild: false, exists: file => !file.endsWith('index.html') }), []);
  assert.match(preflight({ rootDir: root, skipBuild: true, exists: file => !file.endsWith('index.html') })[0], /site\/dist is not built/);
  assert.deepEqual(preflight({ rootDir: root }), []);
});

test('deploy runs wrangler against dist for the configured project and branch', () => {
  assert.deepEqual(wranglerArgs({ project: 'agent-infra-index', branch: 'main' }),
    ['wrangler', 'pages', 'deploy', 'dist', '--project-name', 'agent-infra-index', '--branch', 'main']);
  assert.equal(parseDeployArgs(['--skip-build', '--no-smoke']).skipBuild, true);
  assert.equal(parseDeployArgs(['--skip-build', '--no-smoke']).smoke, false);
});
