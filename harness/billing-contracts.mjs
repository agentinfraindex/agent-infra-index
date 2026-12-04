import { createHash } from 'node:crypto';
// The adapter and account observer share this versioned workload ceiling.
export const browserlessContract = Object.freeze({ version: 1, endpoint: 'wss://production-sfo.browserless.io', timeout_ms: 120000, billing_increment_ms: 30000, buffer_units: 1, proxy: false, captcha: false });
export const browserUseContract = Object.freeze({
  version: 1,
  endpoint: 'https://api.browser-use.com/api/v4',
  timeout_minutes: 5,
  ready_timeout_ms: 30000,
  ready_poll_ms: 250,
  proxyCountryCode: 'us',
  solveCaptchas: false,
  enableRecording: false,
  browser_usd_per_hour: 0.06,
  billing_increment_minutes: 1,
  managed_proxy_usd_per_gb: 5,
  network_buffer_mib: 75,
  reserve_usd_per_sample: 0.40,
  gifted_credit_ceiling_usd: 25,
  gifted_credit_period_id: 'browser-use-cloud-gift-2026-11-20',
  concurrent_session_limit: 10,
  no_card_observed_at: '2026-11-20T23:24:31Z',
  no_card_valid_until: '2026-11-27T23:24:31Z',
});
export function billingFingerprint(provider) {
  const contract = provider === 'browserless' ? browserlessContract
    : provider === 'browser-use-cloud' ? browserUseContract : null;
  return contract ? createHash('sha256').update(JSON.stringify(contract)).digest('hex') : null;
}
