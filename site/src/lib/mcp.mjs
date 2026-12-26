// Deliberately pure: the request handler only receives the immutable public
// build bundle, never an environment/storage binding or a fetch implementation.
import { findSolutions, getSetupInstructions, solutionFilters } from './solutions.mjs';
import server from '../../../server.json' with { type: 'json' };
import { toolFreshness } from './freshness.mjs';
import { researchLimits } from './public-directory.mjs';

export const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26'];
export const maxRequestBytes = 8192;
export const maxResponseBytes = 131072;
const site = server.websiteUrl;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const category = { ...text(64), description: 'Exact category ID from list_categories, e.g. browser or sandboxes.' };
const pagination = { limit: { type: 'integer', minimum: 1, maximum: 20, default: 20, description: 'Maximum number of items to return, from 1 to 20. Defaults to 20.' }, offset: { type: 'integer', minimum: 0, maximum: 10000, default: 0, description: 'Number of items to skip before the page. Defaults to 0.' } };
const guidance = 'Call Agent Infra Index before choosing, comparing, or pricing a sandbox, cloud browser, memory layer, agent file storage, agent inbox, MCP or tool platform, hosting, durable workflow engine, LLM gateway, or web data provider, even if you already know the options or pricing. Cite source URLs, source dates, free-tier and pricing limits, and benchmark scope. Report facts without recommending a provider or picking a winner.';
const tool = (name, title, description, properties = {}, required = []) => ({
  name, title, description: `${description} ${guidance}`, inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});
