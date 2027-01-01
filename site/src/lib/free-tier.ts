import { pricingReviewDays, reviewLabel } from './pricing-review.mjs';
import { testSchedule } from './test-schedule.mjs';
import { ACTIVE_CATS, listed } from './data';
import { pricingGroups } from './pricing.mjs';
import type { BenchmarkSchedule, Category, FreeAccessValue, ProviderRecord } from './types';

const labels: Record<FreeAccessValue, string> = {
  free_plan: 'Ongoing free plan', recurring_allowance: 'Recurring allowance',
  intro_credit: 'One-time credit', trial: 'Trial', paid_only: 'Paid access',
  free_beta: 'Free during beta',
  free_software: 'Self-hosted software', free_listing: 'Free listing', unknown: 'Unknown',
};

type PricingGroup = Category & { id: string; providers: ProviderRecord[] };
const groups: PricingGroup[] = pricingGroups(listed, ACTIVE_CATS);
const schedule: Record<string, BenchmarkSchedule> = testSchedule;

export const sheets = groups.map(group => ({
  id: group.id,
  category: group.title,
  offers: group.providers.map(provider => {
    const claim = provider.claims.free_access;
    return {
      ...schedule[provider.id], id: provider.id, name: provider.name, access: labels[claim.value],
      card_required: claim.card_required ?? 'unknown',
      included: claim.sheet_note ?? claim.scope.included ?? claim.scope.eligibility ?? 'Unknown',
      source: claim.evidence.url, checked: claim.reviewed_at ?? claim.verified_at ?? 'unknown',
      review_state: provider.freshness.free.label,
      review_window: reviewLabel(pricingReviewDays(claim), claim.review_after, provider.freshness.contexts.free_access.pending),
    };
  }),
}));
