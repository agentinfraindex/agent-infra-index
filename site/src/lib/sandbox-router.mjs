import { claimPresentation, sourceContext } from './claims.mjs';
import { seconds } from './benchmarks.mjs';

export const sandboxRouter = {
  id: 'sandbox-router-matrix',
  title: 'Sandbox router matrix',
  url: '/guides/sandbox-router/',
  updated: '2026-11-29',
  source_url: 'https://agentinfraindex.com/data/sandbox-router.json',
  description: 'A router has to preserve provider-specific billing, access, lifecycle, region, SDK and isolation semantics; most of those fields are not interchangeable, and unstated facts stay unknown.',
  limits: 'Saved public claims and saved method-v2 benchmark batches only. The sandbox timings were measured 2026-10-20 with 10 recorded samples per provider in the saved default region and configuration. Create-stage p50 is not a cold-versus-warm test or time to a first trivial command. Default resources and regions differ; timings use successful samples only; total excludes teardown; costs and reliability were not measured.',
  keywords: ['route between sandbox providers', 'sandbox router', 'router for sandboxes', 'openrouter for sandboxes'],
};

const unknown = () => ({ state: 'unknown', value: null, display: 'Unknown — not stated in saved claims', evidence: null });
const pathValue = (claim, path) => path.split('.').reduce((value, key) => value?.[key], claim);

const billingSpecs = {
  e2b: ['partial', 'Subscription per month plus metered usage; saved resource-unit rates are unknown.', 'pricing', 'scope.plans', 'Hobby has no base fee; Pro is $150/month plus metered usage.'],
  daytona: ['known', 'vCPU-hour and GiB-hour; lifecycle state determines billed reserved resources.', 'pricing', 'value', 'Usage: vCPU $0.0504/h, mem $0.0162/GiB-h'],
  modal: ['partial', 'Monthly included compute plus metered compute; saved sandbox resource-unit rates are unknown.', 'pricing', 'value', 'Starter $0 + compute; $30/mo included compute (payment method required)'],
  'vercel-sandbox': ['known', 'Active CPU-hour and provisioned GB-hour, with a one-minute minimum in the saved iad1 Pro example.', 'pricing', 'scope.sandbox_rates', 'iad1 Pro active CPU $0.128/hour; provisioned memory $0.0212/GB-hour with a one-minute minimum. Other regions vary.'],
  'cloudflare-sandbox': ['known', 'GiB-second memory, vCPU-second active CPU and GB-second disk, in addition to the Workers Paid base.', 'pricing', 'scope.additional', 'Memory $0.0000025/GiB-second; active CPU $0.000020/vCPU-second; disk $0.00000007/GB-second. Network, Workers, Durable Objects and logs can add charges. Snapshots are free during public beta only.'],
  runloop: ['known', 'CPU-hour and GB-hour, with storage and blueprint-build charges separate.', 'pricing', 'scope.compute', 'CPU $0.108/CPU-hour plus memory $0.0252/GB-hour; storage and blueprint builds add charges.'],
  blaxel: ['known', 'Allocated GB RAM-second while active; standby storage uses separate GB-month rates.', 'pricing', 'scope.compute', 'Active sandbox compute $0.0000115 per allocated GB RAM-second; suspended time has no compute charge.'],
  'northflank-sandboxes': ['known', 'vCPU-hour and GB-hour, billed per second; storage, network and BYOC costs are separate.', 'pricing', 'scope.compute', 'CPU $0.01667/vCPU-hour plus memory $0.00833/GB-hour. Ephemeral storage included.'],
  'digitalocean-harness-runtime': ['known', 'vCPU-hour consumed and allocated GB-hour, billed per second; storage and egress are separate.', 'pricing', 'scope.compute', '$0.044 per vCPU-hour consumed plus $0.0095 per GB-hour allocated, billed per second.'],
  sandbox0: ['known', 'Configured running-memory GiB-hour, billed by the second; retained storage uses GiB-month.', 'pricing', 'scope.compute', '$0.015 per GiB-hour, billed by the second from the configured running memory limit; there is no one-hour minimum.'],
  sandbase: ['partial', 'Agent sandboxes are currently $0; a future paid billing unit is not stated and fair-use caps may apply.', 'pricing', 'scope.sandboxes', 'Agent sandboxes are currently $0. Fair-use caps may apply, and the pricing page says pricing will be announced before it changes.'],
  freestyle: ['known', 'vCPU-hour and GiB-memory-hour within hard Free-plan monthly allowances.', 'pricing', 'scope.allowance', 'Free-included monthly amounts: 200 hours of vCPU (listed $0.04032 per hour) and 400 hours of GiB memory (listed $0.0129 per hour). On Free these are hard allowances.'],
  tensorlake: ['known', 'Active core-hour and GB-RAM-hour; the saved rate differs between Usage Credits and Pro.', 'pricing', 'scope.usage_rates', 'Listed rates (Usage Credits / Pro): active CPU per core-hour $0.07 / $0.042 with a 20% minimum; 1 GB RAM per hour $0.015 / $0.009.'],
  'fly-sprites': ['known', 'Active CPU-hour, GB-RAM-hour and GB-hot-storage-hour; cold storage has a separate GB-hour rate.', 'pricing', 'scope.usage_rates', 'CPU, RAM, and hot storage, metered per hour of active use: CPU at $0.0385/CPU-hour, RAM at $0.021875/GB-hour, and hot storage at $0.000683/GB-hour'],
};

