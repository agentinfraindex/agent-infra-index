import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readCatalog } from '../../site/src/lib/catalog.mjs';
import { loadSnapshots, makeSnapshot } from '../../site/src/lib/benchmark-snapshots.mjs';
import { browserHours, pricingPages, pricingGroups, pricingTitle, accessDefinitions } from '../../site/src/lib/pricing.mjs';
import { alternativesPages } from '../../site/src/lib/alternatives.mjs';
import { providerCard, pricingCard, socialPreview, cardSlug } from '../../site/src/lib/social-cards.mjs';
import { providerClaims } from '../../site/src/lib/claims.mjs';

const { providers, categories } = readCatalog(JSON.parse(fs.readFileSync(new URL('../../providers.json', import.meta.url))));
// Frozen W46 fixture keeps historical expectations and synthetic W47 independent of later runs.
const snapshots = loadSnapshots().filter(s => s.week <= '2026-W46');
const pages = pricingPages(providers, snapshots);

test('pricing covers every listed provider; category membership and alphabetical order ignore sponsorship', () => {
  assert.equal(pages.length, providers.filter(p => !p.coverage.archived).length);
  assert.equal(new Set(pages.map(p => p.url)).size, pages.length);
  const groups = pricingGroups(providers, categories);
  for (const group of groups) {
    const expected = providers.filter(p => !p.coverage.archived && p.coverage.categories.includes(group.id))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    assert.deepEqual(group.providers.map(p => p.id), expected.map(p => p.id));
  }
  assert.deepEqual(pricingGroups([...providers].reverse().map(p => ({ ...p, sponsor: true })), categories).map(g => g.providers.map(p => p.id)), groups.map(g => g.providers.map(p => p.id)));
  const multi = providers.map(p => p.id === 'sandbase' ? { ...p, coverage: { ...p.coverage, categories: ['sandboxes', 'browser'] } } : p);
  assert.equal(pricingGroups(multi, categories).filter(g => g.providers.some(p => p.id === 'sandbase')).length, 2);
  const archived = providers.map(p => p.id === 'e2b' ? { ...p, coverage: { ...p.coverage, archived: true } } : p);
  assert.equal(pricingPages(archived, snapshots).length, pages.length - 1);
  assert.ok(pricingGroups(archived, categories).every(g => g.providers.every(p => p.id !== 'e2b')));
});

test('claims retain exact saved values, dates, scopes and unresolved freshness; definitions are dated scope examples', () => {
  for (const page of pages) {
    assert.equal(page.provider.claims, providers.find(p => p.id === page.provider.id).claims);
    assert.equal(page.url, `/p/${page.provider.id}/pricing/`);
    assert.doesNotMatch(`${page.title} ${page.description} ${page.current.result}`, /\b(best|cheapest|fastest|winner|top|ranked)\b/i);
  }
  for (const definition of accessDefinitions(providers)) if (definition.example) {
    const claim = providers.find(p => `/p/${p.id}/pricing/` === definition.example.url).claims.free_access;
    assert.equal(definition.example.text, claim.scope.included);
    assert.equal(definition.example.renewal, claim.scope.renewal ?? null);
  }
  const p = structuredClone(providers[0]);
  p.claims.pricing.verified_at = '2026-11-09';
  p.claims.free_access.verified_at = '2026-10-18';
  assert.equal(pricingTitle(p), `${p.name} pricing and free tier`);
  p.claims.free_access.verified_at = null;
  assert.equal(pricingTitle(p), `${p.name} pricing and free tier`);
  const historicalCloudbrowser = structuredClone(providers.find(p => p.id === 'cloudbrowser'));
  historicalCloudbrowser.claims.pricing.verified_at = '2026-11-04';
  historicalCloudbrowser.claims.pricing.review_after = '2026-11-11';
  assert.equal(providerClaims(historicalCloudbrowser, { items: [] }, '2026-11-13').pricing.state, 'overdue');
  const unresolved = providers.find(p => p.id === 'hyperbrowser');
  assert.equal(providerClaims(unresolved, { items: [] }, '2026-11-13').free.state, 'unverified');
});

