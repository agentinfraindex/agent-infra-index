import { isoWeek } from './common.mjs';
import { validInstant } from './policy.mjs';
const PUBLIC_REASON = {
  workload_review_required: 'budget_review', unknown_allowance: 'budget_review', stale_allowance: 'budget_review', cash_charging_not_disabled: 'budget_review',
  allowance_exhausted: 'allowance_limit', insufficient_allowance: 'allowance_limit',
  provider_paused: 'maintenance_review', provider_paused_after_failure: 'maintenance_review',
  credentials_not_configured: 'maintenance_review', cloudbrowser_usage_unverified: 'budget_review',
  cloudbrowser_usage_cap: 'allowance_limit', cloudbrowser_concurrency_limit: 'maintenance_review',
};
export const coverageLabels = {
  budget_review: 'Allowance verification pending.', allowance_limit: 'Testing paused at our allowance limit.',
  maintenance_review: 'Testing paused for an account or cleanup review.', not_recorded: 'No measurement recorded.',
};
export function providersForWeek(known, week) {
  return Object.fromEntries(Object.entries(known).filter(([, info]) => info.benchmark_enrollment !== 'held'
    && (!info.first_week || info.first_week <= week)));
}
export function validateCoverage(records, known, now = new Date()) {
  const weeks = new Set();
  for (const r of records) {
    const enrolled = providersForWeek(known, r?.week);
    if (r?.schema_version !== 1 || !/^\d{4}-W\d{2}$/.test(r.week) || weeks.has(r.week) || !validInstant(r.checked_at) || isoWeek(new Date(r.checked_at)) !== r.week || Date.parse(r.checked_at) > +new Date(now) + 300000 || r.requested_runs !== 10 || !Array.isArray(r.providers) || r.providers.length !== Object.keys(enrolled).length) throw new Error('Invalid weekly coverage record');
    weeks.add(r.week);
    const ids = new Set();
    for (const p of r.providers) {
      if (!enrolled[p.id] || ids.has(p.id) || !['reserved', 'paused', 'not_due'].includes(p.disposition) || (p.disposition === 'paused' && !PUBLIC_REASON[p.reason]) || (p.disposition !== 'paused' && p.reason !== null)) throw new Error('Invalid weekly provider coverage');
      ids.add(p.id);
    }
  }
  return records;
}
export function coverageState(latest, records, known, now = new Date()) {
  const relevant = validateCoverage(records, known, now).filter(r => r.week >= latest.week).sort((a, b) => b.week.localeCompare(a.week))[0];
  const week = relevant?.week ?? latest.week;
  const measured = week === latest.week ? latest.results : [];
  const measuredIds = new Set(measured.map(r => r.provider));
  // Publish only allowlisted reasons; never account balances, flags, evidence or IDs.
  const unmeasured = Object.entries(providersForWeek(known, week)).filter(([id]) => !measuredIds.has(id) && !relevant?.providers.some(p => p.id === id && p.disposition === 'not_due')).map(([id, info]) => {
    const item = relevant?.providers.find(p => p.id === id);
    return { provider: id, name: info.name, slug: info.slug, kind: info.kind, week,
      reason: item?.disposition === 'paused' ? PUBLIC_REASON[item.reason] : 'not_recorded' };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const ready = measured.every(r => r.methodology_version === 2 && r.recorded > 0 && r.recorded <= 10 && (r.requested_runs === 10 || (r.requested_runs === null && r.recorded === 10))) && unmeasured.every(p => p.reason !== 'not_recorded');
  return { coverage_week: week, coverage_checked_at: relevant?.checked_at ?? latest.date,
    coverage_measured: measured.length, unmeasured, publication_ready: ready };
}
