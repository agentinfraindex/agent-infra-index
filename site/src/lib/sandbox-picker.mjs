import { claimPresentation, sourceContext, utcDay } from './claims.mjs';

export const sandboxPicker = {
  id: 'sandbox-picker',
  title: 'Agent sandbox picker',
  url: '/sandboxes/picker/',
  source_url: 'https://agentinfraindex.com/data/sandbox-picker.json',
  description: 'Filter listed agent sandboxes by saved free-access terms, persistence, GPU mentions, concurrency caps and dated measurements, with every unknown left unknown.',
};

export const facetNames = ['free_access', 'pricing', 'concurrency', 'gpu', 'persistence', 'interfaces', 'self_host'];
export const unknownFacet = Object.freeze({ state: 'unknown', detail: 'Not stated in saved sources', evidence: null });
export const estimatorExcludes = 'Excludes plan base fees, included monthly allowances or credits (not subtracted), creation fees, network, storage, snapshots, taxes and regional differences.';
export const pickerLimits = 'Saved public claims only. Every concurrency detail retains the vendor tier wording saved with its claim; a free, trial or paid-tier cap is not a tested capacity or creation rate. Small samples; default resources and regions differ; timing percentiles use successful samples only; total excludes teardown; costs are not measured. List-price estimates are not bills or capacity promises.';

