import adapters from '../../../harness/providers.json' with { type: 'json' };
import { scheduleFor } from '../../../harness/cadence.mjs';
import { latestProviderSnapshot, snapshotSlug } from './benchmark-snapshots.mjs';
import { providerCard, cardSlug } from './social-cards.mjs';
import { resultBadge } from './badges.mjs';
import { csv } from './csv.mjs';
import { SITE } from './seo.mjs';

export const providerResultsUpdated = '2026-11-23';
export const independence = 'Independently measured, not paid; the vendor had no edit rights.';

// Saved public snapshots are the only admission source. Enrollment, diagnostics
// and future schedule entries must never create a results page.
export function providerResults(slug, snapshots) {
  const snapshot = latestProviderSnapshot(slug, snapshots);
  if (!snapshot) return null;
  const { provider, result, method, week } = snapshot;
  const path = `/p/${slug}/results/`;
  const batchPath = `/benchmarks/results/${snapshotSlug(snapshot)}/`;
  const jsonUrl = `/data/benchmarks/snapshots/${snapshotSlug(snapshot)}.json`;
  const csvUrl = `/data/benchmarks/providers/${slug}.csv`;
  const completed = result.samples.filter(sample => sample.ok).length;
  const recorded = result.samples.length;
  const citation = `Agent Infra Index. ${provider.name} ${result.kind} benchmark, ${week}. Measured ${result.date}; ${completed} of ${recorded} samples completed; method v${method.version}. ${SITE}${batchPath}`;
  const card = providerCard(slug, snapshots);
  const chartUrl = `/images/benchmarks/${cardSlug(card)}.png`;
  const schedule = scheduleFor([provider.id], adapters, { [provider.id]: result.date })[provider.id];
  const weeks = [...new Set(snapshots.filter(s => s.provider.slug === slug).map(s => s.week))].sort().reverse();
  const metrics = Object.keys(result.summary).filter(key => /_ms_p\d+$/.test(key)).sort();
  const summaryCsv = csv(['week', 'provider', 'workload', 'measured_at', 'methodology_version', 'recorded', 'successful', ...metrics, 'error_counts', 'stop_reason', 'snapshot_url'],
    [[week, provider.name, result.kind, result.date, method.version, recorded, completed,
      ...metrics.map(key => result.summary[key]), JSON.stringify(result.summary.error_counts), result.stop_reason ?? '', SITE + jsonUrl]]);
  return { slug, path, url: SITE + path, snapshot, batchPath, jsonUrl, csvUrl, completed, recorded,
    citation, card, chartUrl, schedule, weeks, summaryCsv, badge: resultBadge(slug, snapshots),
    preview: { url: SITE + chartUrl, width: 1200, height: 675, alt: card.alt },
    updated: [providerResultsUpdated, result.date].sort().at(-1) };
}

// Every slug comes from the same snapshots searched by providerResults.
/**
 * @param {readonly import('./types/benchmark.ts').BenchmarkSnapshot[]} snapshots
 * @returns {NonNullable<ReturnType<typeof providerResults>>[]}
 */
export function providerResultsPages(snapshots) {
  return [...new Set(snapshots.map(s => s.provider.slug))].map(slug => providerResults(slug, snapshots))
    .sort((a, b) => a.snapshot.provider.name.localeCompare(b.snapshot.provider.name));
}
