export const examples = { sandboxes: 100, browser: 25 };
export const limits = 'Each row assumes one plan with its full monthly allowance available. One-time credits, proxies, CAPTCHA, storage, egress, other traffic, model calls, creation fees, concurrency charges and tax are excluded. Session rounding and minimum purchases can raise the bill.';

// Rates are per billed hour. Convert included units to their value on this
// plan only. The evidence fragments guard against reusing a calculation
// after the underlying price, plan or allowance changes.
const plans = {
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
    base: 0, rate: 3600 * 0.0000166667, included: 5,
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
    terms: 'Launch · $0 base and $0.10/hour across sessions of up to 15 minutes.',
    evidence: ['Launch · $0/month', '$0.10 on Launch', 'limits sessions to 15 minutes'],
  },
};

export function monthlyPlan(id, claim, category) {
  const { scope } = claim;
  const hour = category === 'browser' ? scope.browser_hour : scope.compute_hour;
  if (hour.startsWith('Unknown')) return { terms: category === 'browser' ? scope.browser_meter : hour };
  const plan = plans[id];
  const saved = [claim.value, ...Object.values(scope)];
  const quotedRate = Number(hour.match(/\$([\d.]+)/)?.[1]);
  if (!plan || quotedRate !== Number(plan.rate.toFixed(4)) || !plan.evidence.every(piece => saved.some(line => String(line).includes(piece)))) {
    return { terms: 'Unknown. The plan calculation needs review.' };
  }
  const { base, rate, included = 0, prepaidOnly = false, terms } = plan;
  return { base, rate, included, prepaidOnly, terms };
}

export function monthlyUsd(plan, hours) {
  if (plan.rate == null || !Number.isFinite(hours) || hours < 0 || hours > 1000000) return null;
  const additional = Math.max(0, hours * plan.rate - plan.included);
  if (plan.prepaidOnly && additional > 0) return null;
  return Math.round((plan.base + additional) * 100 + 1e-8) / 100;
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const displayUsd = value => value === null ? 'Unknown' : dollars.format(value);

export function monthlyExample(provider) {
  const claim = provider.claims.pricing;
  if (claim.status !== 'confirmed' || !claim.verified_at) return {};
  const s = claim.scope;
  const category = s.browser_hour && s.browser_meter && s.browser_plan ? 'browser'
    : s.compute_hour && s.default_size && s.hourly_rates ? 'sandboxes' : null;
  if (!category || !provider.coverage.categories.includes(category)) return {};
  const plan = monthlyPlan(provider.id, claim, category);
  const hours = examples[category];
  return { monthly_example: { category, hours, usd: monthlyUsd(plan, hours), terms: plan.terms,
    verified_at: claim.verified_at, source_url: claim.evidence.url, limits } };
}