test('saved results match alternatives/cards; pauses/hold and existing comparisons stay separate', () => {
  const alternatives = alternativesPages(providers, snapshots, categories);
  for (const page of pages) {
    const other = alternatives.find(p => p.provider.id === page.provider.id);
    assert.deepEqual(page.current, other.current);
    if (page.current.batch) assert.deepEqual(page.current.batch.data, providerCard(page.provider.id, snapshots).data);
    for (const pair of page.comparisons) assert.ok(pair.batches.some(b => b.provider.id === page.provider.id));
  }
  assert.match(pages.find(p => p.provider.id === 'browserless').current.result, /10 of 10.*2026-W46.*3.49 s.*3.79 s/);
  assert.match(pages.find(p => p.provider.id === 'e2b').current.status, /paused.*2026-W46/);
  assert.equal(pages.find(p => p.provider.id === 'cloudbrowser').current.status, 'Testing held for review.');
  assert.equal(pages.find(p => p.provider.id === 'sandbase').current.result, 'Listed, not yet benchmarked.');
});

test('new listings, changed claims and later measurements regenerate; unique previews carry no renewed verification', () => {
  const provider = structuredClone(providers.find(p => p.id === 'browserless'));
  provider.id = 'new-browser'; provider.name = 'A new browser'; provider.claims.pricing.value = 'Saved synthetic plan';
  const future = makeSnapshot('2026-W47', { kind: 'browser', provider: 'browserless', slug: 'browserless', name: 'Browserless', methodology_version: 2, date: '2026-11-16T06:00:00Z',
    samples: [{ ok: true, total_ms: 100 }, { ok: false, total_ms: 99999, error_kind: 'reference' }] });
  const next = pricingPages([...providers, provider], [...snapshots, future], { coverageForWeek: () => null });
  assert.equal(next.length, pages.length + 1);
  assert.equal(next.find(p => p.provider.id === provider.id).provider.claims.pricing.value, 'Saved synthetic plan');
  assert.equal(pricingGroups([...providers, provider], categories).find(g => g.id === 'browser').providers[0].id, provider.id);
  const batch = next.find(p => p.provider.id === 'browserless').current.batch;
  assert.equal(batch.data.week, '2026-W47');
  assert.equal(batch.data.median, 100); assert.equal(batch.data.referenceErrors, 1);
  assert.equal(batch.data.successful, 1); assert.equal(batch.data.recorded, 2);
  assert.equal(pricingPages([provider], [])[0].current.batch, null);
  const previews = pages.map(p => socialPreview(p.url));
  assert.equal(new Set(previews.map(p => p.url)).size, pages.length);
  assert.equal(socialPreview('/pricing/').url, `https://agentinfraindex.com/images/social/${cardSlug(pricingCard())}.png`);
  for (const page of pages) {
    assert.equal(socialPreview(page.url).alt, pricingCard(page.provider).alt);
    assert.doesNotMatch(pricingCard(page.provider).alt, /\b(best|cheapest|fastest|winner|ranked|verified)\b/i);
  }
});

test('sandbox hours use published defaults, active CPU bounds and original billing units', () => {
  const scopes = Object.fromEntries(providers.map(p => [p.id, p.claims.pricing.scope]));
  const usd = n => '$' + n.toFixed(4);
  for (const [cores, gib] of [[2, 0.5], [2, 2], [8, 8]]) {
    assert.ok(scopes.e2b.compute_hour.includes(usd(3600 * (cores * 0.000014 + gib * 0.0000045))));
  }
  assert.ok(scopes.modal.compute_hour.includes(usd(3600 * (0.125 * 0.00003942 + 128 / 1024 * 0.00000667))));
  const vercel = scopes['vercel-sandbox'];
  assert.match(vercel.compute_hour, /^Unknown/);
  assert.ok(vercel.compute_hour.includes(usd(4 * 0.0212)));
  assert.ok(vercel.compute_hour.includes(usd(4 * 0.0212 + 2 * 0.128)));
  assert.match(scopes['northflank-sandboxes'].compute_hour, /^\$0\.03333/);
  assert.match(scopes['upstash-box'].compute_hour, /Fixed Small/);
  assert.match(scopes.sandscale.compute_hour, /optional overage/);
  assert.match(vercel.default_size, /45 minutes/);
  for (const id of ['cloudflare-sandbox', 'sandbase', 'tensorlake', 'fly-sprites']) {
    assert.match(scopes[id].compute_hour, /^Unknown/);
  }
});

