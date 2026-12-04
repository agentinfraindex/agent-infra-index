import enrollment from '../../../harness/providers.json' with { type: 'json' };
import { comparisonBatch, comparisonPairs } from './comparisons.mjs';
import { loadWeekBenchmarks, seconds } from './benchmarks.mjs';
import { coverageLabels } from '../../../harness/coverage.mjs';

// Keep the public enrollment state; never expose account/allowance records.
export const alternativesUrl = id => `/p/${id}/alternatives/`;
export const WEEK_LIMITS = 'Compare within a workflow only. Default resources and regions differ; ten samples do not establish a general provider ranking or uptime guarantee. Timing summaries use successful samples only. Each saved batch retains its own method and limits; it does not verify current pricing or account allowances. If a provider has multiple batches, each is listed with its measurement time.';
const memberships = p => p.coverage?.categories ?? [p.category];
export { hasAlternatives, relatedLink } from './catalog.mjs';
const nouns = { sandboxes: 'sandboxes', browser: 'browsers', inbox: 'inbox & email providers', memory: 'memory providers', a2a_hosting_payments: 'agent services', 'agent-ops': 'agent ops providers' };

// Shared by research pages so the saved result and current testing status agree.
export function savedProviderResult(p, snapshots, coverage, configured = enrollment) {
  const batch = comparisonBatch(p, snapshots);
  const paused = coverage?.unmeasured.find(item => item.provider === p.id);
  const held = configured[p.id]?.benchmark_enrollment === 'held';
  return { provider: p, batch,
    result: batch ? `${batch.data.successful} of ${batch.data.recorded} samples completed in ${batch.data.week}. Total p50 ${seconds(batch.data.median)}; p90 ${seconds(batch.data.p90)} (successful samples).` : 'Listed, not yet benchmarked.',
    status: held ? 'Testing held for review.' : paused ? `Testing paused · ${coverage.coverage_week}: ${coverageLabels[paused.reason]}` : null,
  };
}

export function alternativesPages(providers, snapshots, categories, { coverageForWeek = loadWeekBenchmarks, configured = enrollment } = {}) {
  const listed = providers.filter(p => !p.coverage?.archived);
  const pairs = comparisonPairs(listed, snapshots);
  const week = snapshots.map(s => s.week).sort().at(-1) ?? null;
  const coverage = week ? coverageForWeek(week) : null;
  const entry = p => savedProviderResult(p, snapshots, coverage, configured);
  return listed.map(provider => {
    const categoryIds = memberships(provider);
    const categoryNames = categoryIds.map(id => nouns[id] ?? `${categories[id].title.toLowerCase()} providers`).join(' / ');
    const title = `${provider.name} alternatives: other ${categoryNames} for AI agents`;
    const alternatives = listed.filter(p => p.id !== provider.id && memberships(p).some(id => categoryIds.includes(id)))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)).map(p => ({ ...entry(p),
        categories: memberships(p).filter(id => categoryIds.includes(id)),
        comparison: pairs.find(pair => pair.batches.some(b => b.provider.id === provider.id) && pair.batches.some(b => b.provider.id === p.id)) ?? null,
      }));
    return { provider, categories: categoryIds, url: alternativesUrl(provider.id), title,
      description: `${provider.name} alternatives in ${categoryNames}: saved descriptions, dated pricing and free-access claims, published benchmark samples and coverage limits.`,
      alternatives, coverage, current: entry(provider), limits: WEEK_LIMITS };
  });
}