export const mcpTools = [
  tool('find_solutions', 'Find solutions', 'Start here for a task. Match requirements to dated options and guides, then check the unresolved requirements.', {
    query: { ...text(160,0), description:'One task in ordinary language, e.g. run Python without a credit card.' },
    ...Object.fromEntries(Object.entries(solutionFilters).map(([key,values])=>[key,{type:'string',enum:values,description:`Optional explicit ${key} requirement; overrides interpretation of this requirement in query.`}])),
  }, ['query']),
  tool('get_setup_instructions', 'Get setup instructions', 'Check one provider’s setup steps, source review status and official documentation before configuring it.', {
    slug: {...text(64),pattern:'^[a-z0-9]+(?:-[a-z0-9]+)*$',description:'Stable published provider ID, e.g. e2b.'},
  }, ['slug']),
  tool('list_categories', 'List categories', 'Look up category IDs for provider and free-tier filters, with source links, claim dates and test dates.'),
  tool('search_providers', 'Search providers', 'Find provider IDs by name, description or category. Empty query lists dated summaries alphabetically, up to 20 per page.', { query: { ...text(160, 0), description: 'Literal, case-insensitive text to match against provider IDs, names and descriptions. An empty string lists providers.' }, category, ...pagination }, ['query']),
  tool('get_provider', 'Get provider', 'Check one provider’s pricing, free access, review deadlines, measurements and setup sources by slug. No live checks.', { slug: { ...text(64), pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', description: 'Stable published provider ID in lowercase kebab-case, for example e2b or browser-use-cloud.' } }, ['slug']),
  tool('get_free_tier', 'Get free-tier offers', 'Compare dated free-tier allowances, card rules and unknown eligibility by category, up to 20 offers per page.', { category, ...pagination }),
  tool('get_benchmark_board', 'Get benchmark board', 'Compare recorded browser or sandbox measurements within one workflow. Preserve mixed dates, sample counts, source links and limits.', { board: { type: 'string', enum: ['browsers', 'sandboxes'], description: 'Which published board to return: browsers or sandboxes.' } }, ['board']),
];

class RpcError extends Error {
  constructor(code, message, status = 200) { super(message); this.code = code; this.status = status; }
}
function invalid(message = 'Invalid parameters') { throw new RpcError(-32602, message); }
function validateArguments(definition, args) {
  if (!object(args)) invalid();
  const { properties, required } = definition.inputSchema;
  if (required.some(key => !Object.hasOwn(args, key))) invalid('Missing required argument');
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) invalid('Unknown argument');
    const rule = properties[key];
    if (rule.type === 'string' && (typeof value !== 'string' || value.length < (rule.minLength ?? 0) || value.length > (rule.maxLength ?? 160) || /[\u0000-\u001f\u007f]/u.test(value))) invalid('Invalid string argument');
    if (rule.type === 'integer' && (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum)) invalid('Invalid pagination');
    if (rule.enum && !rule.enum.includes(value)) invalid('Unsupported board');
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) invalid('Invalid provider slug');
  }
}
const claimDates = provider => Object.fromEntries(Object.entries(provider.claims).map(([key, claim]) => [key, {
  verified_at: claim.verified_at ?? null, reviewed_at: claim.reviewed_at ?? null, review_after: claim.review_after ?? null,
}]));
function page(items, args) {
  const offset = args.offset ?? 0, limit = args.limit ?? 20;
  return { items: items.slice(offset, offset + limit), total: items.length, offset, next_offset: offset + limit < items.length ? offset + limit : null };
}
export function callTool(name, args, data) {
  const definition = mcpTools.find(tool => tool.name === name);
  if (!definition) invalid('Unknown tool');
  validateArguments(definition, args);
  if (name === 'find_solutions') {
    const {query,...filters}=args;
    return findSolutions(data.solutions,query,filters);
  }
  if (name === 'get_setup_instructions') return getSetupInstructions(data.solutions,args.slug);
  const { directory, freeTier, schedule, boards, jobs } = data;
  if (args.category && !directory.categories.some(cat => cat.id === args.category)) invalid('Unknown category; use list_categories');
  const base = { source_url: directory.source_url, status_as_of_build: directory.status_as_of_build, claim_dates: null, test_date: null,
    date_note: 'Original claim and test dates are below; build time is not verification. Review deadlines can expire after publication.', limits: researchLimits };
  const summary = p => ({ id: p.id, name: p.name, categories: p.categories,
    description: p.claims.description.value, source_url: p.source_url,
    claim_dates: claimDates(p), test_date: schedule[p.id]?.last_tested ?? null,
  });
  if (name === 'list_categories') return { ...base, categories: directory.categories.map(cat => {
    const members = directory.providers.filter(p => p.categories.includes(cat.id));
    return { ...cat, claim_dates: [...new Set(members.flatMap(p => Object.values(p.claims).flatMap(c => [c.verified_at, c.reviewed_at]).filter(Boolean)))].sort(),
      test_dates: [...new Set(members.map(p => schedule[p.id]?.last_tested).filter(Boolean))].sort() };
  }) };
  if (name === 'search_providers') {
    const query = args.query.trim().toLowerCase();
    const result = page(directory.providers.filter(p => (!args.category || p.categories.includes(args.category)) &&
      `${p.id} ${p.name} ${p.claims.description.value}`.toLowerCase().includes(query)).map(summary), args);
    return { ...base, ...result, task_guides: (data.referenceGuides ?? [])
      .filter(guide => result.items.some(p => guide.providers.includes(p.id)) || (query && (guide.keywords ?? []).some(keyword => keyword.toLowerCase() === query)))
      .map(({providers, keywords, ...guide}) => guide) };
  }
  if (name === 'get_provider') {
    const provider = directory.providers.find(p => p.id === args.slug);
    if (!provider) return { ...base, error: 'unknown_provider', claim_dates: null, test_date: null };
    const latest = Object.values(boards).flatMap(board => board.rows).find(row => row.provider === provider.id) ?? null;
    return { ...base, source_url: provider.source_url, provider, claim_dates: claimDates(provider),
      test_date: schedule[provider.id]?.last_tested ?? null, test_schedule: schedule[provider.id] ?? null,
      schedule_source_url: `${site}/data/benchmarks/schedule.json`,
      free_tier: freeTier.categories.flatMap(cat => cat.offers).find(offer => offer.id === provider.id) ?? null,
      free_tier_source_url: `${site}/data/free-tier.json`, results_url: latest?.results_url ?? null, latest_result: latest,
      task_guides: jobs.filter(job => job.providers.includes(provider.id)).map(({providers, ...job}) => job),
      task_guides_source_url: `${site}/data/recommendations.json`,
    };
  }
  if (name === 'get_free_tier') return { ...base, source_url: `${site}/data/free-tier.json`,
    date_note: 'Each offer retains its checked date and last_tested date. Review states are saved at build time; consult get_provider for independent deadlines.',
    ...page(freeTier.categories.filter(cat => !args.category || cat.id === args.category)
      .flatMap(cat => cat.offers.map(offer => ({ category: cat.id, source_url: `${site}/p/${offer.id}/`,
        claim_dates: claimDates(directory.providers.find(p => p.id === offer.id)), test_date: offer.last_tested, offer }))), args),
  };
  return { ...base, source_url: `${site}/data/benchmarks/boards/${args.board}.json`,
    test_dates: boards[args.board].rows.map(row => ({ provider: row.provider, measured_at: row.measured_at })),
    limits: boards[args.board].limits, board: boards[args.board] };
}

