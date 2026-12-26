// Fields read from published snapshots by history and weekly comparisons.
export interface BenchmarkSnapshot {
  week: string;
  provider: { id: string; slug: string };
  method: { version: 1 | 2; limits: string };
  result: {
    kind: 'browser' | 'sandbox';
    date: string;
    samples: { ok: boolean; error_kind?: string }[];
    // Summaries omit timings when no successful sample recorded them.
    summary: { total_ms_p50?: number; total_ms_p90?: number };
  };
}
