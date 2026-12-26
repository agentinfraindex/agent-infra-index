import { isoWeek } from '../../../harness/common.mjs';
import { loadSnapshots, snapshotSlug } from './benchmark-snapshots.mjs';
import type { BenchmarkSnapshot } from './types';

// Select the latest saved batch in the immediately preceding UTC week, never
// the best outcome or a nonconsecutive measurement. Do not pool revisions.
export function sinceLastWeek(snapshot: BenchmarkSnapshot, snapshots: readonly BenchmarkSnapshot[] = loadSnapshots()) {
  if (snapshot.method.version !== 2) return null;
  const previousDate = new Date(snapshot.result.date);
  previousDate.setUTCDate(previousDate.getUTCDate() - 7);
  const previousWeek = isoWeek(previousDate);
  const previous = snapshots.filter(s => s.week === previousWeek && s.provider.id === snapshot.provider.id)
    .sort((a, b) => b.result.date.localeCompare(a.result.date) || snapshotSlug(b).localeCompare(snapshotSlug(a)))[0];
  if (!previous || previous.method.version !== snapshot.method.version || previous.result.kind !== snapshot.result.kind) return null;
  const counts = (s: BenchmarkSnapshot) => ({ recorded: s.result.samples.length, completed: s.result.samples.filter(r => r.ok).length,
    referenceErrors: s.result.samples.filter(r => !r.ok && r.error_kind === 'reference').length });
  const before = counts(previous), after = counts(snapshot);
  // Weekly deltas need full ten-sample batches and finite successful timings.
  const metrics = ['total_ms_p50', 'total_ms_p90'] as const;
  if (before.recorded !== 10 || after.recorded !== 10 || !before.completed || !after.completed
      || !metrics.every(key => [previous, snapshot].every(s => Number.isFinite(s.result.summary[key]) && s.result.summary[key]! >= 0))) return null;
  return { previousWeek, week: snapshot.week, previousUrl: `/benchmarks/results/${snapshotSlug(previous)}/`,
    currentUrl: `/benchmarks/results/${snapshotSlug(snapshot)}/`, version: snapshot.method.version, before, after,
    metrics: metrics.map(key => ({ label: key === 'total_ms_p50' ? 'Total p50' : 'p90',
      before: previous.result.summary[key]!, after: snapshot.result.summary[key]!,
      delta: snapshot.result.summary[key]! - previous.result.summary[key]! })) };
}

export function signedSeconds(value: number) {
  const rounded = (Math.abs(value) / 1000).toFixed(2);
  return `${Number(rounded) === 0 ? '' : value < 0 ? '−' : '+'}${rounded} s`;
}
