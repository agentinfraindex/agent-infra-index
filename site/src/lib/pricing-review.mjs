// @ts-check
// Classify individual claims, never providers. Only mark a claim software or
// protocol when the entire claim is about the software/license. Hosted terms,
// quotas, promotions, trials, credits and mixed or unspecified terms stay weekly.
/** @param {{review_basis?: string}} claim */
export function pricingReviewDays(claim) {
  return claim.review_basis === 'software' || claim.review_basis === 'protocol' ? 30 : 7;
}

/** @param {{status: string, verified_at: string | null, review_basis?: string}} claim */
export function pricingDeadline(claim) {
  if (claim.status !== 'confirmed' || !claim.verified_at) return null;
  const date = new Date(claim.verified_at + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== claim.verified_at) return null;
  date.setUTCDate(date.getUTCDate() + pricingReviewDays(claim));
  return date.toISOString().slice(0, 10);
}

/**
 * @param {number} days
 * @param {string | null} due
 * @param {boolean} changed
 */
export function reviewLabel(days, due, changed) {
  const window = days + '-day review';
  if (changed) return window + ' · source changed, due now';
  return window + (due ? ' · due ' + due : ' · awaiting verification');
}
