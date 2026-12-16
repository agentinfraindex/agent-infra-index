import { ACCESS } from './claims.mjs';
import { comparisonPairs } from './comparisons.mjs';
import { loadWeekBenchmarks } from './benchmarks.mjs';
import { savedProviderResult, WEEK_LIMITS } from './alternatives.mjs';

export const pricingUrl = id => `/p/${id}/pricing/`;
export const PRICING_NOTICE = 'Prices are checked periodically. The vendor pricing page is the source of truth for current prices, eligibility and limits.';
export const PRICING_HUB_TITLE = 'Agent infrastructure pricing and free tiers';
export const PRICING_HUB_DESCRIPTION = 'Browse saved free plans, recurring allowances, starter credits, trials and paid access by category, with independent verification dates and vendor pricing sources.';

// Keep distinct verification dates with the visible claims, independently of the title.
export const pricingTitle = provider => `${provider.name} pricing and free tier`;

// Definitions use the existing access vocabulary. Examples are saved scope
// statements, never a new general promise about every provider in that group.
export function accessDefinitions(providers) {
  return Object.entries(ACCESS).filter(([value]) => providers.some(p => p.claims.free_access.value === value))
    .map(([value, access]) => {
      const example = providers.find(p => p.claims.free_access.value === value && p.claims.free_access.scope.included);
      return { value, label: access.label, example: example ? {
        name: example.name, url: pricingUrl(example.id), text: example.claims.free_access.scope.included,
        renewal: example.claims.free_access.scope.renewal ?? null,
      } : null };
    });
}

export function pricingGroups(providers, categories) {
  const listed = providers.filter(p => !p.coverage?.archived);
  return Object.entries(categories).map(([id, category]) => ({ id, ...category,
    providers: listed.filter(p => (p.coverage?.categories ?? [p.category]).includes(id))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  })).filter(group => group.providers.length);
}

export function pricingPages(providers, snapshots, { coverageForWeek = loadWeekBenchmarks, configured } = {}) {
  const listed = providers.filter(p => !p.coverage?.archived);
  const pairs = comparisonPairs(listed, snapshots);
  const week = snapshots.map(s => s.week).sort().at(-1);
  const coverage = week ? coverageForWeek(week) : null;
  return listed.map(provider => ({ provider, url: pricingUrl(provider.id), title: pricingTitle(provider),
    description: `${provider.name} pricing and free tier: saved plan prices, ${ACCESS[provider.claims.free_access.value].label.toLowerCase()}, independent verification dates, scope notes and official vendor evidence.`,
    current: savedProviderResult(provider, snapshots, coverage, configured),
    comparisons: pairs.filter(pair => pair.batches.some(b => b.provider.id === provider.id)),
    limits: WEEK_LIMITS,
  }));
}

// Keep each estimate with the rates, units, source and review date of its pricing claim.
export function sandboxHours(providers) {
  return pricingGroups(providers, { sandboxes: {} })[0]?.providers.flatMap(provider => {
    const { pricing: claim } = provider.claims;
    if (claim.status !== 'confirmed' || !claim.verified_at || !claim.scope.compute_hour ||
        !claim.scope.default_size || !claim.scope.hourly_rates) return [];
    return [{ id: provider.id, name: provider.name, claim, status: provider.freshness.pricing }];
  }) ?? [];
}

// Include explicit unknowns. A flat fee or a task quota alone gives no time rate.
export function browserHours(providers) {
  return pricingGroups(providers, { browser: {} })[0]?.providers.flatMap(provider => {
    const { pricing: claim } = provider.claims;
    const { browser_hour, browser_plan, browser_meter } = claim.scope;
    if (claim.status !== 'confirmed' || !claim.verified_at || !browser_hour || !browser_plan || !browser_meter) return [];
    const planUrl = provider.pricing_url !== claim.evidence.url ? provider.pricing_url
      : claim.evidence.sources?.find(source => source.label === 'Workers subscription minimum')?.url;
    return [{ id: provider.id, name: provider.name, claim, planUrl, status: provider.freshness.pricing }];
  }) ?? [];
}
