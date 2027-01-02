import { pricingReviewDays } from './pricing-review.mjs';
import { claimState } from './claims.mjs';
import { monthlyPlan, monthlyUsd, limits } from './monthly.mjs';
import { pricingGroups } from './pricing.mjs';

const excluded = (exclusion_reason, explanation) => ({ exclusion_reason, explanation });
const changed = excluded('evidence_changed', 'The saved terms need a new calculation.');
const unavailable = {
  overdue: 'Pricing review overdue.',
  unverified: 'Current pricing is unverified.',
  needs_review: 'Pricing changes need review.',
  source_unavailable: 'The pricing source is unavailable.',
};
const point = (mode, usd) => ({ mode, kind: 'point', usd, min_usd: usd, max_usd: usd, source_amount: usd });
const topUp = (credits, usdPerThousand) => ({
  ...point('search', credits * usdPerThousand), kind: 'conditional',
  credits_per_request: credits, source_amount: usdPerThousand,
});
const range = (mode, min, max) => ({
  mode, kind: 'range', min_usd: min * 1000, max_usd: max * 1000, source_amount: [min, max],
});

// Match the reviewed operation and denominator as well as the price.
const search = {
  dataroute: {
    evidence: ['Prepaid packs start at $10', 'USD per call, with a fixed price for each route.', 'Google organic search costs $0.008 per call ($8 per 1,000) for up to 10 results.'],
    plan: 'Prepaid', results_per_request: 10, assumptions: 'Google organic search only, up to 10 results per call. Requires a prepaid pack.',
    prices: [point('search_serp', 8)],
  },
  exa: {
    evidence: ['Developer is pay as you go', 'Search request with up to 10 results', 'Per 1,000 searches, Lite costs $4, Auto $7 and Deep $12.'],
    plan: 'Developer', results_per_request: 10, assumptions: 'Up to 10 results per request.',
    prices: [point('lite', 4), point('auto', 7), point('deep', 12)],
  },
  keenable: {
    evidence: ['Cloud pay as you go', '1 request per search or fetch', '$4 per 1,000 requests.'],
    plan: 'Cloud', assumptions: 'Pay as you go after the allowance. Dedicated capacity excluded.',
    prices: [point('search', 4)],
  },
  linkup: {
    evidence: ['Pay as you go.', 'Fetch or search request', 'Standard Fetch costs $0.001–$0.006 per request. Standard Search costs $0.005–$0.006 and Deep Search costs $0.05–$0.055.'],
    plan: 'Pay as you go', derived: true, source_unit: 'request',
    normalization: 'USD per request × 1,000', assumptions: 'Separate Standard and Deep Search rates.',
    prices: [range('standard', 0.005, 0.006), range('deep', 0.05, 0.055)],
  },
  parallel: {
    evidence: ['Build charges for usage', 'Search request with 10 results', 'Search starts at $1 per 1,000 requests plus'],
    plan: 'Build', results_per_request: 10, assumptions: 'Starting price for 10 results. Extra results cost more.',
    prices: [{ mode: 'search', kind: 'starting_at', min_usd: 1, max_usd: null, source_amount: 1 }],
  },
  'you-com': {
    evidence: ['Pay as you go', 'Search calls', 'Web Search costs $5 per 1,000 calls.'],
    plan: 'Pay as you go', assumptions: 'Web Search calls only.', prices: [point('web', 5)],
  },
  firecrawl: {
    evidence: ['Hobby costs', '1 credit per basic page or 2 per 10 search results', 'Optional Hobby top-ups cost $5 per 1,000 extra credits.'],
    plan: 'Hobby', derived: true, source_unit: '1000_credits', results_per_request: 10,
    normalization: '1,000 × 2 credits × $5 / 1,000 credits',
    assumptions: '1,000 searches with 10 results each use 2,000 credits at $5 per 1,000 Hobby top-up credits. Excludes the subscription and included credits.',
    prices: [topUp(2, 5)],
  },
};
const searchExclusions = {
  tavily: excluded('conversion_unavailable', 'No credit conversion for a search operation.'),
  'jina-reader': excluded('incompatible_unit', 'The price depends on output tokens.'),
  crawl4ai: excluded('operation_mismatch', 'Rates cover page extraction.'),
  'social-fetch': excluded('conversion_unavailable', 'Credit use depends on the endpoint.'),
  dataxapi: excluded('conversion_unavailable', 'The price depends on the endpoint.'),
};

