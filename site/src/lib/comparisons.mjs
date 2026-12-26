import { latestProviderSnapshot, snapshotSlug } from './benchmark-snapshots.mjs';
import { providerCard } from './social-cards.mjs';
import { seconds } from './benchmarks.mjs';

const workflows = { sandboxes: 'sandbox', browser: 'browser' };

export function comparisonBatch(provider, snapshots) {
  const snapshot = latestProviderSnapshot(provider.id, snapshots);
  if (!snapshot || snapshot.result.kind !== workflows[provider.category]) return null;
  // Reuse the exact selection, counts, p50 and p90 behind share cards and badges.
  const { data } = providerCard(provider.id, snapshots);
  const timings = snapshot.result.samples.filter(s => s.ok).map(s => s.total_ms).filter(Number.isFinite).sort((a, b) => a - b);
  // Nearest-rank p95, successful samples only. At <=10 timings this is the maximum.
  const p95 = timings.length ? timings[Math.ceil(0.95 * timings.length) - 1] : null;
  return { provider, snapshot, data, p95, timingSamples: timings.length,
    resultUrl: `/benchmarks/results/${snapshotSlug(snapshot)}/`, weekUrl: `/benchmarks/weeks/${snapshot.week}/` };
}

/**
 * @param {readonly import('./types/provider.ts').ProviderRecord[]} providers
 * @param {readonly import('./types/benchmark.ts').BenchmarkSnapshot[]} snapshots
 */
export function comparisonPairs(providers, snapshots) {
  const measured = providers.filter(p => !p.coverage?.archived).map(p => comparisonBatch(p, snapshots)).filter(Boolean)
    .sort((a, b) => a.provider.id.localeCompare(b.provider.id));
  return measured.flatMap((left, i) => measured.slice(i + 1).filter(right => right.provider.category === left.provider.category && right.data.workflow === left.data.workflow)
    .map(right => {
      const slug = `${left.provider.id}-vs-${right.provider.id}`;
      const name = `${left.provider.name} vs ${right.provider.name}`;
      const batches = [left, right];
      const summary = batches.map(b => `${b.provider.name} completed ${b.data.successful} of ${b.data.recorded} samples in ${b.data.week} (measured ${b.data.date.slice(0, 10)}), with a successful-run median total of ${seconds(b.data.median)}`).join('; ') +
        `. These are each provider’s latest saved published ${left.data.workflow} batch${left.data.week !== right.data.week ? ', from different weeks, not a simultaneous test' : 'es'}. Small samples, different default resources and regions, and successful-run timings limit what these results establish; failed and reference-error samples are excluded from timing, total excludes teardown, and costs are unmeasured. These completion counts do not establish provider reliability.`;
      return { slug, name, url: `/compare/${slug}/`, category: left.provider.category, batches, summary,
        title: `${name}: benchmarks & pricing | Agent Infra Index`,
        description: `${name}: ${left.data.week}${left.data.week !== right.data.week ? ` / ${right.data.week}` : ''} saved ${left.data.workflow} benchmarks, sample counts, successful-run p50/p95, dated pricing and free-access limits.` };
    }));
}
