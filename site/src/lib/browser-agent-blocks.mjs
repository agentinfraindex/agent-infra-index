import { claimPresentation, sourceContext } from './claims.mjs';

export const browserAgentBlocks = {
  id: 'browser-agent-blocks',
  title: 'Getting browser agents past site blocks',
  url: '/guides/browser-agent-blocks/',
  updated: '2026-12-30',
  source_url: 'https://agentinfraindex.com/data/browser-agent-blocks.json',
  description: 'Compare saved browser claims for stealth, proxies, CAPTCHA handling, profile persistence and human takeover, with feature-specific plan limits and unknowns.',
  limits: 'Saved, independently dated public claims only. We have not measured block rates, fingerprint resistance, CAPTCHA success or success on a particular site. The saved browser boards measure a different fixture/navigation/screenshot workload; session-create timings do not establish site access. Unknown means unstated in the saved evidence, not unsupported by the provider. A guide update does not renew a claim or establish account entitlement.',
  keywords: ['my browser agent keeps getting blocked', 'browser agent blocks', 'browser bot detection', 'browser stealth', 'browser captcha', 'browser proxies'],
};
export const browserBlockFields = {
  stealth: 'Stealth / fingerprinting',
  proxies: 'Residential / rotating proxies',
  captcha: 'CAPTCHA handling',
  persistence: 'Session / profile persistence',
  takeover: 'Live view / human takeover',
};
// Exact saved-claim excerpts bind both the summary and its plan scope. Drift
// withdraws the whole field; new wording needs editorial review, not inference.
const spec = (display, plan, field, path, quote) => ({ display, plan, field, path, quote });
const unknownPlan = 'Unknown — feature-specific plan entitlement is not stated in saved claims.';
export const browserBlockSpecs = {
  bitfetcher: {
    stealth: spec('BitFetcher describes a consistent Chromium identity with time zone, languages and geolocation matched to the proxy IP.', unknownPlan, 'description', 'scope.stealth', 'BitFetcher says its modified Chromium presents a consistent device identity and matches the time zone, languages and geolocation to the proxy exit IP.'),
    proxies: spec('The API defaults to residential proxies with a new exit IP per session. Datacenter and custom proxies are options.', 'Per GB at pay-as-you-go rates, residential costs $4, datacenter $1 and a custom proxy $0.20.', 'description', 'scope.proxies', 'The browser API defaults to residential proxies. Datacenter and custom proxies are optional. Managed proxies use a new exit IP per session by default.'),
    captcha: spec('BitFetcher says Cloudflare and reCAPTCHA solving is on by default. Success rates are Unknown.', 'Each solved image reCAPTCHA costs 5 credits.', 'description', 'scope.captcha', 'BitFetcher documents automatic Cloudflare and reCAPTCHA solving as enabled by default. Success rates are Unknown.'),
    persistence: spec('A label reuses the device identity. Each session starts with empty cookies and storage.', unknownPlan, 'description', 'scope.persistence', 'An optional identity label reuses the device across sessions. Cookies and storage start empty each time.'),
    takeover: spec('Optional recordings last seven days. Live view and human takeover are Unknown.', unknownPlan, 'description', 'scope.recording', 'Session recording is optional. BitFetcher retains recordings for seven days after the session ends.'),
  },
  browserbase: {
    stealth: spec('Verified uses a separate Chromium configuration; effectiveness is unmeasured.', 'Verified is offered on Scale; Free does not establish Verified access.', 'agent_instructions', 'value', 'Verified uses a separate Chromium configuration and is offered on Scale; a Free plan does not establish Verified or proxy allowance.'),
    proxies: spec('Managed residential proxies are opt-in; rotation is unknown.', 'Bandwidth overage can apply; Free does not establish proxy allowance.', 'agent_instructions', 'value', 'Managed residential proxies are opt-in and can add bandwidth overage charges. Verified uses a separate Chromium configuration and is offered on Scale; a Free plan does not establish Verified or proxy allowance.'),
    captcha: spec('Standard sessions document automatic supported CAPTCHA solving with start, finish and error events.', unknownPlan, 'agent_instructions', 'value', 'Standard sessions document automatic supported CAPTCHA solving, with events for start, finish and error;'),
  },
  steel: {
    stealth: spec('Standard fingerprinting is distinct from the separate Stealth Browser Chromium fork.', 'Plan access is unclear. The earlier setup review described Enterprise or a trial. Current pricing lists Launch after paid verification.', 'agent_instructions', 'value', 'Standard fingerprinting, optional residential/custom proxies and optional CAPTCHA solving are documented features, not measured guarantees. On Launch, managed proxies and CAPTCHA solving require at least $10 of paid credits for one-time verification; free credits do not qualify. They also add usage charges. The separate Stealth Browser Chromium fork requires vendor enablement: it is an Enterprise feature, while other-plan access needs a dated trial.'),
    proxies: spec('Optional residential/custom proxies are documented; rotation is unknown.', 'Launch managed proxies require at least $10 paid-credit verification plus usage charges; free credits do not qualify.', 'agent_instructions', 'value', 'Standard fingerprinting, optional residential/custom proxies and optional CAPTCHA solving are documented features, not measured guarantees. On Launch, managed proxies and CAPTCHA solving require at least $10 of paid credits for one-time verification; free credits do not qualify. They also add usage charges.'),
    captcha: spec('Optional CAPTCHA solving is documented.', 'Launch: at least $10 paid-credit verification, plus $3 per 1,000 solves.', 'pricing', 'scope.features', 'Launch managed proxy bandwidth is $10/GB and CAPTCHA solving is $3 per 1,000 solves. The pricing page lists these features and Stealth Browser after one-time verification with at least $10 in paid credits.'),
    takeover: spec('Live view is stated; human takeover is unknown.', unknownPlan, 'description', 'value', 'Give agents cloud browser sessions they can control through an SDK and watch through a live view.'),
  },
  'browser-use-cloud': {
    stealth: spec('Managed stealth is included; target-site effectiveness is unmeasured.', 'Included browser feature; not evidence of free browser runtime.', 'pricing', 'scope.features', 'Managed stealth and supported CAPTCHA solving are included; this is a documented feature claim, not a measured outcome.'),
    proxies: spec('US residential proxy is on by default; standalone browsers can disable it. Rotation is unknown.', 'Custom proxies require enterprise enablement; proxy traffic charges are separate.', 'agent_instructions', 'scope.features', 'The vendor documents built-in stealth, a US residential proxy by default and automatic supported CAPTCHA solving by default. None guarantees access to a target site. Standalone browsers can disable the managed proxy and CAPTCHA solver; custom proxies require enterprise enablement.'),
    captcha: spec('Supported CAPTCHA solving is included; success is unmeasured.', 'Included browser feature; not evidence of free browser runtime.', 'pricing', 'scope.features', 'Managed stealth and supported CAPTCHA solving are included; this is a documented feature claim, not a measured outcome.'),
  },
  'bright-data-browser-api': {
    proxies: spec('Managed proxies are stated; residential type and rotation are unknown.', unknownPlan, 'description', 'value', 'Run browser-based data collection with managed proxies and website-unblocking tools.'),
  },
  kernel: {
    takeover: spec('Live views and replays are stated; human takeover is unknown.', unknownPlan, 'description', 'value', 'Control cloud Chromium browsers through automation frameworks or computer controls, with live views and replays.'),
  },
  cloudbrowser: {
    persistence: spec('Pause preserves profile files, cookies and local storage. Resume restarts Chrome; live page memory is not promised.', unknownPlan, 'agent_instructions', 'value', 'Pause preserves saved profile files, including cookies and local storage; resume restarts Chrome and does not promise in-memory page state.'),
    takeover: spec('Live View uses a separate viewer grant and defaults to view-only. Human takeover is unknown.', unknownPlan, 'agent_instructions', 'value', 'Live View uses a separate viewer grant and defaults to view-only.'),
  },
  solari: Object.fromEntries(['stealth', 'proxies', 'captcha'].map(field => [field,
    spec(`${({stealth: 'Stealth', proxies: 'Managed proxies', captcha: 'CAPTCHA solving'})[field]} is explicitly excluded from Free. Details on paid tiers remain unknown.`, 'Not included on Free; the exact eligible paid plan is unknown.', 'free_access', 'scope.limits', 'Free permits 3 concurrent browsers, 1 sandbox and no desktops. Browser sessions last up to 1 hour with 1-day replay retention. Stealth, managed proxies and CAPTCHA solving are not included.')
  ])),
  'scrapfly-cloud-browser': {
    proxies: spec('Free and Discovery charge 53 credits/MB for residential traffic and 7 credits/MB for datacenter traffic. Rotation is unknown.', 'Cloud Browser billing claim; feature-specific plan entitlement is unknown. Session time and minimum charges are separate.', 'pricing', 'scope.bandwidth', 'Free and Discovery use 7 credits/MB for datacenter traffic and 53 credits/MB for residential traffic. Cached traffic costs 1 credit/MB.'),
  },
  'easi-run': {
    takeover: spec('Session watch_url provides live view. Desktop tools are refused during human takeover and resume when control returns.', 'Documented self-hosted session behavior; not a hosted free-plan entitlement.', 'agent_instructions', 'value', "A session's watch_url and session list provide live view. While a person holds takeover control, desktop tools are refused and resume when control is returned."),
  },
};
browserBlockSpecs.bitfetcher.proxies.additional = [{ field: 'pricing', path: 'scope.bandwidth', quote: 'Residential traffic costs 8,000 credits ($4) per GB, datacenter traffic 2,000 ($1) and traffic through your own proxy 400 ($0.20).' }];
browserBlockSpecs.bitfetcher.captcha.additional = [{ field: 'pricing', path: 'scope.usage_rate', quote: 'Each solved image reCAPTCHA costs 5 credits ($2.50 per 1,000).' }];

