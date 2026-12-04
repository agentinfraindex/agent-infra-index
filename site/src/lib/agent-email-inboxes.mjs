import reviewed from '../data/agent-email-inboxes-claims.json' with { type: 'json' };
import { claimPresentation, day, sourceContext, utcDay } from './claims.mjs';

export const agentEmailInboxes = {
  id: 'agent-email-inboxes', title: 'Email inboxes for agents: plans, access and setup',
  url: '/guides/agent-email-inboxes/', updated: '2026-12-03',
  source_url: 'https://agentinfraindex.com/data/agent-email-inboxes.json',
  description: 'Compare all listed inbox providers: pricing, free access, receiving, sending, domains, MCP, events, threads, attachments, limits and email authentication, with dated sources and unknowns.',
  limits: 'Saved, independently dated public claims only. We have not tested any provider for this guide or measured deliverability, inbox placement, sending reliability, webhook delivery or thread and attachment correctness. Unknown means not established by this bounded review, not unsupported. A guide update does not renew older claims or establish account entitlement. No provider ranking.',
  keywords: ['give my agent its own email inbox', 'agent email inbox', 'agent inbox providers', 'email for agents', 'inbound email', 'agent email domains'],
};
export const workspaceContext = {
  reviewed_at: '2026-12-03', published_at: '2026-11-24',
  source_url: 'https://developers.google.com/workspace/release-notes?hl=en',
  display: 'Google’s November 24 release notes say external AI agents accessing Workspace data must use Workspace MCP servers or gwscli from February 1, 2027; internal agentic use is exempt from that requirement. This is access-policy context, not a recommendation to replace an existing mailbox.',
};
export const agentEmailInboxesFields = {
  pricing: 'Pricing / billing unit', free: 'Free access', receive: 'Inbound receive', send: 'Outbound send', domains: 'Custom domains',
  mcp: 'MCP server', events: 'Webhooks / events', threads: 'Threads / attachments', limits: 'Sending limits', authentication: 'SPF / DKIM / DMARC setup',
};
export const agentEmailInboxesRecords = reviewed.records;
const unknownPlan = 'Unknown — feature-specific plan entitlement is not established by this review.';
const unknown = (changed = false) => ({ state: 'unknown', display: changed ? 'Unknown — saved evidence changed; recheck required.' : 'Unknown — not stated in reviewed evidence.', plan: unknownPlan, evidence: [] });
const at = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const validUrl = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
function evidenceFor(claim, context, now, details = {}) {
  const view = claimPresentation(claim, {...context, now});
  return { ...details, verified_at: claim.verified_at, review_after: claim.review_after ?? null,
    source_url: claim.evidence.url, sources: claim.evidence.sources ?? [], review_state: view.state, review_label: view.label };
}
function factFor(provider, record, contexts, now) {
  if (!record) return unknown();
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
  return { state: 'partial', display: record.display, plan: record.plan, evidence };
}
export function agentEmailInboxesDataset(providers, queue = {items: []}, now = new Date(), records = agentEmailInboxesRecords) {
  const rows = providers.filter(p => (p.category === 'inbox' || p.coverage?.categories?.includes('inbox')) && !p.coverage?.archived)
    .map(p => {
      const contexts = p.freshness?.contexts ?? sourceContext(p, queue);
      return {id: p.id, name: p.name, url: `/p/${p.id}/`,
        facts: Object.fromEntries(Object.keys(agentEmailInboxesFields).map(field => [field, factFor(p, records.find(r => r.provider === p.id && r.field === field), contexts, now)]))};
    }).sort((a,b) => a.name.localeCompare(b.name, 'en'));
  return {schema_version: 1, ...agentEmailInboxes, workspace_context: workspaceContext, status_as_of_build: utcDay(now), fields: agentEmailInboxesFields, rows};
}