function searchRow(id, scope, issue) {
  const spec = search[id];
  const { entry_plan, billing_unit, usage_rate } = scope;
  const matches = spec && [entry_plan, billing_unit, usage_rate].every((field, i) => field?.startsWith(spec.evidence[i]));
  const failure = issue ?? searchExclusions[id] ?? (matches ? null : changed);
  const base = { operation: 'search', currency: 'USD', unit: '1000_requests', billing_basis: billing_unit,
    results_per_request: null, plan: null, normalization: null, derived: false, source_unit: null, assumptions: null };
  if (failure) return { ...base, ...failure, prices: [{ mode: 'search', kind: 'unknown', min_usd: null, max_usd: null, source_amount: null }] };
  const { evidence, ...rate } = spec;
  return { ...base, normalization: 'Published per 1,000 requests', source_unit: '1000_requests', ...rate };
}

const memory = {
  cognee: ['Standard', 0, 'metered', 'Tokens after initial credit', 'Standard $0/month plus usage after the initial credit.'],
  hindsight: ['Cloud', 0, 'metered', 'Prepaid usage', 'Cloud prepaid usage with no fixed monthly fee.'],
  'upstash-vector': ['Pay as you go', 0, 'metered', 'Requests and storage', 'Pay as you go with no monthly fee or stated bundle.'],
  zilliz: ['Standard Serverless', 0, 'metered', 'Serverless usage', 'Standard Serverless starts at $0/month plus metered usage.'],
  letta: ['Pro', 20, 'subscription', '$20 in credits · 20 agents', 'Pro $20/month includes $20 in credits, 20 agents and 50 MiB per repository.'],
  pinecone: ['Builder', 20, 'subscription', '10 GB · 5M write / 2M read units', 'Builder $20/month includes 10 GB, 5M write units and 2M read units/month.'],
  supermemory: ['Pro', 19, 'subscription', '$20 in credits', 'Pro $19/month includes $20 in credits.'],
  weaviate: ['Flex', 45, 'minimum', 'Vector dimensions and storage', 'Flex $45/month minimum covers vector dimensions and storage.'],
  zep: ['Flex', 125, 'subscription', '50,000 credits', 'Flex $125/month includes 50,000 credits with 30-day rollover.'],
  'vaas-x': ['Personal', 9.99, 'subscription', '3 memories · 50,000 notes · unlimited searches', 'Personal £9.99/month includes 3 memories, 50,000 notes and unlimited searches.'],
};
function memoryRow(id, scope, issue) {
  const { entry_plan, billing_unit, usage_rate } = scope;
  const base = { entry_plan, billing_unit, usage_rate, usage_unit: billing_unit, total_workload_cost_usd: null,
    comparable_on_usd_axis: false, plan: null, currency: null, monthly_fixed_amount: null,
    commitment_kind: null, deployment: null, included_usage_text: null };
  if (issue) return { ...base, ...issue };
  if (!memory[id] && entry_plan?.startsWith('Self-hosted')) return { ...base, deployment: 'self_hosted',
    ...excluded('self_hosted', 'Self-hosted. You supply the infrastructure.') };
  if (!memory[id]) return { ...base, ...excluded(id === 'mem0' ? 'unknown_rate' : 'configuration_required',
    entry_plan || 'No hosted monthly price is available.') };
  const [plan, monthly_fixed_amount, commitment_kind, included_usage_text, evidence] = memory[id];
  if (!entry_plan?.startsWith(evidence) || !billing_unit || !usage_rate) return { ...base, ...changed };
  const gbp = id === 'vaas-x';
  return { ...base, plan, monthly_fixed_amount, commitment_kind, included_usage_text, deployment: 'hosted',
    comparable_on_usd_axis: !gbp, currency: gbp ? 'GBP' : 'USD',
    ...(gbp && excluded('different_currency', 'Personal costs £9.99 per month in GBP.')) };
}

