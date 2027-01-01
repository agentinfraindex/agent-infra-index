import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breadcrumbTrail } from '../../site/src/lib/breadcrumbs.mjs';
import { breadcrumbSchema } from '../../site/src/lib/seo.mjs';

const categories = { browser: { short: 'Browsers', title: 'Cloud browsers' } };
const providers = [{ id: 'example', name: 'Example Browser', category: 'browser' }];
const trail = (path, title = 'Fallback | Agent Infra Index') => breadcrumbTrail(path, title, categories, providers);
const home = { label: 'Home', href: '/' };

test('the root has no trail and the error page links back home', () => {
  assert.deepEqual(trail('/'), []);
  assert.deepEqual(trail('/404.html'), [home, { label: 'Page not found' }]);
});

test('provider detail pages use catalog names and link to each real parent', () => {
  assert.deepEqual(trail('/p/example/pricing/'), [
    home,
    { label: 'Directory', href: '/#directory' },
    { label: 'Browsers', href: '/c/browser/' },
    { label: 'Example Browser', href: '/p/example/' },
    { label: 'Pricing' },
  ]);
  assert.deepEqual(trail('/c/browser').at(-1), { label: 'Cloud browsers' });
});

test('agent and MCP references sit under Docs', () => {
  const docs = { label: 'Docs', href: '/docs/' };
  assert.deepEqual(trail('/docs/'), [home, { label: docs.label }]);
  assert.deepEqual(trail('/docs/agents/'), [home, docs, { label: 'Agent reference' }]);
  assert.deepEqual(trail('/mcp/'), [home, docs, { label: 'MCP server' }]);
});

test('guides and archives link to their published landing pages', () => {
  assert.deepEqual(trail('/guides/browser-agent-blocks/').at(-2), { label: 'Browsers', href: '/c/browser/' });
  assert.deepEqual(trail('/guides/mcp-servers/').at(-2), { label: 'Docs', href: '/docs/' });
  assert.deepEqual(trail('/discover/weeks/2026-W49/').slice(1), [
    { label: 'Discovery', href: '/discover/' },
    { label: 'Saved weeks', href: '/discover/weeks/' },
    { label: '2026-W49' },
  ]);
  assert.deepEqual(trail('/benchmarks/results/example/').at(-2), { label: 'Benchmarks', href: '/benchmarks/' });
});

test('structured trail matches the visible names and links', () => {
  const path = '/p/example/alternatives/';
  const canonical = new URL(path, 'https://agentinfraindex.com').href;
  const crumbs = trail(path);
  const schema = breadcrumbSchema(crumbs, canonical);
  assert.equal(schema['@type'], 'BreadcrumbList');
  assert.deepEqual(schema.itemListElement.map(item => item.name), crumbs.map(item => item.label));
  assert.equal(schema.itemListElement[1].item, 'https://agentinfraindex.com/#directory');
  assert.equal(schema.itemListElement.at(-1).item, canonical);
});
