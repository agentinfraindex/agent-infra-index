import { makeSnapshot } from '../../../site/src/lib/benchmark-snapshots.mjs';

// Shared synthetic fixture, constructed only in memory. Never saved as a run.
export function browserUseW48(samples, date = '2026-11-23T06:00:00Z') {
  return makeSnapshot('2026-W48', {
    provider: 'browser-use-cloud', name: 'Browser Use Cloud', slug: 'browser-use-cloud', caveat: 'Synthetic browser session.',
    kind: 'browser', methodology_version: 2, date, samples,
  });
}
export const browserUseSamples = [
  { ok: true, create_ms: 500, total_ms: 1600 },
  { ok: false, stage: 'workload', total_ms: 9000, error_kind: 'reference' },
  { ok: true, create_ms: 700, total_ms: 2000 },
];