// Keep both dates visible while the earlier setup review and pricing disagree.
browserBlockSpecs.steel.stealth.additional = [{ field: 'pricing', path: 'scope.features', quote: browserBlockSpecs.steel.captcha.quote }];

// Separate evidence for the traffic qualifier, so replacing pricing cannot leave
// the proxy summary silently supported by an unrelated setup quote.
browserBlockSpecs['browser-use-cloud'].proxies.additional = [{ field: 'pricing', path: 'scope.traffic', quote: 'Home-IP proxy traffic costs $5/GB. With the proxy off, traffic costs $0.20/GB.' }];

for (const field of ['persistence', 'takeover']) {
  browserBlockSpecs.cloudbrowser[field].plan = 'Free includes a persistent Chrome profile and live view, with 1 browser-hour per UTC calendar month and 1 running browser. Human takeover entitlement is unknown.';
  browserBlockSpecs.cloudbrowser[field].additional = [{ field: 'free_access', path: 'scope.included', quote: '$0 plan with 1 browser-hour per UTC calendar month and 1 running browser; persistent Chrome profile, CDP access and live view.' }];
}

const pathValue = (claim, path) => path.split('.').reduce((value, key) => value?.[key], claim);
const unknown = (changed = false) => ({ state: 'unknown', display: changed ? 'Unknown — saved evidence changed; recheck required.' : 'Unknown — not stated in saved claims.', plan: unknownPlan, evidence: [] });
function savedFact(provider, entry, contexts, now) {
  if (!entry) return unknown();
  const refs = [entry, ...(entry.additional ?? [])];
  const evidence = [];
  for (const {field, path, quote} of refs) {
    const claim = provider.claims?.[field];
    const value = pathValue(claim, path);
    if (claim?.status !== 'confirmed' || !claim.verified_at || !claim.evidence?.url || typeof value !== 'string' || !value.includes(quote)) return unknown(true);
    const review = claimPresentation(claim, { ...contexts[field], now });
    evidence.push({ field, path, quote, verified_at: claim.verified_at, review_after: claim.review_after ?? null,
      source_url: claim.evidence.url, sources: claim.evidence.sources ?? [], review_state: review.state, review_label: review.label });
  }
  return { state: 'partial', display: entry.display, plan: entry.plan, evidence };
}
export function browserAgentBlocksDataset(providers, queue = {items: []}, now = new Date()) {
  const rows = providers.filter(p => (p.category === 'browser' || p.coverage?.categories?.includes('browser')) && !p.coverage?.archived)
    .map(p => ({ id: p.id, name: p.name, url: `/p/${p.id}/`, facts: Object.fromEntries(Object.keys(browserBlockFields)
      .map(field => [field, savedFact(p, browserBlockSpecs[p.id]?.[field], p.freshness?.contexts ?? sourceContext(p, queue), now)])) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return { schema_version: 1, ...browserAgentBlocks, status_as_of_build: now.toISOString().slice(0, 10),
    fields: browserBlockFields, rows };
}