const configurations = {
  'daytona': ['Example · 2 AMD Zen 3 cores and 4 GiB.', null, 4, 'GiB'],
  'northflank-sandboxes': ['Example · nf-compute-100-2, 1 vCPU and 2 GB.', 1, 2, 'GB'],
  'upstash-box': ['Example · Fixed Small, 2 vCPUs and 4 GB.', 2, 4, 'GB'],
  'sandscale': ['Example · 2 vCPUs and 8 GiB on Pro.', 2, 8, 'GiB'],
  'canter': ['Example · 2 vCPUs and 4 GiB, four units.', 2, 4, 'GiB'],
  'uno': ['Example · 1 vCPU and 1 GB, one cloud hour per hour.', 1, 1, 'GB'],
  'phron': ['Example · Standard, 2 vCPUs and 4 GiB.', 2, 4, 'GiB'],
  'sidehop': ['Example · 1 CPU core and 2 GB.', null, 2, 'GB'],
  'simular-box': ['Example · 4 vCPUs and 8 GB.', 4, 8, 'GB'],
  'gpyou': ['2 vCPUs and 4 GiB by default with CLI 0.10.0 or later.', 2, 4, 'GiB'],
  'pc-place': ['Example · 2 vCPUs and 4 GB with 30 GB disk.', 2, 4, 'GB'],
  blinkvm: ['small-x64, 2 vCPUs and 2 GiB.', 2, 2, 'GiB'],
  heaven: ['Medium, 4 vCPUs and 8 GiB.', 4, 8, 'GiB'],
  boat: ['default, 4 vCPU and 8 GB.', 4, 8, 'GB'],
  instabox: ['4 vCPU / 8 GiB', 4, 8, 'GiB'],
  archil: ['1 vCPU and 2 GiB', 1, 2, 'GiB'],
  beam: ['1 vCPU and 1 GiB', 1, 1, 'GiB'],
  luxor: ['2 vCPU, 4096 MB', 2, 4096, 'MB'],
  e2b: ['Base template, 2 vCPUs and 512 MiB.', 2, 512, 'MiB'],
  freestyle: ['4 vCPU and 8 GiB.', 4, 8, 'GiB'],
  macswarm: ['One running Pod, regardless of agent count.', null, null, null],
  modal: ['0.125 physical cores and 128 MiB reserved.', null, 128, 'MiB'],
  'testmu-embody': ['Linux desktop, 2 vCPUs and 4 GB.', 2, 4, 'GB'],
};
export const checkpoints = [25, 100, 150, 200, 300, 400];
function monthlyRow(id, claim, issue, category) {
  const browser = category === 'browser';
  const { browser_hour, browser_plan, browser_meter, compute_hour, default_size, hourly_rates } = claim.scope;
  const hour = browser ? browser_hour : compute_hour;
  const base = { currency: 'USD', plan: null, base_usd: null, rate_usd_per_billed_hour: null,
    included_usage_value_usd: null, included_hours: null, unknown_after_hours: null, prepaid_only: null,
    billing_period: null, terms: null, limits, one_time_credits_applied: false, points: [] };
  if (issue) return { ...base, ...issue };
  if (!hour || (browser ? !browser_plan || !browser_meter : !default_size || !hourly_rates))
    return { ...base, ...excluded('unknown_rate', 'Hourly billing terms are incomplete.') };
  if (hour.startsWith('Unknown')) {
    const explanation = id === 'chrome-devtools-mcp' ? 'You provide the browser runtime. No hosted time rate.'
      : browser ? browser_meter : hour;
    return { ...base, ...excluded('incompatible_unit', explanation) };
  }
  const model = monthlyPlan(id, claim, category);
  if (!Number.isFinite(model.rate) || model.rate <= 0) return { ...base, ...changed };
  const config = {};
  if (!browser) {
    const [configuration, vcpu, memory_quantity, memory_unit] = configurations[id] ?? [];
    if (!configuration) return { ...base, ...excluded('configuration_required', 'No verified configuration for the hourly rate.') };
    if (!default_size.startsWith(configuration)) return { ...base, ...changed };
    Object.assign(config, { configuration, vcpu, memory_quantity, memory_unit,
      comparison_basis: configuration.startsWith('Example ·') ? 'vendor_example_configuration' : 'vendor_default_configuration', resource_equivalent: false });
  }
  const included_hours = model.included / model.rate;
  const samples = [...new Set([0, ...checkpoints, ...(included_hours <= 400 ? [included_hours] : [])])].sort((a, b) => a - b);
  return { ...base, ...config, plan: model.terms.split(' · ')[0], terms: model.terms,
    billing_period: id === 'browserless' ? 'annual' : 'monthly', base_usd: model.base,
    rate_usd_per_billed_hour: model.rate, included_usage_value_usd: model.included, included_hours,
    prepaid_only: model.prepaidOnly, unknown_after_hours: model.prepaidOnly ? included_hours : null,
    points: samples.map(hours => ({ hours, usd: monthlyUsd(model, hours) })),
    ...(id === 'kernel' && { alternative: browser_hour }) };
}

