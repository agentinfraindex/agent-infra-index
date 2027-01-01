// @ts-check
import { pricingDeadline } from './pricing-review.mjs';
// Shared by builds, scheduled audits, and the browser. No network or model calls.
/** @import { ClaimContext, ClaimKey, ClaimOptions, ClaimPresentation, ClaimReviewState, ClaimWindow, DateInput, FreeAccessValue, ProviderFreshness, ReviewQueue } from './types/claims.ts' */
/** @import { Provider, ProviderInput, ProviderList } from './types/provider.ts' */

/** @satisfies {Record<FreeAccessValue, { label: string, ongoing: boolean | null }>} */
export const ACCESS = {
  free_plan: { label: 'Free plan', ongoing: true },
  recurring_allowance: { label: 'Free allowance', ongoing: true },
  intro_credit: { label: 'Starter credit', ongoing: false },
  trial: { label: 'Trial only', ongoing: false },
  free_beta: { label: 'Free during beta', ongoing: false },
  paid_only: { label: 'Paid access', ongoing: false },
  free_software: { label: 'Free software', ongoing: false },
  free_listing: { label: 'Free listing', ongoing: false },
  unknown: { label: 'Check eligibility', ongoing: null },
};
/**
 * @param {FreeAccessValue} value
 * @param {boolean} known
 */
export function accessGroup(value, known) {
  if (!known || value === 'unknown') return 'unverified';
  if (['free_plan', 'recurring_allowance'].includes(value)) return 'ongoing';
  if (['trial', 'intro_credit', 'free_beta'].includes(value)) return 'trial_credit';
  if (value === 'paid_only') return 'paid';
  return 'software_listing';
}
/** @type {ClaimKey[]} */
export const CLAIM_FIELDS = ['pricing', 'free_access', 'agent_instructions', 'description'];
const STATUSES = new Set(['confirmed', 'unverified', 'needs_review']);
const REVIEW_KINDS = new Set(['source_change', 'source_unavailable', 'claim_review']);
/** @param {unknown} value */
export function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? value : null;
}
/** @param {DateInput} [now] */
export function utcDay(now = new Date()) { return new Date(now).toISOString().slice(0, 10); }
/** @param {unknown} value */
export function formatDay(value) {
  return day(value) ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null;
}
/** @param {string} value */
function officialUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash; } catch { return false; }
}
/**
 * @param {ProviderInput[]} providers
 * @param {DateInput} [now]
 * @returns {ProviderList}
 */
export function validateProviders(providers, now = new Date()) {
  const ids = new Set();
  for (const p of providers) {
    if (typeof p.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) || ids.has(p.id)) throw new Error(`Missing or duplicate provider id: ${p.id}`);
    ids.add(p.id);
    if (typeof p.name !== 'string' || !p.name.trim()) throw new Error(`Invalid provider name: ${p.id}`);
    if (typeof p.homepage !== 'string' || !officialUrl(p.homepage)) throw new Error(`Invalid provider homepage: ${p.id}`);
    for (const field of CLAIM_FIELDS) {
      const c = p.claims?.[field];
      if (!c || !STATUSES.has(c.status) || !officialUrl(c.evidence?.url) || typeof c.evidence?.note !== 'string' || !c.evidence.note.trim() || !c.scope || typeof c.scope !== 'object' || Array.isArray(c.scope)) throw new Error(`Invalid ${p.id}.${field} claim or evidence`);
      if (c.evidence.sources !== undefined && (!Array.isArray(c.evidence.sources) || c.evidence.sources.length < 1 || c.evidence.sources.length > 4 || c.evidence.sources.some(source => !source || !officialUrl(source.url) || typeof source.label !== 'string' || !source.label.trim()))) throw new Error(`Invalid supporting sources: ${p.id}.${field}`);
      if (field === 'free_access' && (typeof c.value !== 'string' || !Object.hasOwn(ACCESS, c.value))) throw new Error(`Unknown access type: ${p.id}`);
      if (c.reviewed_at != null && !day(c.reviewed_at)) throw new Error(`Invalid reviewed_at: ${p.id}.${field}`);
      // The published free-access data also uses a three-way card requirement.
      if (c.card_required != null && typeof c.card_required !== 'boolean' &&
          !(field === 'free_access' && ['yes', 'no', 'unknown'].includes(c.card_required))) {
        throw new Error(`Invalid card_required: ${p.id}.${field}`);
      }
      if (field === 'agent_instructions' && (typeof c.value !== 'string' || !c.value.trim() || !Array.isArray(c.evidence.sources) || c.evidence.sources.length < 1 || c.evidence.sources.length > 2 || !c.evidence.sources.some(source => source.url === c.evidence.url) || c.evidence.sources.some(source => !officialUrl(source.url) || typeof source.label !== 'string'))) throw new Error(`Invalid agent instructions: ${p.id}`);
      if (field === 'description' && (typeof c.value !== 'string' || c.value !== c.value.trim() || c.value.length > 180 || c.value.split(/\s+/).length < 8 || /[\r\n<>]/.test(c.value) || !/[.!?]$/.test(c.value))) throw new Error(`Invalid brief description: ${p.id}`);
      if (field === 'pricing' && !(c.value === null || (typeof c.value === 'string' && c.value.trim()))) throw new Error(`Invalid pricing value: ${p.id}`);
      if ((c.verified_at !== null && !day(c.verified_at)) || (c.review_after !== null && !day(c.review_after))) throw new Error(`Invalid claim date: ${p.id}.${field}`);
      if ((c.status === 'confirmed' && (!day(c.verified_at) || !day(c.review_after) || c.value === null || (field === 'free_access' && c.value === 'unknown'))) || (c.review_after && (!c.verified_at || c.review_after <= c.verified_at))) throw new Error(`Invalid verification window: ${p.id}.${field}`);
      if (c.review_basis !== undefined) {
        if (!['pricing', 'free_access'].includes(field) || !['software', 'protocol'].includes(c.review_basis)
            || (field === 'free_access' && c.value !== 'free_software')
            || (c.status === 'confirmed' && c.review_after !== pricingDeadline(c))) {
          throw new Error(`Invalid pricing review basis or deadline: ${p.id}.${field}`);
        }
      }
      if (c.verified_at && c.verified_at > utcDay(now)) throw new Error(`Future verification date: ${p.id}.${field}`);
    }
  }
  return /** @type {ProviderList} */ (providers);
}
/**
 * @param {ClaimWindow} claim
 * @param {ClaimOptions} [options]
 * @returns {ClaimReviewState}
 */
