import { loadSnapshots, snapshotSlug } from './benchmark-snapshots.mjs';
import type { BenchmarkSnapshot } from './types';

interface HistoryRow {
  week: string;
  date: string;
  recorded: number;
  successful: number;
  referenceErrors: number;
  otherErrors: number;
  median: number | null;
  p90: number | null;
  weekUrl: string;
  resultUrl: string;
}

interface HistoryGroup {
  kind: BenchmarkSnapshot['result']['kind'];
  version: BenchmarkSnapshot['method']['version'];
  limits: string;
  rows: HistoryRow[];
}

// Immutable published batches only: no raw runs, private history or live calls.
// Preserve revisions separately instead of pooling samples or choosing a winner.
export function providerHistory(slug: string, snapshots: readonly BenchmarkSnapshot[] = loadSnapshots()) {
  const saved = snapshots.filter(snapshot => snapshot.provider.slug === slug);
  const groups = new Map<string, HistoryGroup>();
  for (const snapshot of saved) {
    const { result, method, week } = snapshot;
    const key = `${result.kind}-v${method.version}`;
    if (!groups.has(key)) groups.set(key, { kind: result.kind, version: method.version, limits: method.limits, rows: [] });
    const referenceErrors = result.samples.filter(sample => !sample.ok && sample.error_kind === 'reference').length;
    const successful = result.samples.filter(sample => sample.ok).length;
    groups.get(key)!.rows.push({ week, date: result.date, recorded: result.samples.length, successful, referenceErrors,
      otherErrors: result.samples.length - successful - referenceErrors,
      // Saved summaries already exclude every unsuccessful sample. Do not derive
      // an adjusted provider reliability rate from reference-interrupted runs.
      median: result.summary.total_ms_p50 ?? null, p90: result.summary.total_ms_p90 ?? null,
      weekUrl: `/benchmarks/weeks/${week}/`, resultUrl: `/benchmarks/results/${snapshotSlug(snapshot)}/` });
  }
  return { weeks: new Set(saved.map(snapshot => snapshot.week)).size,
    groups: [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.version - b.version).map(group => ({ ...group,
      rows: group.rows.sort((a, b) => a.week.localeCompare(b.week) || a.date.localeCompare(b.date) || a.resultUrl.localeCompare(b.resultUrl)) })) };
}