const definitions = {
  'web-data': ['web-data', 'Advertised search rates', 'USD per 1,000 searches on a logarithmic scale. Result counts vary by service.'],
  'memory-entry': ['memory', 'Fixed monthly charge for hosted memory', 'USD per month for the named entry plan. Metered usage can cost extra even when the fixed fee is zero.'],
  'browser-monthly': ['browser', 'Estimated monthly browser costs', 'Billed browser hours per month · USD. Each line uses the full recurring allowance on one plan.'],
  'sandbox-monthly': ['sandboxes', 'Estimated monthly sandbox costs', 'Billed hours per month · USD. Each curve uses the stated configuration. Resources differ across plans.'],
};
export const pricingDatasets = Object.keys(definitions);

export function pricingComparison(id, providers, now = new Date()) {
  const [category, title, summary] = definitions[id];
  const group = pricingGroups(providers, { [category]: {} })[0];
  const rows = (group?.providers ?? []).map(provider => {
    const { id: provider_id, name, claims: { pricing: claim } } = provider;
    const { verified_at, reviewed_at, review_after, evidence, scope } = claim;
    const freshness = provider.freshness?.pricing;
    const source_changed = provider.freshness?.contexts?.pricing.pending ?? false;
    // Keep expired rows countable even if a source also changed. The separate
    // source flag makes the immediate review visible in either case.
    let state = claimState(claim, { now });
    if (state === 'confirmed' && freshness?.current === false)
      state = unavailable[freshness.state] ? freshness.state : 'needs_review';
    const issue = state === 'confirmed' ? null : excluded(state, unavailable[state]);
    const values = category === 'web-data' ? searchRow(provider_id, scope, issue)
      : category === 'memory' ? memoryRow(provider_id, scope, issue) : monthlyRow(provider_id, claim, issue, category);
    return { provider_id, name, review_window_days: pricingReviewDays(claim), source_changed,
      verified_at, reviewed_at: reviewed_at ?? null, review_after, review_state: state, source_url: evidence.url,
      exclusion_reason: null, explanation: null, ...values };
  });
  return { schema_version: 1, id, category, title, summary, json_url: `/data/pricing/${id}.json`,
    ...(id.endsWith('-monthly') && { checkpoints, limits }), rows };
}