const maxSessionSpecs = {
  'vercel-sandbox': ['known', 'Hobby: 45-minute maximum session.', 'free_access', 'scope.limits', '45-minute maximum session and 10 concurrent sandboxes. Creation pauses on quota exhaustion until the documented reset; no additional Hobby usage charges.'],
  'upstash-box': ['partial', 'Free has a 1-hour idle timeout; a maximum session length is not stated.', 'pricing', 'scope.offer', '10 concurrent boxes, each with 2 CPUs, 4 GB memory and 10 GB disk. Includes 5 CPU-hours per month. Idle timeout is 1 hour.'],
  tensorlake: ['known', 'Free: up to 2 hours per sandbox session.', 'free_access', 'scope.session_limit', 'Free session limit: Up to 2 hours per sandbox session.'],
};

const persistenceSpecs = {
  e2b: ['known', 'Filesystem and memory are preserved across pause and resume.', 'description', 'evidence.note', 'pausing and resuming with filesystem and memory preserved'],
  'vercel-sandbox': ['known', 'Persistent by default; automatic stop is five minutes by default.', 'agent_instructions', 'scope.persistence', 'Sandboxes automatically stop after 5 minutes by default. They are also persistent by default'],
  'cloudflare-sandbox': ['partial', 'Snapshots restore some files; the saved claim does not define complete live-state persistence.', 'agent_instructions', 'scope.persistence', 'Understand what keeps a Linux sandbox running, what stops it, and which files a snapshot brings back.'],
  runloop: ['partial', 'Reusable templates and saved snapshots are stated; live-memory persistence is not.', 'description', 'value', 'Give software-engineering agents development sandboxes with reusable templates and saved snapshots.'],
  'codesandbox-sdk': ['partial', 'Snapshots can be restored or cloned; live-memory persistence is not stated.', 'description', 'value', 'Create development sandboxes from code, with Docker support and snapshots you can restore or clone.'],
  blaxel: ['partial', 'Sandboxes pause on standby and resume; the saved claim does not specify which state persists.', 'description', 'value', 'Run agent code in cloud sandboxes that pause on standby and resume when needed.'],
  'northflank-sandboxes': ['partial', 'Configuration and attached-volume data survive pause; processes and ephemeral data do not.', 'agent_instructions', 'scope.persistence', 'Pausing stops compute billing and ends any running processes and terminal sessions. Configuration is kept, and data on an attached volume survives.'],
  'digitalocean-harness-runtime': ['partial', 'Session storage and snapshots/checkpoints are billed retained storage; complete pause/resume semantics are not stated in this price claim.', 'pricing', 'scope.other_charges', 'Session storage, snapshots/checkpoints and custom templates $0.05/GiB-month; public internet egress $0.01/GiB. Action Gateway and model inference have separate rates; neither is included in this sandbox scope.'],
  sandbox0: ['known', 'Persistent writable RootFS with pause/resume; growth depends on template settings and a configured ceiling.', 'description', 'value', 'Run long-lived AI agents in isolated cloud computers with a persistent, growth-enabled writable RootFS and pause/resume compute.'],
  sandbase: ['partial', 'The reviewed quickstart documents pause and reconnect; exact retained state is not stated in the saved scope.', 'agent_instructions', 'evidence.note', 'pause/reconnect and explicit cleanup'],
  'upstash-box': ['known', 'Paused boxes release compute and keep files.', 'free_access', 'scope.persistence', 'A paused box releases its compute but keeps its files.'],
  freestyle: ['known', 'Persistent VM disks survive stop and start.', 'free_access', 'scope.persistence', 'Persistent VMs keep their disk once stopped, so they can start again.'],
  tensorlake: ['partial', 'Pro states snapshot and resume with up to 100 GB disk; Free persistence is not established.', 'pricing', 'scope.persistence_pro', 'Up to 16 vCPU · 64 GB RAM · 100 GB disk · snapshot + resume'],
  'fly-sprites': ['known', 'Disk survives sleep.', 'pricing', 'scope.persistence', 'A real disk that survives sleep. Install once and it is there every run.'],
};

