import jobs from '../data/jobs.json' with { type: 'json' };
import { day, utcDay } from './claims.mjs';
import { measurementLimits } from './decisions.mjs';
import { latestProviderSnapshot, snapshotSlug } from './benchmark-snapshots.mjs';

export { jobs };
export const jobsIndexUpdated = '2026-11-20';

export function jobUpdated(job, now = new Date()) {
  if (!day(job.updated) || job.updated > utcDay(now)) {
    throw new Error(`Invalid editorial update date for ${job.id}`);
  }
  return job.updated;
}

function costInputs(example, providers) {
  const { provider: id, reviewed, review_after, ...inputs } = example;
  const provider = providers.find(item => item.id === id);
  if (!provider) return null;
  const claim = provider.claims.pricing;
  const pending = provider.openSourceReviews?.some(item =>
    [claim.evidence.url, inputs.billing_source].includes(item.url) && item.last_seen?.slice(0, 10) >= reviewed);
  return { ...inputs, provider: provider.name, source: claim.evidence.url, verified_at: reviewed, review_after,
    status: pending || !provider.freshness.pricing.current ? 'needs_review' : 'confirmed',
    pricing_review_after: claim.review_after };
}

export function decisionDataset(providers, snapshots) {
  return jobs.map(job => ({
    id: job.id, title: job.title, description: job.description, requirements: job.requirements,
    disqualifiers: job.disqualifiers, limits: job.limits, measurementLimits,
    updated: jobUpdated(job),
    url: `/jobs/${job.id}/`,
    ...(job.evidence_requirements ? { evidenceRequirements: job.evidence_requirements } : {}),
    ...(job.compare_costs ? { compareCosts: true } : {}),
    ...(job.cost_example ? { costExample: costInputs(job.cost_example, providers) } : {}),
    ...(job.additional_cost_examples ? { additionalCostExamples: job.additional_cost_examples.map(example => costInputs(example, providers)) } : {}),
    options: job.options.flatMap(option => {
      const provider = providers.find(p => p.id === option.id);
      if (!provider) return [];
      const guide = provider.claims.agent_instructions;
      const free = provider.claims.free_access;
      const guideSource = [guide.evidence.url, ...(guide.evidence.sources ?? []).map(source => source.url)].includes(option.source);
      // Bind the conditional pick to its reviewed source. A replaced guide cannot silently renew it.
      const reviewedFit = option.reviewed && option.review_after;
      const sourceStatus = guideSource && (reviewedFit ? !provider.openSourceReviews?.some(item => item.url === option.source && item.last_seen?.slice(0, 10) >= option.reviewed) : provider.freshness.guide.current)
        ? 'confirmed' : 'needs_review';
      const snapshot = latestProviderSnapshot(provider.id, snapshots.filter(record => record.result.kind === job.kind));
      const saved = snapshot?.result;
      const p50 = saved?.summary.total_ms_p50;
      return [{
        id: provider.id, name: provider.name, when: option.when,
        guide: { status: sourceStatus, verified_at: option.reviewed ?? guide.verified_at, review_after: option.review_after ?? guide.review_after, url: option.source },
        freeAccess: { status: provider.freshness.free.current ? 'confirmed' : 'needs_review', value: free.value,
          verified_at: free.verified_at, review_after: free.review_after, url: free.evidence.url,
          scope: free.scope, sources: free.evidence.sources ?? [],
          ...(typeof free.scope.condition === 'string' ? { condition: free.scope.condition } : {}) },
        ...(job.include_pricing || job.evidence_requirements?.includes('pricing') ? { pricing: {
          status: provider.freshness.pricing.current ? 'confirmed' : 'needs_review',
          verified_at: provider.claims.pricing.verified_at, review_after: provider.claims.pricing.review_after,
          url: provider.claims.pricing.evidence.url,
          ...(job.include_pricing ? { value: provider.claims.pricing.value, scope: provider.claims.pricing.scope } : {}),
        } } : {}),
        batch: saved ? { week: snapshot.week, date: saved.date, samples: saved.samples.length,
          completed: saved.samples.filter(sample => sample.ok).length, p50: p50 ?? null,
          ...(job.kind === 'sandbox' ? { stages: Object.fromEntries(['create_ms', 'exec_ms'].map(metric => [metric, {
            p50: saved.summary[`${metric}_p50`] ?? null, p90: saved.summary[`${metric}_p90`] ?? null,
          }])) } : {}),
          referenceErrors: saved.summary.error_counts.reference ?? 0,
          method: saved.methodology_version, url: `/benchmarks/results/${snapshotSlug(snapshot)}/` } : null,
      }];
    }),
  }));
}
