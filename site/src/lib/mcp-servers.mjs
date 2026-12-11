import reviewed from '../data/mcp-servers-claims.json' with { type: 'json' };
import emailReviews from '../data/agent-email-inboxes-claims.json' with { type: 'json' };
import memoryReviews from '../data/shared-agent-memory-claims.json' with { type: 'json' };
const reviewSources = {'agent-email-inboxes': emailReviews.records, 'shared-agent-memory': memoryReviews.records};
import { claimPresentation, day, sourceContext, utcDay } from './claims.mjs';

export const mcpServers = {
  id: 'mcp-servers', title: 'Official MCP servers across agent infrastructure',
  url: '/guides/mcp-servers/', updated: '2026-12-11',
  source_url: 'https://agentinfraindex.com/data/mcp-servers.json',
  description: 'Every listed provider, with dated official MCP availability, deployment, transport, permissions, scoped credentials, tools, skills, prompts, resources and plan claims. Missing evidence stays unknown.',
  limits: 'Saved, independently dated official public claims only. We have not connected to or tested any provider MCP server for this guide. Availability is documentation evidence, not a working integration, maintenance guarantee or account entitlement. Unknown means not established by this bounded review, not unsupported. Older claims keep their original dates; overdue evidence needs rechecking. Community servers are outside scope. No ranking.',
  keywords: ['mcp', 'mcp server', 'official mcp servers', 'which sandbox has an mcp server i can connect my agent to', 'hosted mcp', 'local mcp', 'mcp authentication', 'which mcp servers have a read-only mode'],
};
export const skillsContext = {
  reviewed_at: '2026-12-04', source_url: 'https://skills.extensions.modelcontextprotocol.io/',
  display: 'The official MCP Skills extension describes serving workflow instructions and supporting files alongside server capabilities. This does not establish that any provider below implements it; a standalone skill file is not evidence of extension support.',
};
export const mcpServersFields = {
  official: 'Official server: yes / no / unknown', deployment: 'Hosted / local / self-hosted',
  transport: 'Transport', auth: 'Authentication / scope', tools: 'Tool groups / changes',
  write_access: 'Write tools', delete_access: 'Deletion', spend: 'Spend or metered usage',
  read_only: 'Read-only mode or restrictions', scoped_token: 'Credential scope', token_lifetime: 'Credential lifetime',
  skills: 'MCP skills extension', prompts: 'MCP prompts', resources: 'MCP resources', plan: 'Plan / pricing gate',
};
export const mcpServersRecords = reviewed.records;
const unknown = (changed = false) => ({ state: 'unknown', display: changed ? 'Unknown — saved evidence changed; recheck required.' : 'Unknown — not stated in reviewed evidence.', value: 'unknown', evidence: [] });
const at = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const validUrl = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
function evidenceFor(claim, context, now, details = {}) {
  const view = claimPresentation(claim, {...context, now});
  return { ...details, verified_at: claim.verified_at, review_after: claim.review_after ?? null,
    source_url: claim.evidence.url, sources: claim.evidence.sources ?? [], review_state: view.state, review_label: view.label };
}
function factFor(provider, record, contexts, now) {
  if (!record) return unknown();
  if (record.review_ref) {
    const prior = reviewSources[record.review_ref.file]?.find(r => r.provider === provider.id && r.field === record.review_ref.field);
    if (!prior || prior.display !== record.review_ref.display || ['status','verified_at','review_after','source_url','sources','saved_refs'].some(key => JSON.stringify(prior[key]) !== JSON.stringify(record[key]))) return unknown(true);
  }
  const evidence = [];
  if (record.saved_refs) {
    for (const ref of record.saved_refs) {
      const claim = provider.claims?.[ref.field];
      // Exact source value, not a keyword match: any edit needs a new review.
      if (claim?.status !== 'confirmed' || !day(claim.verified_at) || claim.verified_at > utcDay(now) || !validUrl(claim.evidence?.url) || at(claim, ref.path) !== ref.quote) return unknown(true);
      const existing = evidence.find(item => item.field === ref.field);
      if (existing) existing.saved_refs.push(ref);
      else evidence.push(evidenceFor(claim, contexts[ref.field], now, {field: ref.field, saved_refs: [ref]}));
    }
    if (!evidence.length) return unknown(true);
  } else {
    if (record.status !== 'confirmed' || !day(record.verified_at) || record.verified_at > utcDay(now) || !day(record.review_after) || record.review_after <= record.verified_at || !validUrl(record.source_url)) return unknown(true);
    evidence.push(evidenceFor({...record, evidence: {url: record.source_url, sources: record.sources ?? []}}, {}, now, { review_method: record.review_method }));
  }
  // A bounded source review can remain inconclusive. Preserve its date and
  // checked pages without counting it as an affirmative or negative fact.
  if (record.review_outcome === 'unknown') return { state: 'unknown', value: 'unknown', display: record.display, evidence };
  return { state: 'partial', value: record.value ?? 'documented', display: record.display, evidence };
}
export function mcpServersDataset(providers, queue = {items: []}, now = new Date(), records = mcpServersRecords) {
  const rows = providers.filter(p => !p.coverage?.archived)
    .map(p => {
      const contexts = p.freshness?.contexts ?? sourceContext(p, queue);
      return {id: p.id, name: p.name, url: `/p/${p.id}/`, categories: p.coverage?.categories ?? [p.category],
        facts: Object.fromEntries(Object.keys(mcpServersFields).map(field => [field, factFor(p, records.find(r => r.provider === p.id && r.field === field), contexts, now)]))};
    }).sort((a,b) => a.name.localeCompare(b.name, 'en'));
  const categories = [...new Set(rows.flatMap(row => row.categories))].sort().map(id => {
    const members = rows.filter(row => row.categories.includes(id));
    return {id, total: members.length, yes: members.filter(row => row.facts.official.value === 'yes').length, no: members.filter(row => row.facts.official.value === 'no').length, unknown: members.filter(row => row.facts.official.value === 'unknown').length, ...Object.fromEntries(['hosted','local','self_hosted'].map(mode => [mode, members.filter(row => Array.isArray(row.facts.deployment.value) && row.facts.deployment.value.includes(mode)).length]))};
  });
  const permissionRows = rows.filter(row =>
    row.facts.official.value === 'yes' && row.facts.write_access.evidence.length > 0);
  const permission_summary = {
    reviewed: permissionRows.length,
    ...Object.fromEntries(['write_access', 'read_only', 'scoped_token'].map(field =>
      [field, permissionRows.filter(row => row.facts[field].value === 'yes').length])),
  };
  return {schema_version: 1, ...mcpServers, permission_summary, skills_context: skillsContext, status_as_of_build: utcDay(now), fields: mcpServersFields, categories, rows};
}