const regionSpecs = {
  'vercel-sandbox': ['partial', 'iad1 is a Pro price example only; supported regions and residency guarantees remain unknown.', 'pricing', 'scope.sandbox_rates', 'iad1 Pro active CPU $0.128/hour; provisioned memory $0.0212/GB-hour with a one-minute minimum. Other regions vary.'],
};

const sdkSpecs = {
  daytona: ['known', ['Python', 'TypeScript'], 'agent_instructions', 'value', 'Python/TypeScript examples create through daytona.v0.'],
  modal: ['partial', ['Python'], 'description', 'value', 'Run Python workloads, GPU jobs, and code-execution sandboxes on managed cloud compute.'],
  'vercel-sandbox': ['known', ['JavaScript', 'Python', 'CLI'], 'agent_instructions', 'scope.sdk_languages', 'JS SDK Reference Python SDK Reference CLI Reference'],
  runloop: ['known', ['Python', 'TypeScript', 'REST'], 'pricing', 'scope.interfaces', "Integration is straightforward through Runloop's Python and TypeScript SDKs and REST API."],
  blaxel: ['known', ['Python', 'TypeScript', 'Go'], 'pricing', 'scope.sdk_languages', 'Python, TypeScript, and Go SDKs for Blaxel.'],
  'northflank-sandboxes': ['known', ['JavaScript', 'Python'], 'agent_instructions', 'scope.interfaces', 'You create them, run commands, access files, and destroy them programmatically with the JavaScript or Python SDK.'],
  sandbox0: ['known', ['Go', 'Python', 'TypeScript'], 'agent_instructions', 'scope.sdk_languages', 'Go Python TypeScript'],
  sandbase: ['known', ['JavaScript', 'Python', 'E2B-compatible'], 'agent_instructions', 'scope.sdk_languages', 'E2B JavaScript and Python SDK 2.51.0'],
  'upstash-box': ['known', ['TypeScript', 'Python'], 'free_access', 'scope.sdk_language_typescript', 'The code snippets in this article are written in TypeScript, and require Node.js 18 or above.', ['scope.sdk_language_python', 'If you’re writing Python code, you can instead install upstash-box with pip.']],
  'fly-sprites': ['known', ['JavaScript', 'Go', 'Elixir', 'Python', 'REST', 'CLI'], 'pricing', 'scope.sdk_languages', 'CLI Rest API Javascript Go Elixir Python'],
};

const isolationSpecs = {
  modal: ['partial', 'Managed container execution is stated; the saved claim does not define the isolation boundary.', 'description', 'evidence.note', 'managed container execution for Python and GPU jobs'],
  'vercel-sandbox': ['known', 'Isolated Linux Firecracker microVM.', 'description', 'value', 'Run agent-generated code and one-off commands in isolated Linux microVMs through an API.'],
  'digitalocean-harness-runtime': ['known', 'Hardware-isolated microVM.', 'description', 'evidence.note', 'hardware-isolated microVM sandboxes'],
  sandbox0: ['partial', 'Isolated cloud computer; the saved claim does not name a container or microVM boundary.', 'description', 'value', 'Run long-lived AI agents in isolated cloud computers with a persistent, growth-enabled writable RootFS and pause/resume compute.'],
  'upstash-box': ['known', 'Isolated container.', 'description', 'value', 'Run code and keep files in isolated containers for agents.'],
  tensorlake: ['known', 'Isolated microVM.', 'description', 'value', 'Run agent code in isolated microVM sandboxes with a managed runtime.'],
};

function fact(provider, spec) {
  if (!spec) return unknown();
  const [state, value, field, path, quote, second] = spec;
  const claim = provider.claims?.[field];
  const primary = pathValue(claim, path);
  const secondary = second ? pathValue(claim, second[0]) : null;
  if (typeof primary !== 'string' || !primary.includes(quote) || (second && (typeof secondary !== 'string' || !secondary.includes(second[1])))) {
    return { state: 'unknown', value: null, display: 'Unknown — saved claim changed; recheck', evidence: null };
  }
  return { state, value, display: Array.isArray(value) ? value.join(', ') : value,
    evidence: { field, path, quote, ...(second ? { additional_quotes: [{ path: second[0], quote: second[1] }] } : {}),
      verified_at: claim.verified_at ?? claim.reviewed_at ?? null, review_after: claim.review_after ?? null,
      source_url: claim.evidence.url, sources: claim.evidence.sources ?? [] } };
}

