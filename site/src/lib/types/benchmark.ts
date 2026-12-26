export type BenchmarkMetric =
  | 'create_ms' | 'total_ms' | 'exec_ms' | 'pip_ms' | 'cpu_ms' | 'io_ms'
  | 'fixture_ms' | 'real_ms' | 'extract_shot_ms';

export type BenchmarkErrorKind =
  | 'harness' | 'auth' | 'quota' | 'vendor_5xx' | 'timeout' | 'validation' | 'reference' | 'other';

export type BenchmarkStopReason =
  | 'cleanup_failed' | 'quota_reached' | 'credentials_rejected' | 'three_consecutive_failures'
  | 'batch_runtime_limit' | 'cloudbrowser_usage_cap' | 'cloudbrowser_concurrency_limit'
  | 'cloudbrowser_usage_unverified' | 'cloudbrowser_run_cap';

// Even a failed release can retain timings from the completed workload.
type SampleMetrics = Partial<Record<BenchmarkMetric | 'fixture_titles' | 'real_titles' | 'http_status', number>>;
export type BenchmarkSample = SampleMetrics & (
  | { ok: true; stage?: never; error?: never; error_kind?: never; cleanup_error?: never; cleanup_error_kind?: never }
  | {
      ok: false;
      stage?: 'create' | 'connect' | 'workload' | 'release';
      error?: string;
      error_kind?: BenchmarkErrorKind;
      cleanup_error?: string;
      cleanup_error_kind?: BenchmarkErrorKind;
    }
);

// A percentile is omitted when no successful sample recorded the metric.
export interface BenchmarkSummary extends Partial<Record<`${BenchmarkMetric}_${'p50' | 'p90'}`, number>> {
  runs: number;
  success_rate: number;
  error_counts: Partial<Record<BenchmarkErrorKind, number>>;
}

export interface BenchmarkResult {
  schema_version: number;
  methodology_version: 1 | 2;
  kind: 'browser' | 'sandbox';
  provider: string;
  date: string;
  requested_runs: number | null;
  run_policy_version?: 'allowances-v1';
  stop_reason?: BenchmarkStopReason;
  min_create_interval_ms?: number;
  samples: BenchmarkSample[];
  summary: BenchmarkSummary;
}

export interface BenchmarkSnapshot {
  schema_version: 1;
  week: string;
  provider: { id: string; name: string; slug: string; caveat: string };
  method: { version: BenchmarkResult['methodology_version']; steps: string[]; limits: string };
  result: BenchmarkResult;
}
