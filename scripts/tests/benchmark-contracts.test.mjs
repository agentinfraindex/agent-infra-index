import test from 'node:test';
import assert from 'node:assert/strict';
import { publicResult, stopLabels } from '../../site/src/lib/benchmarks.mjs';

test('each public stop reason has a distinct display label', () => {
  const reasons = [
    'cleanup_failed', 'quota_reached', 'credentials_rejected', 'three_consecutive_failures',
    'batch_runtime_limit', 'cloudbrowser_usage_cap', 'cloudbrowser_concurrency_limit',
    'cloudbrowser_usage_unverified', 'cloudbrowser_run_cap',
  ];
  assert.deepEqual(Object.keys(stopLabels).sort(), [...reasons].sort());
  assert.equal(new Set(Object.values(stopLabels)).size, reasons.length);
  for (const reason of reasons) {
    const result = publicResult({ samples: [], stop_reason: reason });
    assert.equal(result.stop_reason, reason);
    assert.match(stopLabels[reason], /^[^_]+$/);
  }
  for (const stop_reason of ['unknown', 'constructor', ['cloudbrowser_run_cap']]) {
    assert.ok(!Object.hasOwn(publicResult({ samples: [], stop_reason }), 'stop_reason'));
  }
});

test('failed samples retain cleanup details without contributing to percentiles', () => {
  const samples = [
    { ok: true, total_ms: 42 },
    { ok: false, stage: 'release', error_kind: 'timeout', cleanup_error_kind: 'timeout', total_ms: 100 },
  ];
  const result = publicResult({ samples });
  assert.deepEqual(result.samples, samples);
  assert.deepEqual(result.summary, { runs: 2, success_rate: 0.5, error_counts: { timeout: 1 },
    total_ms_p50: 42, total_ms_p90: 42 });
});