export function claimState(claim, { now = new Date(), pending = false, unavailable = false } = {}) {
  const today = utcDay(now);
  if (!claim.verified_at || !day(claim.verified_at) || claim.verified_at > today || claim.status === 'unverified') return 'unverified';
  if (claim.status === 'needs_review' || pending) return 'needs_review';
  if (!day(claim.review_after) || today >= /** @type {string} */ (claim.review_after)) return 'overdue';
  if (unavailable) return 'source_unavailable';
  return 'confirmed';
}
/**
 * @param {ClaimWindow} claim
 * @param {ClaimOptions} [options]
 * @returns {ClaimPresentation}
 */
export function claimPresentation(claim, options = {}) {
  const state = claimState(claim, options);
  const date = formatDay(claim.verified_at);
  const labels = { confirmed: 'Source confirmed', unverified: 'Needs verification', needs_review: 'Update to review', overdue: 'Recheck due', source_unavailable: 'Source unavailable' };
  return { state, current: state === 'confirmed', label: labels[state], date,
    detail: date ? `Confirmed ${date}` : 'Not independently confirmed' };
}
/**
 * @param {Provider} provider
 * @param {ReviewQueue} [queue]
 */
export function sourceContext(provider, queue = { items: [] }) {
  const context = /** @type {Record<ClaimKey, ClaimContext>} */ ({});
  for (const field of CLAIM_FIELDS) {
    const items = queue.items.filter(item => item.status === 'open' && item.provider_id === provider.id && REVIEW_KINDS.has(item.kind) && [provider.claims[field].evidence.url, ...(provider.claims[field].evidence.sources ?? []).map(source => source.url)].includes(item.url));
    context[field] = { pending: items.some(i => i.kind === 'source_change'), unavailable: items.some(i => i.kind === 'source_unavailable') };
  }
  return context;
}
/**
 * @param {Provider} provider
 * @param {ReviewQueue} [queue]
 * @param {DateInput} [now]
 * @returns {ProviderFreshness}
 */
export function providerClaims(provider, queue, now = new Date()) {
  const contexts = sourceContext(provider, queue);
  const pricing = claimPresentation(provider.claims.pricing, { ...contexts.pricing, now });
  const free = claimPresentation(provider.claims.free_access, { ...contexts.free_access, now });
  const guide = claimPresentation(provider.claims.agent_instructions, { ...contexts.agent_instructions, now });
  const description = claimPresentation(provider.claims.description, { ...contexts.description, now });
  return { pricing, free, guide, description, contexts, access: { ...ACCESS[provider.claims.free_access.value], known: free.current && provider.claims.free_access.value !== 'unknown' } };
}
/**
 * @param {ProviderList} providers
 * @param {ReviewQueue} queue
 * @param {DateInput} [now]
 */
export function reconcileClaimReviews(providers, queue, now = new Date()) {
  const timestamp = new Date(now).toISOString();
  const byId = new Map(queue.items.map(item => [item.id, item]));
  for (const p of providers) {
    const contexts = sourceContext(p, queue);
    for (const field of CLAIM_FIELDS) {
      const c = p.claims[field];
      // Keep pricing reviews open while primary or supporting evidence has changed.
      const pending = (field === 'pricing' || field === 'free_access') && contexts[field].pending;
      const state = claimState(c, { now, pending });
      const id = `${p.id}:${field}:verification`;
      const previous = byId.get(id);
      if (state !== 'confirmed') byId.set(id, { ...previous, id, kind: 'claim_review', provider_id: p.id, provider: p.name, field, url: c.evidence.url, status: 'open', reason: state, first_seen: previous?.first_seen ?? timestamp, last_seen: timestamp, resolved_at: null });
      else if (previous?.status === 'open') byId.set(id, { ...previous, status: 'resolved', resolved_at: timestamp, resolution: 'Claim is within its verification window.' });
    }
  }
  return { schema_version: 1, items: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}