function claimFact(provider, field, contexts, now) {
  const claim = provider.claims[field];
  const view = claimPresentation(claim, { ...contexts[field], now });
  if (field === 'pricing' && (claim.status !== 'confirmed' || typeof claim.value !== 'string')) {
    return { ...unknown(), display: `Unknown — ${Object.values(claim.scope ?? {}).join(' ') || 'no confirmed saved price'}`,
      review: { state: view.state, label: view.label, verified_at: claim.verified_at ?? claim.reviewed_at ?? null, review_after: claim.review_after ?? null, source_url: claim.evidence.url } };
  }
  if (field === 'free_access' && (claim.status !== 'confirmed' || claim.value === 'unknown')) {
    return { ...unknown(), type: 'unknown', display: `Unknown — ${Object.values(claim.scope ?? {}).join(' ')}`,
      review: { state: view.state, label: view.label, verified_at: claim.verified_at ?? claim.reviewed_at ?? null, review_after: claim.review_after ?? null, source_url: claim.evidence.url } };
  }
  return { state: 'known', value: claim.value, type: field === 'free_access' ? claim.value : undefined,
    display: field === 'free_access' ? Object.values(claim.scope ?? {}).join(' ') : claim.value,
    evidence: { field, path: 'value', quote: claim.value, verified_at: claim.verified_at ?? claim.reviewed_at ?? null,
      review_after: claim.review_after ?? null, source_url: claim.evidence.url, sources: claim.evidence.sources ?? [] },
    review: { state: view.state, label: view.label } };
}

function startupFact(row) {
  if (!row) return unknown();
  return { state: 'partial', value: row.create_ms_p50, unit: 'ms', display: `${seconds(row.create_ms_p50)} create-stage p50`,
    first_command_ms: null, cold_start_classification: 'unknown', measured_at: row.measured_at, week: row.week,
    method_version: row.method_version, completed: row.completed, recorded: row.recorded,
    source_url: row.batch_url, snapshot_url: row.snapshot_url,
    limits: 'Saved create-stage timing only; not classified cold/warm and not time to a first trivial command.' };
}

export function validateRouterFact(provider, value) {
  if (!value?.evidence) return true;
  const claim = provider.claims?.[value.evidence.field];
  const primary = pathValue(claim, value.evidence.path);
  if (typeof primary !== 'string' || !primary.includes(value.evidence.quote)) return false;
  return (value.evidence.additional_quotes ?? []).every(item => typeof pathValue(claim, item.path) === 'string' && pathValue(claim, item.path).includes(item.quote));
}

export function sandboxRouterDataset(providers, benchmarkRows = [], queue = { items: [] }, now = new Date()) {
  const measurements = new Map(benchmarkRows.map(row => [row.provider, row]));
  const rows = providers.filter(provider => (provider.category === 'sandboxes' || provider.coverage?.categories?.includes('sandboxes')) && !provider.coverage?.archived).map(provider => {
    const contexts = provider.freshness?.contexts ?? sourceContext(provider, queue);
    const facts = {
      price: claimFact(provider, 'pricing', contexts, now),
      billing_unit: fact(provider, billingSpecs[provider.id]),
      free_tier: claimFact(provider, 'free_access', contexts, now),
      startup: startupFact(measurements.get(provider.id)),
      max_session: fact(provider, maxSessionSpecs[provider.id]),
      persistence: fact(provider, persistenceSpecs[provider.id]),
      regions: fact(provider, regionSpecs[provider.id]),
      sdk_languages: fact(provider, sdkSpecs[provider.id]),
      isolation: fact(provider, isolationSpecs[provider.id]),
    };
    return { id: provider.id, name: provider.name, url: `/p/${provider.id}/`, facts };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const fields = ['price', 'billing_unit', 'free_tier', 'startup', 'max_session', 'persistence', 'regions', 'sdk_languages', 'isolation'];
  const coverage = Object.fromEntries(fields.map(field => [field, {
    known: rows.filter(row => row.facts[field].state === 'known').length,
    partial: rows.filter(row => row.facts[field].state === 'partial').length,
    unknown: rows.filter(row => row.facts[field].state === 'unknown').length,
  }]));
  return { schema_version: 1, ...sandboxRouter, status_as_of_build: now.toISOString().slice(0, 10), fields, coverage, rows };
}

export const sandboxRouterSpecs = { billingSpecs, maxSessionSpecs, persistenceSpecs, regionSpecs, sdkSpecs, isolationSpecs };
