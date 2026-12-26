import reviewed from '../data/shared-agent-memory-claims.json' with { type: 'json' };
import { claimPresentation, day, sourceContext, utcDay } from './claims.mjs';
import type { ClaimContext, DateInput, ProviderFreshness, ReviewQueue } from './types';
import type { EvidenceDetails, GuideClaim, GuideEvidence, GuideFact, GuideProvider, GuideRecord } from './types/guide';

export const sharedAgentMemory = {
  id: 'shared-agent-memory', title: 'Shared memory for multi-agent teams',
  url: '/guides/shared-agent-memory/', updated: '2026-12-01',
  source_url: 'https://agentinfraindex.com/data/shared-agent-memory.json',
  description: 'Compare shared memory scopes, multi-agent reads and writes, permissions, MCP access and deployment across listed memory providers, with dated sources and explicit unknowns.',
  limits: 'Saved, independently dated public claims only. We have not measured recall quality, write conflicts, latency or permission enforcement. Unknown means unstated in the reviewed evidence, not unsupported by the provider. Namespaces and shared stores do not by themselves establish authorization or safe concurrent writes. A guide update does not renew a claim or establish account entitlement.',
  keywords: ['share memory between multiple agents', 'shared agent memory', 'shared memory for multi-agent teams', 'multi-agent memory', 'shared memory'],
};
export const sharedMemoryFields = {
  scopes: 'Memory scopes', sharing: 'Shared reads / writes', permissions: 'Access control / per-agent permissions',
  access: 'MCP / cross-framework access', deployment: 'Hosted / self-hosted',
};
export const sharedMemoryRecords = reviewed.records as GuideRecord[];
const unknownPlan = 'Unknown — feature-specific plan entitlement is not established by this review.';
const unknown = (changed = false): GuideFact => ({ state: 'unknown', display: changed ? 'Unknown — saved evidence changed; recheck required.' : 'Unknown — not stated in reviewed evidence.', plan: unknownPlan, evidence: [] });
const at = (object: unknown, path: string) => path.split('.').reduce<unknown>(
  (value, key) => (value as Record<string, unknown> | null | undefined)?.[key], object);
const validUrl = (value: string) => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
function evidenceFor(claim: GuideClaim, context: Partial<ClaimContext>, now: DateInput, details: EvidenceDetails = {}): GuideEvidence {
  const view = claimPresentation(claim, {...context, now});
  return { ...details, verified_at: claim.verified_at, review_after: claim.review_after ?? null,
    source_url: claim.evidence.url, sources: claim.evidence.sources ?? [], review_state: view.state, review_label: view.label };
}
function factFor(provider: GuideProvider, record: GuideRecord | undefined,
  contexts: ProviderFreshness['contexts'], now: DateInput): GuideFact {
  if (!record) return unknown();
  const evidence: GuideEvidence[] = [];
  if (record.saved_refs) {
    for (const ref of record.saved_refs) {
      const claim = provider.claims?.[ref.field];
      // Exact source value, not a keyword match: any edit needs a new review.
      if (claim?.status !== 'confirmed' || !day(claim.verified_at) || claim.verified_at! > utcDay(now) || !validUrl(claim.evidence?.url) || at(claim, ref.path) !== ref.quote) return unknown(true);
      evidence.push(evidenceFor(claim, contexts[ref.field], now, ref));
    }
    if (!evidence.length) return unknown(true);
  } else {
    if (record.status !== 'confirmed' || !day(record.verified_at) || record.verified_at! > utcDay(now) || !day(record.review_after) || record.review_after! <= record.verified_at! || !validUrl(record.source_url)) return unknown(true);
    evidence.push(evidenceFor({...record, evidence: {url: record.source_url}}, {}, now, { review_method: record.review_method }));
  }
  return { state: 'partial', display: record.display, plan: record.plan, evidence };
}
export function sharedAgentMemoryDataset(providers: readonly GuideProvider[], queue: ReviewQueue = {items: []},
  now: DateInput = new Date(), records: readonly GuideRecord[] = sharedMemoryRecords) {
  const rows = providers.filter(p => (p.category === 'memory' || p.coverage?.categories?.includes('memory')) && !p.coverage?.archived)
    .map(p => {
      const contexts = p.freshness?.contexts ?? sourceContext(p, queue);
      const price = p.claims?.pricing;
      const offer = price?.status === 'confirmed' && day(price.verified_at) && price.verified_at! <= utcDay(now) && validUrl(price.evidence?.url)
        ? { display: price.value, evidence: [evidenceFor(price, contexts.pricing, now)] }
        : {display: 'Unknown — saved provider pricing is not confirmed.', evidence: []};
      return {id: p.id, name: p.name, url: `/p/${p.id}/`, offer,
        facts: Object.fromEntries(Object.keys(sharedMemoryFields).map(field => [field, factFor(p, records.find(r => r.provider === p.id && r.field === field), contexts, now)]))};
    }).sort((a,b) => a.name.localeCompare(b.name, 'en'));
  return {schema_version: 1, ...sharedAgentMemory, status_as_of_build: utcDay(now), fields: sharedMemoryFields, rows};
}
