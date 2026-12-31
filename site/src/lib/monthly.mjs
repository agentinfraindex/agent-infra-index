export const examples = { sandboxes: 100, browser: 25 };
export const limits = 'Each row assumes one plan with its full monthly allowance available. One-time credits, proxies, CAPTCHA, storage, egress, other traffic, model calls, creation fees, concurrency charges and tax are excluded. Session rounding and minimum purchases can raise the bill.';

// Rates are per billed hour. Convert included units to their value on this
// plan only. The evidence fragments guard against reusing a calculation
// after the underlying price, plan or allowance changes.
const plans = {
  freestyle: {
    // Both free resource pools cover exactly 50 default VM hours.
    base: 50, rate: 0.26448, included: 50 + 200 * 0.04032 + 400 * 0.0129,
    terms: 'Hobby · $50/month covers $50 of usage after 200 vCPU-hours and 400 GiB-hours each month. At 4 vCPU and 8 GiB, the first 50 hours are free and further hours draw $0.26448 each against the minimum.',
    evidence: ['Hobby costs $50/month with $50 of included usage.', '4 vCPU and 8 GiB.', '$0.04032/vCPU-hour plus $0.0129/GiB-hour', 'Every plan includes 200 vCPU-hours and 400 GiB-hours of RAM per month. Only excess usage counts toward the monthly minimum.'],
  },
  macswarm: {
    base: 99, rate: 0.40, included: 300 * 0.40,
    terms: 'Pro · $99/month includes 300 Pod-hours. Additional time costs $0.40 per Pod-hour. Include the ten billed minutes after the last session.',
    evidence: ['Pro costs $99 a month with 300 Pod-hours included.', '$0.40 per extra Pod-hour on Pro.', 'ten minutes after the last session.'],
  },
  e2b: {
    base: 0, rate: 0.1089,
    terms: 'Hobby · Base template at $0.1089/hour. No base fee.',
    evidence: ['Hobby has no base fee', '$0.1089 for Base'],
  },
  modal: {
    base: 0, rate: 0.0207, included: 30,
    terms: 'Starter · $0 base with $30/month of compute. Default reservation at $0.0207/hour. Bursting costs extra.',
    evidence: ['Starter $0 + compute', '$30/mo included compute', '$0.0207 at the default reservation'],
  },
  heaven: {
    base: 0, rate: 0.0324,
    terms: 'Prepaid pay as you go · $0 base. Default Medium size at $0.0324/hour while running. Paused time and saved storage are free.',
    evidence: ['$0.0324 for the default Medium size', 'Medium, 4 vCPUs and 8 GiB.'],
  },
  boat: {
    base: 20, rate: 0.036, included: 20,
    terms: '$20 plan · $20/month includes $20 of VM time. Default size at $0.036/hour while running. A stopped sandbox costs no machine time.',
    evidence: ['default (4 vCPU, 8 GB, 51 GB disk) $0.036/hour', 'The $20 plan includes $20 of VM time'],
  },
  instabox: {
    base: 20, rate: 0.034, included: 20,
    terms: 'Pro · $20/month includes $20 of monthly credits. Default 4 vCPU / 8 GiB machine at $0.034/hour while running. Paused or stopped machines pay only for disk.',
    evidence: ['$0.034 for the default 4 vCPU / 8 GiB machine', 'Pro $20/month + usage: $20 / month free credits'],
  },
  archil: {
    base: 10, rate: 0.095, included: 10,
    terms: 'Developer · $10 monthly minimum covers $10 of usage. Default sandbox (1 vCPU and 2 GiB) at $0.095/hour while running. Storage is billed separately.',
    evidence: ['$0.095 for the default sandbox (1 vCPU and 2 GiB)', 'Developer monthly minimum $10'],
  },
  beam: {
    base: 20, rate: 0.06, included: 20,
    terms: 'Developer · $20/month includes $20 of usage. 1 vCPU and 1 GiB sandbox on Performance at $0.06/hour while running.',
    evidence: ['$0.06 for 1 vCPU and 1 GiB on Performance', 'Developer $20/month includes $20 of usage every month'],
  },
  luxor: {
    base: 0, rate: 0.1656,
    terms: 'Starter · $0 base, pay as you go. Default session (2 vCPU and 4 GiB) at $0.1656/hour while running. One-time signup credit excluded.',
    evidence: ['$0.1656 for the default session (2 vCPU and 4 GiB)', 'Starter $0, self-serve, pay as you go'],
  },
  blinkvm: {
    base: 0, rate: 0.0576,
    terms: 'Pay as you go · $0 base. Default small-x64 size at $0.0576/hour while running. Paused time pays no compute.',
    evidence: ['Pay as you go $0 a month', '$0.0576 for the default small-x64 size'],
  },
  'testmu-embody': {
    base: 9, rate: 0.18, included: 1000 / 100,
    terms: 'Starter · $9/month with 1,000 credits ($10). Linux desktop at $0.18/hour. Assumes extra credits can be purchased.',
    evidence: ['Starter is $9 a month', 'Starter 1,000 a month', '100 credits cost $1', '$0.18 for the Linux desktop'],
  },
  'pc-place': {
    base: 0, rate: 0.016, cap: { usd: 8, periodHours: 30 * 24 },
    terms: '4 GB example · One PC with 2 vCPU and 30 GB disk costs $0.016 per running hour, capped at $8 per 30 days (720 hours). Paused disk charges count toward the cap but are excluded from this estimate.',
    evidence: [
      'No upfront plan or setup fee.', 'Each PC has its own cap per 30 days.',
      'example PC with 4 GB RAM, 2 vCPU and 30 GB disk.', '$0.016/hour for 4 GB',
      '$8 for 4 GB / 2 vCPUs / 30 GB', 'Paused disk charges count toward the cap.',
    ],
  },
  bitfetcher: {
    base: 0, rate: 0.06,
    terms: 'Pay as you go · $0.06 per billed hour. The $5 minimum credit purchase, traffic and image reCAPTCHA charges are separate from the time estimate.',
    evidence: ['Pay as you go · No subscription. Purchases start at $5 for 10,000 credits.', '2 credits per minute, rounded up with a one-minute minimum', '$0.50 per 1,000 credits'],
  },
  browserbase: {
    base: 20, rate: 0.12, included: 100 * 0.12,
    terms: 'Developer · $20/month includes 100 hours. Additional Regular time costs $0.12/hour.',
    evidence: ['Developer · $20/month', '100 browser hours included', 'Additional Regular time costs $0.12'],
  },
  browserless: {
    base: 25, rate: 120 * 0.002, included: 20000 * 0.002,
    terms: 'Prototyping · $25/month billed annually. Includes 20,000 units at 120 units/hour. Extra units cost $0.002 each.',
    evidence: ['Prototyping · $25/month billed annually', '20,000 units per month', '120 units at 30 seconds', 'Extra units cost $0.002'],
  },
  'browser-use-cloud': {
    base: 0, rate: 0.06,
    terms: 'Pay as you go · $0 base and $0.06/hour. Direct traffic also costs extra.',
    evidence: ['Pay as you go · $0/month', 'Billed by the minute at $0.06 per hour'],
  },
  'cloudflare-browser-rendering': {
    base: 5, rate: 0.09, included: 10 * 0.09,
    terms: 'Workers Paid · $5/month minimum includes 10 hours. Additional time costs $0.09/hour.',
    evidence: ['Workers Paid · $5/month minimum', '10 hours per month included, then $0.09 per hour'],
  },
  hyperbrowser: {
    base: 30, rate: 0.10, included: 30000 / 1000,
    terms: 'Startup · $30/month with 30,000 credits. Standard 4 GiB uses 100 credits/hour ($0.10).',
    evidence: ['Startup · $30/month', '30,000 credits per month', '100 credits per hour at $1 per 1,000 credits'],
  },
  kernel: {
    base: 0, rate: 3600 * 0.0000166667, quotedRate: 0.06, included: 5,
    terms: 'Free · $0 base with $5/month in credits. Active headless time costs about $0.06/hour. Standby is unbilled.',
    evidence: ['Free plus usage · $0/month', '$0.0000166667 headless', 'Monthly credits are $5 on Free'],
  },
  'scrapfly-cloud-browser': {
    base: 30, rate: 0.108, included: 30, prepaidOnly: true,
    terms: 'Discovery · $30/month for 200,000 credits. Time uses 720 credits/hour. Beyond the pool the extra credit price is unknown.',
    evidence: ['Discovery · $30/month', '720 credits', '$30 for 200,000 credits', '$0.108 in prepaid credits'],
  },
  solari: {
    base: 20, rate: 0.10, included: 20,
    terms: 'Starter · $20/month with $20 in credits at $0.10/hour. Beyond 200 hours, buy credits to keep running.',
    evidence: ['Starter · $20/month', 'Starter includes $20 in monthly credits', 'Browser time costs $0.10 per hour'],
  },
  steel: {
    base: 0, rate: 0.10,
    terms: 'Launch · $0 base and $0.10/hour across sessions of up to one hour.',
    evidence: ['Launch · $0/month', '$0.10 on Launch', 'limits sessions to one hour'],
  },
};