const knownFacets = {
  e2b: {
    persistence: ['yes', 'Run AI-generated code in cloud sandboxes with file access and pause-and-resume support.', 'description'],
    interfaces: ['yes', 'Choose the core SDK for shell commands and files, or the Code Interpreter SDK when stateful code execution is needed; follow the current quickstart for the selected SDK.', 'agent_instructions'],
  },
  daytona: {
    gpu: ['partial', 'Billing documentation says free credits are not available for GPU sandboxes.', 'free_access'],
    interfaces: ['yes', 'The overview describes a dedicated filesystem and network stack plus process/code execution, with SDK, API and CLI control.', 'description'],
  },
  modal: {
    gpu: ['yes', 'Run Python workloads, GPU jobs, and code-execution sandboxes on managed cloud compute.', 'description'],
    interfaces: ['yes', 'Getting Started describes SDK and CLI installation and modal setup authentication.', 'agent_instructions'],
  },
  'vercel-sandbox': {
    concurrency: ['yes', 'Concurrent sandboxes by plan: Hobby 10; Pro 10,000; Enterprise 10,000.', 'free_access', 'Hobby / Pro / Enterprise'],
    persistence: ['yes', 'Sandboxes automatically stop after 5 minutes by default. They are also persistent by default', 'agent_instructions'],
    interfaces: ['yes', 'JS SDK Reference Python SDK Reference CLI Reference', 'agent_instructions'],
  },
  'cloudflare-sandbox': {
    persistence: ['partial', 'Understand what keeps a Linux sandbox running, what stops it, and which files a snapshot brings back.', 'agent_instructions'],
    interfaces: ['yes', 'Use the Durable Object container API for start() and exec()', 'agent_instructions'],
  },
  runloop: {
    concurrency: ['yes', 'Trial sandbox limits (lifted on upgrade): 3 Running Devboxes / 5 blueprints / 10 snapshots / 3 objects', 'free_access', 'Trial'],
    persistence: ['yes', 'Give software-engineering agents development sandboxes with reusable templates and saved snapshots.', 'description'],
    interfaces: ['yes', "Integration is straightforward through Runloop's Python and TypeScript SDKs and REST API.", 'pricing'],
    self_host: ['yes', 'Deploy Runloop infrastructure directly into your own cloud account', 'pricing'],
  },
  'codesandbox-sdk': {
    persistence: ['yes', 'Create development sandboxes from code, with Docker support and snapshots you can restore or clone.', 'description'],
    interfaces: ['yes', 'It documents the @codesandbox/sdk package, the server-side CSB_API_KEY environment variable, and a create → connect → command workflow.', 'agent_instructions'],
  },
  blaxel: {
    concurrency: ['yes', 'Grow to 100,000+ concurrent sandboxes with tier-based quotas.', 'pricing', 'Tier-based quotas'],
    persistence: ['yes', 'Run agent code in cloud sandboxes that pause on standby and resume when needed.', 'description'],
    interfaces: ['yes', 'Python, TypeScript, and Go SDKs for Blaxel.', 'pricing'],
    self_host: ['partial', 'Bring your own compute', 'pricing'],
  },
  'northflank-sandboxes': {
    gpu: ['yes', 'GPU sandboxes provide GPU acceleration on Northflank cloud.', 'pricing'],
    persistence: ['partial', 'Pausing stops compute billing and ends any running processes and terminal sessions. Configuration is kept, and data on an attached volume survives.', 'agent_instructions'],
    interfaces: ['yes', 'You create them, run commands, access files, and destroy them programmatically with the JavaScript or Python SDK.', 'agent_instructions'],
    self_host: ['yes', 'Run sandboxes on your own AWS, GCP, Azure, or other cloud infrastructure.', 'pricing'],
  },
  'digitalocean-harness-runtime': {
    persistence: ['partial', 'Session storage, snapshots/checkpoints and custom templates $0.05/GiB-month; public internet egress $0.01/GiB. Action Gateway and model inference have separate rates; neither is included in this sandbox scope.', 'pricing'],
    interfaces: ['yes', 'You can create a sandbox without a harness using doctl or the API.', 'agent_instructions'],
  },
  sandbox0: {
    concurrency: ['yes', 'Active sandboxes 20 running at once Per team Paused sandboxes do not consume active capacity.', 'pricing', 'Default PAYG per team'],
    persistence: ['yes', 'Run long-lived AI agents in isolated cloud computers with a persistent, growth-enabled writable RootFS and pause/resume compute.', 'description'],
    interfaces: ['yes', 'Go Python TypeScript', 'agent_instructions'],
    self_host: ['no', 'Sandbox0 Cloud is the supported service. Self-hosting is no longer supported. Bring Your Own Cloud (BYOC) is planned and is not available yet.', 'agent_instructions'],
  },
  sandbase: {
    interfaces: ['yes', 'E2B JavaScript and Python SDK 2.51.0', 'agent_instructions'],
  },
  'upstash-box': {
    concurrency: ['yes', 'Free plan limits: Concurrent boxes 10; CPU hours per month 5.', 'free_access', 'Free'],
    persistence: ['yes', 'A paused box releases its compute but keeps its files.', 'free_access'],
    interfaces: ['yes', 'The code snippets in this article are written in TypeScript, and require Node.js 18 or above.', 'free_access'],
  },
  freestyle: {
    concurrency: ['yes', 'Concurrent VMs on the Free plan: Up to 10.', 'free_access', 'Free'],
    persistence: ['yes', 'Persistent VMs keep their disk once stopped, so they can start again.', 'free_access'],
  },
  tensorlake: {
    concurrency: ['yes', '1 sandbox at a time', 'free_access', 'Free'],
    gpu: ['partial', 'Dedicated GPU capacity, ready when your workloads need it. Billed per hour on its own invoice, separate from sandbox usage.', 'pricing'],
    persistence: ['partial', 'Up to 16 vCPU · 64 GB RAM · 100 GB disk · snapshot + resume', 'pricing'],
  },
  'fly-sprites': {
    concurrency: ['yes', 'Hero allows 100 concurrently running sprites and 100 warm sprites; cold sprites are unlimited, and higher tiers raise those ceilings.', 'pricing', 'Hero'],
    persistence: ['yes', 'A real disk that survives sleep. Install once and it is there every run.', 'pricing'],
    interfaces: ['yes', 'CLI Rest API Javascript Go Elixir Python', 'pricing'],
  },
};