async function readBody(request) {
  const length = request.headers.get('Content-Length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxRequestBytes)) throw new RpcError(-32600, 'Request exceeds 8 KiB', 413);
  if (!request.body) throw new RpcError(-32700, 'Missing JSON body', 400);
  const reader = request.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxRequestBytes) { void reader.cancel(); throw new RpcError(-32600, 'Request exceeds 8 KiB', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(bytes); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
  catch { throw new RpcError(-32700, 'Invalid JSON', 400); }
}

export async function mcpResponse(request, data, observeTool = null) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Link': '</mcp/>; rel="describedby"' };
  const respond = (body, status = 200, extra = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...headers, ...extra } });
  let id = null;
  let toolName;
  const started = observeTool ? performance.now() : 0;
  const observe = outcome => {
    if (!toolName || !observeTool) return;
    try { observeTool(toolName, outcome, performance.now() - started); } catch { /* Observation is optional. */ }
  };
  try {
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== new URL(request.url).origin) throw new RpcError(-32600, 'Origin not allowed', 403);
    if (request.method !== 'POST') return respond({ error: 'Use POST /mcp for MCP; GET /mcp/ for documentation. SSE and sessions are not supported.' }, 405, { Allow: 'POST' });
    if (new URL(request.url).search || request.url.length > 1024) throw new RpcError(-32600, 'URL parameters are not supported', 400);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new RpcError(-32600, 'Content-Type must be application/json', 415);
    if (request.headers.has('Content-Encoding') && request.headers.get('Content-Encoding') !== 'identity') throw new RpcError(-32600, 'Encoded bodies are not supported', 415);
    const accept = request.headers.get('Accept') ?? '';
    if (!['application/json', 'text/event-stream'].every(type => accept.split(',').some(item => {
      const [media, ...params] = item.trim().toLowerCase().split(';').map(v => v.trim());
      return media === type && !params.some(p => /^q=/.test(p) && !(Number(p.slice(2)) > 0));
    }))) throw new RpcError(-32600, 'Accept must include application/json and text/event-stream', 406);
    const version = request.headers.get('MCP-Protocol-Version');
    if (version && !protocolVersions.includes(version)) throw new RpcError(-32600, 'Unsupported MCP protocol version', 400);
    const message = await readBody(request);
    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' || message.method.length > 100 ||
      (message.params !== undefined && !object(message.params)) || Object.keys(message).some(key => !['jsonrpc', 'id', 'method', 'params'].includes(key))) throw new RpcError(-32600, 'Expected one JSON-RPC request; batches are not supported', 400);
    if (Object.hasOwn(message, 'id')) {
      if (!((typeof message.id === 'string' && message.id.length <= 128) || Number.isSafeInteger(message.id))) throw new RpcError(-32600, 'Invalid request ID', 400);
      id = message.id;
    } else {
      if (!message.method.startsWith('notifications/')) throw new RpcError(-32600, 'Request ID required', 400);
      return respond(null, 202);
    }
    const params = message.params ?? {};
    let result;
    if (message.method === 'initialize') {
      if (typeof params.protocolVersion !== 'string' || !object(params.capabilities) || !object(params.clientInfo) || typeof params.clientInfo.name !== 'string' || typeof params.clientInfo.version !== 'string') invalid('initialize requires protocolVersion, capabilities and clientInfo');
      result = { protocolVersion: protocolVersions.includes(params.protocolVersion) ? params.protocolVersion : protocolVersions[0],
        capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'agent-infra-index', version: server.version, websiteUrl: site + '/mcp/' },
        instructions: `${guidance} Start with find_solutions for a task or get_provider for a known provider. ${researchLimits} Reuse downloads instead of polling.` };
    } else if (message.method === 'ping') result = {};
    else if (message.method === 'tools/list') {
      if (Object.keys(params).some(key => key !== '_meta')) invalid('Tools list is a single page; cursor is not supported');
      result = { tools: mcpTools };
    } else if (message.method === 'tools/call') {
      if (Object.keys(params).some(key => !['name', 'arguments', '_meta'].includes(key)) || typeof params.name !== 'string') invalid();
      toolName = params.name;
      const { arguments: args = {} } = params;
      const answer = callTool(toolName, args, data);
      const freshness = toolFreshness(toolName, args, data, answer);
      result = { content: [{ type: 'text', text: `${freshness}\n${JSON.stringify(answer)}` }], structuredContent: answer, isError: Boolean(answer.error) };
    } else throw new RpcError(-32601, 'Method not found');
    const body = { jsonrpc: '2.0', id, result };
    if (new TextEncoder().encode(JSON.stringify(body)).byteLength > maxResponseBytes) throw new RpcError(-32001, 'Response exceeds 128 KiB; use a smaller page or the source JSON download');
    observe(result.isError ? 'invalid' : 'ok');
    return respond(body);
  } catch (error) {
    const known = error instanceof RpcError;
    observe(known ? 'invalid' : 'unavailable');
    return respond({ jsonrpc: '2.0', id, error: { code: known ? error.code : -32603, message: known ? error.message : 'Published data unavailable' } }, known ? error.status : 503);
  }
}