export function monthlyPlan(id, claim, category) {
  const { scope } = claim;
  const hour = category === 'browser' ? scope.browser_hour : scope.compute_hour;
  if (hour.startsWith('Unknown')) return { terms: category === 'browser' ? scope.browser_meter : hour };
  const plan = claim.status === 'confirmed' && claim.verified_at && plans[id];
  const saved = [claim.value, ...Object.values(scope)];
  const quotedRate = Number(hour.match(/\$([\d.]+)/)?.[1]);
  if (!plan || quotedRate !== (plan.quotedRate ?? plan.rate) || !plan.evidence.every(piece => saved.some(line => String(line).includes(piece)))) {
    return { terms: 'Unknown. The plan calculation needs review.' };
  }
  const { base, rate, included = 0, prepaidOnly = false, terms, cap } = plan;
  return { base, rate, included, prepaidOnly, terms, cap };
}

export function monthlyUsd(plan, hours) {
  if (plan.rate == null || !Number.isFinite(hours) || hours < 0 || hours > 1000000) return null;
  // A per-machine cap cannot price hours split across multiple machines.
  if (plan.cap && hours > plan.cap.periodHours) return null;
  const additional = Math.max(0, hours * plan.rate - plan.included);
  if (plan.prepaidOnly && additional > 0) return null;
  const total = plan.base + additional;
  return Math.round((plan.cap ? Math.min(total, plan.cap.usd) : total) * 100 + 1e-8) / 100;
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const displayUsd = value => value === null ? 'Unknown' : dollars.format(value);

// A failed review can explain an unknown, but cannot authorize a price.
export function hasSandboxHour(claim) {
  const { compute_hour, default_size, hourly_rates } = claim.scope;
  return Boolean(compute_hour && default_size && hourly_rates &&
    ((claim.status === 'confirmed' && claim.verified_at) ||
      (claim.reviewed_at && compute_hour.startsWith('Unknown'))));
}

export function monthlyExample(provider) {
  const claim = provider.claims.pricing;
  const s = claim.scope;
  const browser = claim.status === 'confirmed' && claim.verified_at && s.browser_hour && s.browser_meter && s.browser_plan;
  const category = browser ? 'browser' : hasSandboxHour(claim) ? 'sandboxes' : null;
  if (!category || !provider.coverage.categories.includes(category)) return {};
  const plan = monthlyPlan(provider.id, claim, category);
  const hours = examples[category];
  return { monthly_example: { category, hours, usd: monthlyUsd(plan, hours), terms: plan.terms,
    verified_at: claim.verified_at, ...(!claim.verified_at && { reviewed_at: claim.reviewed_at }), source_url: claim.evidence.url, limits } };
}