// These are transcription maps, not derived product capabilities. Every rate and
// billing basis is revalidated against its named saved pricing claim at build time.
const rateSpecs = {
  blaxel: { cpu: 0, memory: 0.0000115 * 3600, memory_unit: 'GB-hour', mode: 'active_memory',
    quote: 'Active sandbox compute $0.0000115 per allocated GB RAM-second; suspended time has no compute charge.',
    basis: 'Active sandbox compute $0.0000115 per allocated GB RAM-second; suspended time has no compute charge.' },
  'cloudflare-sandbox': { cpu: 0.000020 * 3600, memory: 0.0000025 * 3600, memory_unit: 'GiB-hour', mode: 'active_cpu',
    quote: 'Memory $0.0000025/GiB-second; active CPU $0.000020/vCPU-second; disk $0.00000007/GB-second. Network, Workers, Durable Objects and logs can add charges. Snapshots are free during public beta only.',
    basis: 'Memory $0.0000025/GiB-second; active CPU $0.000020/vCPU-second; disk $0.00000007/GB-second. Network, Workers, Durable Objects and logs can add charges. Snapshots are free during public beta only.' },
  daytona: { cpu: 0.0504, memory: 0.0162, memory_unit: 'GiB-hour', mode: 'reserved',
    quote: 'Usage: vCPU $0.0504/h, mem $0.0162/GiB-h',
    basis: 'Reserved resources are billed according to sandbox state, not just command execution time.' },
  'digitalocean-harness-runtime': { cpu: 0.044, memory: 0.0095, memory_unit: 'GB-hour', mode: 'reserved',
    quote: '$0.044 per vCPU-hour consumed plus $0.0095 per GB-hour allocated, billed per second.',
    basis: '$0.044 per vCPU-hour consumed plus $0.0095 per GB-hour allocated, billed per second.' },
  'northflank-sandboxes': { cpu: 0.01667, memory: 0.00833, memory_unit: 'GB-hour', mode: 'reserved',
    quote: 'CPU $0.01667/vCPU-hour plus memory $0.00833/GB-hour. Ephemeral storage included.',
    basis: 'USD Northflank Cloud rates; resource plans billed per second. BYOC has separate management and infrastructure costs.' },
  runloop: { cpu: 0.108, memory: 0.0252, memory_unit: 'GB-hour', mode: 'reserved',
    quote: 'CPU $0.108/CPU-hour plus memory $0.0252/GB-hour; storage and blueprint builds add charges.',
    basis: 'Suspension stops CPU/RAM charges; stored data continues billing.' },
  sandbox0: { cpu: 0, memory: 0.015, memory_unit: 'GiB-hour', mode: 'reserved',
    quote: '$0.015 per GiB-hour, billed by the second from the configured running memory limit; there is no one-hour minimum.',
    basis: '$0.015 per GiB-hour, billed by the second from the configured running memory limit; there is no one-hour minimum.' },
  'vercel-sandbox': { cpu: 0.128, memory: 0.0212, memory_unit: 'GB-hour', mode: 'active_cpu',
    quote: 'iad1 Pro active CPU $0.128/hour; provisioned memory $0.0212/GB-hour with a one-minute minimum. Other regions vary.',
    basis: 'iad1 Pro active CPU $0.128/hour; provisioned memory $0.0212/GB-hour with a one-minute minimum. Other regions vary.' },
};

const freeLabels = {
  free_plan: ['ongoing_allowance', 'Ongoing allowance'],
  recurring_allowance: ['ongoing_allowance', 'Ongoing allowance'],
  intro_credit: ['one_time_credit', 'One-time credit'],
  trial: ['time_limited_trial', 'Time-limited trial'],
  paid_only: ['paid_only', 'Paid only'],
  unknown: ['unknown', 'Unknown / needs verification'],
};

function claimText(claim) {
  return [claim?.value, ...Object.values(claim?.scope ?? {}), claim?.evidence?.note].filter(value => typeof value === 'string').join('\n');
}

function evidenceFacet(provider, spec) {
  if (!spec) return { ...unknownFacet };
  const [state, detail, field, tier_scope] = spec;
  if (!claimText(provider.claims?.[field]).includes(detail)) {
    return { state: 'unknown', detail: 'Saved claim changed; recheck', evidence: null };
  }
  return { state, detail, ...(tier_scope ? { tier_scope } : {}), evidence: { field, quote: detail } };
}

function claimFacet(provider, field) {
  const claim = provider.claims[field];
  const quote = field === 'pricing' ? claim?.value : Object.values(claim?.scope ?? {}).find(value => typeof value === 'string');
  if (typeof quote !== 'string' || !claimText(claim).includes(quote)) return { ...unknownFacet };
  return { state: field === 'free_access' && claim.value === 'unknown' ? 'unknown' : 'yes', detail: quote, evidence: { field, quote } };
}

export function listPriceEstimate(rate, inputs) {
  const vcpu = Math.max(0, Number(inputs.vcpu) || 0);
  const memoryGib = Math.max(0, Number(inputs.memory_gib) || 0);
  const hours = Math.max(0, Number(inputs.hours) || 0);
  const boxes = Math.max(0, Number(inputs.boxes) || 0);
  const activeShare = Math.min(1, Math.max(0, Number(inputs.active_share) || 0));
  const memoryQuantity = rate.memory_unit === 'GB-hour' ? memoryGib * 1.073741824 : memoryGib;
  const cpuHours = vcpu * hours * boxes * (rate.mode === 'active_cpu' ? activeShare : 1);
  const memoryHours = memoryQuantity * hours * boxes;
  const cpuRate = rate.cpu_per_vcpu_hour ?? rate.cpu;
  const memoryRate = rate.memory_per_unit_hour ?? rate.memory;
  return cpuHours * cpuRate + memoryHours * memoryRate;
}

