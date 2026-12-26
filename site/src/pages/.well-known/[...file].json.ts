import server from '../../../../server.json';
import { SITE } from '../../lib/seo.mjs';

const catalog = {
  specVersion: '1.0',
  entries: [{
    identifier: 'urn:air:agentinfraindex.com:mcp:agent-infra-index',
    type: 'application/mcp-server-card+json',
    url: `${SITE}/.well-known/mcp/server-card.json`,
  }],
};
const card = {
  ...server,
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
};
const declaration = {
  basis: { via: 'declared', source: `${SITE}/.well-known/integrations.json` },
  auth: { status: 'none' },
};
const integrations = {
  version: 3,
  summary: 'Read-only infrastructure research via MCP and public HTTP GET endpoints for JSON, Markdown and plain text.',
  credentials: {},
  surfaces: [
    {
      type: 'mcp', slug: 'agent-infra-index', name: server.title, docs: `${SITE}/mcp/`,
      url: server.remotes[0].url, transports: [server.remotes[0].type], ...declaration,
    },
    ...[
      ['solutions', 'Task search (JSON)', '/api/solutions'],
      ['providers', 'Provider directory (JSON)', '/data/providers.json'],
      ['get-started', 'Setup instructions (Markdown)', '/get-started.md'],
      ['llms', 'Research index (plain text)', '/llms.txt'],
    ].map(([slug, name, path]) => ({
      type: 'http', slug, name, docs: `${SITE}/docs/`, url: SITE + path, ...declaration,
    })),
  ],
};

export function getStaticPaths() {
  return [
    { params: { file: 'ai-catalog' }, props: { data: catalog, type: 'application/ai-catalog+json' } },
    { params: { file: 'mcp/server-card' }, props: { data: card, type: 'application/mcp-server-card+json' } },
    { params: { file: 'integrations' }, props: { data: integrations, type: 'application/json' } },
  ];
}

export function GET({ props: { data, type } }: ReturnType<typeof getStaticPaths>[number]) {
  return new Response(JSON.stringify(data, null, 2) + '\n', {
    headers: { 'Content-Type': `${type}; charset=utf-8` },
  });
}