const builtProviders = new URL('../../site/dist/p/', import.meta.url);
test('the Cloudflare browser listings link to each other beside their descriptions',
  { skip: !fs.existsSync(builtProviders) && 'Build the site first' }, () => {
    for (const [from, to] of [['kitesurf', 'cloudflare-browser-rendering'], ['cloudflare-browser-rendering', 'kitesurf']]) {
      const html = fs.readFileSync(new URL(from + '/index.html', builtProviders), 'utf8');
      const heading = html.split('class="page-heading"')[1].split('<nav')[0];
      assert.match(heading, new RegExp(`<a href="/p/${to}/"[^>]*>Cloudflare `));
    }
  });

test('public social data listings link to each other beside their descriptions',
  { skip: !fs.existsSync(builtProviders) && 'Build the site first' }, () => {
    const ids = ['dataroute', 'dataxapi', 'social-fetch'];
    for (const from of ids) {
      const html = fs.readFileSync(new URL(from + '/index.html', builtProviders), 'utf8');
      const heading = html.split('class="page-heading"')[1].split('<nav')[0];
      for (const to of ids) assert.equal(heading.includes(`href="/p/${to}/"`), to !== from);
    }
  });

test('browser hours distinguish metered time, prepaid credits, overages and unknowns', () => {
  const reviewed = providers.map(p => ({ ...p, freshness: providerClaims(p, { items: [] }, '2026-12-16') }));
  const rows = browserHours(reviewed);
  const expected = pricingGroups(providers, categories).find(g => g.id === 'browser').providers
    .filter(p => p.id !== 'cloudbrowser');
  assert.deepEqual(rows.map(r => r.id), expected.map(p => p.id));
  const costs = Object.fromEntries(rows.map(r => [r.id, r.claim.scope.browser_hour]));
  assert.deepEqual(Object.keys(costs).filter(id => costs[id] === 'Unknown').sort(),
    ['anchor-browser', 'aside', 'bright-data-browser-api', 'chrome-devtools-mcp', 'easi-run', 'kitesurf', 'stagehand', 'staticbox']);
  assert.equal(costs.skyvern, '$' + (3 * 60 / 1000).toFixed(2) + ' for session uptime only');
  assert.equal(costs.browserless, '$' + (3600 / 30 * 0.002).toFixed(2) + ' overage');
  assert.equal(costs['scrapfly-cloud-browser'], '$' + (3600 / 30 * 6 * 30 / 200000).toFixed(3) + ' in prepaid credits');
  assert.equal(costs.hyperbrowser, '$' + (100 / 1000).toFixed(2));
  for (const rate of [0.0000166667, 0.0001333336]) assert.ok(costs.kernel.includes('$' + (rate * 3600).toFixed(2)));
  assert.equal(costs.browserbase, '$0.12 overage');
  assert.equal(costs['cloudflare-browser-rendering'], '$0.09 overage');
  const incomplete = structuredClone(reviewed.find(p => p.id === 'kernel'));
  delete incomplete.claims.pricing.scope.browser_meter;
  assert.deepEqual(browserHours([incomplete]), []);
});

test('memory separates introductory credits, recurring allowances, software and unpublished rates', () => {
  const rows = pricingGroups(providers, { memory: {} })[0].providers;
  const byId = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.equal(byId.cognee.free_access.value, 'intro_credit');
  assert.equal(byId.supermemory.free_access.value, 'recurring_allowance');
  for (const id of ['qdrant', 'mem0']) {
    assert.match(byId[id].pricing.scope.entry_plan, /^Unknown/);
    assert.match(byId[id].pricing.scope.usage_rate, /^Unknown/);
  }
  for (const id of ['langmem-langgraph-platform', 'chroma']) {
    assert.match(byId[id].pricing.scope.entry_plan, /^Self-hosted/);
    assert.equal(byId[id].free_access.value, 'free_software');
  }
  assert.match(byId.hindsight.pricing.scope.usage_rate, /input tokens.*output tokens/);
  assert.match(byId['vaas-x'].pricing.scope.entry_plan, /£9\.99/);
});

