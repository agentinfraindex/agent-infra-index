import reviewed from '../data/sandbox-secrets-claims.json' with { type: 'json' };
import { claimPresentation, day, sourceContext, utcDay } from './claims.mjs';
import type { ClaimContext, DateInput, ProviderFreshness, ReviewQueue } from './types';
import type { EvidenceDetails, GuideClaim, GuideEvidence, GuideFact, GuideProvider, GuideRecord } from './types/guide';

export const sandboxSecrets = {
  id: 'sandbox-secrets', title: 'Keeping API keys safe inside agent sandboxes',
  url: '/guides/sandbox-secrets/', updated: '2026-12-02',
  source_url: 'https://agentinfraindex.com/data/sandbox-secrets.json',
  description: 'Compare secret injection, keeping keys outside the sandbox, egress controls, isolation, image pinning and audit logs across listed sandboxes, with dated claims and unknowns.',
  limits: 'Saved, independently dated public claims only. We have not tested any provider’s security, credential leakage, network enforcement, isolation, image integrity or audit completeness. Unknown means unstated in this bounded review, not unsupported by the provider. A guide update does not renew a claim or establish plan entitlement. No security verdicts or provider ranking.',
  keywords: ['keep API keys out of my agent sandbox', 'sandbox secrets', 'sandbox credentials', 'keeping API keys safe inside agent sandboxes', 'credential brokering', 'sandbox secret injection'],
};
export const sandboxSecretsFields = {
  injection: 'How secrets are supplied', outside: 'Keeping keys outside', egress: 'Network egress controls',
  isolation: 'Isolation model', images: 'Image provenance / pinning', audit: 'Audit logs',
};
export const sandboxSecretsRecords = reviewed.records as GuideRecord[];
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
    evidence.push(evidenceFor({...record, evidence: {url: record.source_url, sources: record.sources ?? []}}, {}, now, { review_method: record.review_method }));
  }
  return { state: 'partial', display: record.display, plan: record.plan, evidence };
}
export function sandboxSecretsDataset(providers: readonly GuideProvider[], queue: ReviewQueue = {items: []},
  now: DateInput = new Date(), records: readonly GuideRecord[] = sandboxSecretsRecords) {
  const rows = providers.filter(p => (p.category === 'sandboxes' || p.coverage?.categories?.includes('sandboxes')) && !p.coverage?.archived)
    .map(p => {
      const contexts = p.freshness?.contexts ?? sourceContext(p, queue);
      const price = p.claims?.pricing;
      const offer = price?.status === 'confirmed' && day(price.verified_at) && price.verified_at! <= utcDay(now) && validUrl(price.evidence?.url)
        ? { display: price.value, evidence: [evidenceFor(price, contexts.pricing, now)] }
        : {display: 'Unknown — saved provider pricing is not confirmed.', evidence: []};
      return {id: p.id, name: p.name, url: `/p/${p.id}/`, offer,
        facts: Object.fromEntries(Object.keys(sandboxSecretsFields).map(field => [field, factFor(p, records.find(r => r.provider === p.id && r.field === field), contexts, now)]))};
    }).sort((a,b) => a.name.localeCompare(b.name, 'en'));
  return {schema_version: 1, ...sandboxSecrets, status_as_of_build: utcDay(now), fields: sandboxSecretsFields, rows};
}
