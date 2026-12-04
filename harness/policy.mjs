const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
export function validInstant(value) {
  if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const millis = value.replace(/\.(\d+)Z$/, (_, fraction) => `.${fraction.padEnd(3, '0').slice(0, 3)}Z`);
  return new Date(value).toISOString().replace('.000Z','Z') === millis.replace('.000Z','Z');
}
export function pauseReason(samples, { elapsedMs = 0, maxBatchMs = 8 * 60000 } = {}) {
  const last = samples.at(-1);
  if (last?.cleanup_error) return 'cleanup_failed';
  if (['auth', 'quota'].includes(last?.error_kind)) return last.error_kind === 'quota' ? 'quota_reached' : 'credentials_rejected';
  if (samples.length >= 3 && samples.slice(-3).every(s => !s.ok)) return 'three_consecutive_failures';
  if (elapsedMs >= maxBatchMs) return 'batch_runtime_limit';
  return null;
}