test('web data distinguishes monthly credits, starting grants, ambiguous access and billing units', () => {
  const rows = pricingGroups(providers, { 'web-data': {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.equal(claims.firecrawl.free_access.value, 'recurring_allowance');
  assert.match(claims.firecrawl.pricing.scope.billing_unit, /2 per 10 search results/);
  assert.equal(claims['jina-reader'].free_access.value, 'intro_credit');
  assert.match(claims['jina-reader'].pricing.scope.billing_unit, /output tokens/);
  assert.equal(claims.linkup.free_access.value, 'unknown');
  assert.equal(claims.linkup.free_access.verified_at, null);
  assert.match(claims.linkup.pricing.scope.usage_rate, /Standard Fetch/);
  assert.match(claims.crawl4ai.pricing.scope.entry_plan, /Cloud Starter.*Self-hosted/);
});

test('observability distinguishes traces, spans, prepaid usage and BYO execution', () => {
  const rows = pricingGroups(providers, { 'observability-evals': {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.match(claims.opik.pricing.scope.usage_rate, /\$5 per additional 100,000 spans/);
  assert.match(claims.langsmith.pricing.scope.usage_rate, /0\.005 LSU per extra base trace/);
  assert.match(claims.neomundi.pricing.scope.entry_plan, /CHF 0\.0075/);
  assert.equal(claims.neomundi.free_access.value, 'trial');
  assert.match(claims.noveum.free_access.scope.included, /one-time/);
  for (const id of ['phoenix', 'promptfoo', 'agent-inspect']) {
    assert.match(claims[id].pricing.scope.entry_plan, /^Self-hosted/);
    assert.equal(claims[id].free_access.value, 'free_software');
  }
  assert.match(claims['terminal-bench'].pricing.scope.entry_plan, /^Unknown/);
  assert.equal(claims['terminal-bench'].free_access.value, 'free_listing');
});

test('tool and MCP prices distinguish calls, connected users, MAUs and conditional offers', () => {
  const rows = pricingGroups(providers, { 'tools-mcp': {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.match(claims.arcade.pricing.scope.usage_rate, /0\.01 per call/);
  assert.match(claims.composio.pricing.evidence.url, /pricing\/platform/);
  assert.match(claims.pipedream.pricing.scope.entry_plan, /billed annually.*monthly.*external users/);
  assert.match(claims.workos.pricing.scope.billing_unit, /MAUs/);
  assert.equal(claims.openany.free_access.value, 'intro_credit');
  assert.equal(claims['api-market-mcp-gateway'].free_access.value, 'trial');
  assert.match(claims.klavis.pricing.scope.entry_plan, /Unknown.*BYO/);
  assert.equal(claims.ontoloop.free_access.value, 'unknown');
  assert.equal(claims.ontoloop.pricing.verified_at, null);
});

test('voice prices separate signup credit, simultaneous calls and metered minutes', () => {
  const rows = pricingGroups(providers, { 'voice-agents': {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.equal(claims['retell-ai'].free_access.value, 'intro_credit');
  assert.match(claims['retell-ai'].free_access.scope.included, /\$10 signup credit/);
  assert.match(claims.dial.free_access.scope.included, /12 consecutive months of account inactivity/);
  assert.match(claims['elevenlabs-agents'].pricing.scope.usage_rate, /0\.08.*0\.16/);
  assert.match(claims.livekit.pricing.scope.entry_plan, /5,000 minutes and 20 concurrent sessions/);
  assert.equal(claims.pipecat.free_access.value, 'free_software');
  assert.match(claims.pipecat.pricing.scope.usage_rate, /0\.01 per active minute.*0\.0005 per reserved minute/);
  assert.match(claims.vapi.pricing.scope.usage_rate, /0\.05\/min for hosting plus model costs/);
});

test('inbox prices distinguish inbound processing, shared email quotas and account fees', () => {
  const rows = pricingGroups(providers, { inbox: {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.match(claims.agentmail.free_access.scope.included, /100 emails\/day and 3,000\/month/);
  assert.match(claims['cloudflare-email-routing-workers'].pricing.scope.usage_rate, /0\.30.*requests.*0\.02.*CPU ms/);
  assert.match(claims['mailgun-routes'].free_access.scope.included, /1 inbound route.*Inbound volume Unknown/);
  assert.match(claims.nitrosend.pricing.scope.usage_rate, /extra sends.*Inbound rate Unknown/);
  assert.match(claims.nylas.pricing.scope.usage_rate, /2\.25.*Unknown on Essentials.*Pro.*0\.40.*Agent Account/);
  assert.match(claims['postmark-inbound'].pricing.scope.entry_plan, /Pro.*16\.50.*Basic plan excludes inbound/);
  assert.match(claims['resend-inbound'].free_access.scope.included, /Sent and received mail share/);
});

test('agent file storage distinguishes conflicting allowances, paid usage, beta and self-hosting', () => {
  const rows = pricingGroups(providers, { 'agent-file-storage': {} })[0].providers;
  const claims = Object.fromEntries(rows.map(p => [p.id, p.claims]));
  assert.deepEqual(providers.find(p => p.id === 'archil').coverage.categories, ['sandboxes']);
  assert.match(claims.flashdrive.free_access.scope.included, /pricing page and homepage.*5 GB.*billing and storage docs.*10 GB/);
  assert.equal(claims.mountable.free_access.value, 'paid_only');
  assert.equal(claims.mountable.free_access.card_required, 'yes');
  assert.equal(claims.agentdrive.free_access.value, 'free_plan');
  assert.equal(new URL(claims.agentdrive.pricing.evidence.url).hostname, 'useagentdrive.com');
  const beta = rows.find(p => p.id === 'ctxfs');
  const view = providerClaims(beta, { items: [] }, '2026-12-26');
  assert.equal(view.access.known, true);
  assert.equal(view.access.ongoing, false);
  assert.equal(claims.ctxfs.free_access.card_required, 'no');
  assert.match(claims.ctxfs.free_access.scope.included, /beta.*quota is Unknown.*pricing is Unknown/);
  assert.equal(claims.tigerfs.free_access.value, 'free_software');
});

test('inbox guide retains exact pricing evidence for the reviewed plans and feature limits', async () => {
  const { agentEmailInboxesDataset, agentEmailInboxesRecords } = await import('../../site/src/lib/agent-email-inboxes.mjs');
  const rows = agentEmailInboxesDataset(providers).rows;
  for (const { id, facts } of rows) {
    const claims = providers.find(p => p.id === id).claims;
    for (const [name, field] of [['pricing', 'pricing'], ['free', 'free_access']]) {
      assert.equal(facts[name].evidence[0]?.verified_at, claims[field].verified_at, id + '.' + name);
    }
    for (const record of agentEmailInboxesRecords.filter(r => r.provider === id)) {
      if (record.saved_refs?.some(ref => ['pricing', 'free_access'].includes(ref.field))) {
        assert.equal(facts[record.field].state, 'partial', id + '.' + record.field);
      }
    }
  }
});

test('Sandscale pricing retains both plan references used by the sandbox secrets guide', () => {
  const { records } = JSON.parse(fs.readFileSync(new URL('../../site/src/data/sandbox-secrets-claims.json', import.meta.url)));
  const plan = providers.find(p => p.id === 'sandscale').claims.pricing;
  for (const field of ['injection', 'audit']) {
    const record = records.find(r => r.provider === 'sandscale' && r.field === field);
    assert.deepEqual(record.saved_refs, [{ field: 'pricing', path: 'scope.security', quote: plan.scope.security }]);
  }
  assert.match(plan.scope.security, /Vault for secrets.*30 days.*90 days/);
});