export function validateFacetEvidence(provider, facet) {
  return !facet.evidence || claimText(provider.claims?.[facet.evidence.field]).includes(facet.evidence.quote);
}

export function sandboxPickerDataset(providers, benchmarkRows = [], queue = { items: [] }, now = new Date()) {
  const today = utcDay(now);
  const measured = new Map(benchmarkRows.map(row => [row.provider, {
    create_ms_p50: row.create_ms_p50, total_ms_p50: row.total_ms_p50, total_ms_p90: row.total_ms_p90,
    completed: row.completed, recorded: row.recorded, measured_at: row.measured_at,
    method_version: row.method_version, results_url: `/p/${row.provider}/results/`,
  }]));
  const rows = providers.filter(provider => (provider.category === 'sandboxes' || provider.coverage?.categories?.includes('sandboxes')) && !provider.coverage?.archived).map(provider => {
    const contexts = provider.freshness?.contexts ?? sourceContext(provider, queue);
    const claims = Object.fromEntries(['description', 'free_access', 'pricing', 'agent_instructions'].map(field => {
      const claim = provider.claims[field];
      const view = claimPresentation(claim, { ...contexts[field], now });
      return [field, { label: view.label, state: view.state, verified_at: claim.verified_at, review_after: claim.review_after,
        source_url: claim.evidence.url, sources: claim.evidence.sources ?? [] }];
    }));
    const mapped = knownFacets[provider.id] ?? {};
    const facets = Object.fromEntries(facetNames.map(name => [name,
      name === 'free_access' || name === 'pricing' ? claimFacet(provider, name) : evidenceFacet(provider, mapped[name])
    ]));
    const [free_type, free_label] = freeLabels[provider.claims.free_access.value] ?? freeLabels.unknown;
    const card = provider.claims.free_access.card_required ?? 'unknown';
    const spec = rateSpecs[provider.id];
    const rateValid = spec && claimText(provider.claims.pricing).includes(spec.quote) && claimText(provider.claims.pricing).includes(spec.basis);
    const rate = rateValid ? { cpu_per_vcpu_hour: spec.cpu, memory_per_unit_hour: spec.memory, memory_unit: spec.memory_unit,
      mode: spec.mode, evidence: { field: 'pricing', quote: spec.quote }, basis_evidence: { field: 'pricing', quote: spec.basis },
      verified_at: provider.claims.pricing.verified_at, review_after: provider.claims.pricing.review_after } : null;
    const past_review = Object.values(provider.claims).some(claim => claim.review_after && today >= claim.review_after);
    const unconfirmed = ['description', 'free_access', 'pricing', 'agent_instructions'].some(field => provider.claims[field]?.status !== 'confirmed');
    return {
      id: provider.id, name: provider.name, url: `/p/${provider.id}/`, description: provider.claims.description.value,
      free_type, free_label, card_required: card, free_text: Object.values(provider.claims.free_access.scope ?? {}),
      pricing_text: provider.claims.pricing.value ?? 'Not stated in saved sources', pricing_scope: Object.values(provider.claims.pricing.scope ?? {}),
      facets, measurement: measured.get(provider.id) ?? null, claims, past_review, unconfirmed, rate,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const coverage = {
    listed: rows.length,
    measured: rows.filter(row => row.measurement).length,
    free_access: rows.filter(row => row.facets.free_access.state !== 'unknown').length,
    pricing: rows.filter(row => row.facets.pricing.state !== 'unknown').length,
    concurrency: rows.filter(row => row.facets.concurrency.state !== 'unknown').length,
    gpu: rows.filter(row => row.facets.gpu.state !== 'unknown').length,
    persistence: rows.filter(row => row.facets.persistence.state !== 'unknown').length,
    interfaces: rows.filter(row => row.facets.interfaces.state !== 'unknown').length,
    self_host: rows.filter(row => row.facets.self_host.state !== 'unknown').length,
    past_review: rows.filter(row => row.past_review).length,
    unconfirmed: rows.filter(row => row.unconfirmed).length,
    rates: rows.filter(row => row.rate).length,
  };
  return { schema_version: 1, ...sandboxPicker, status_as_of_build: today, limits: pickerLimits, estimator_excludes: estimatorExcludes, coverage, rows };
}

export const sandboxPickerFacetMap = knownFacets;
export const sandboxPickerRateSpecs = rateSpecs;
