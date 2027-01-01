import { workloadAuthorizationGrants } from '../lib/workload-authorization-grants.mjs';
import { claudeAgentGuardrails } from '../lib/claude-agent-guardrails.mjs';
import { mcpServers } from '../lib/mcp-servers.mjs';
import { agentEmailInboxes } from '../lib/agent-email-inboxes.mjs';
import { sandboxSecrets } from '../lib/sandbox-secrets';
import { sharedAgentMemory } from '../lib/shared-agent-memory';
import { browserAgentBlocks } from '../lib/browser-agent-blocks.mjs';
import { hasAlternatives } from '../lib/alternatives.mjs';
import { loadSnapshots, snapshotSlug } from '../lib/benchmark-snapshots.mjs';
import { all, listed, CATS } from '../lib/data';
import { jobs, jobsIndexUpdated, jobUpdated } from '../lib/decision-data.mjs';
import { SITE } from '../lib/seo.mjs';
import { memoryGuide } from '../lib/memory-guide';
import { sandboxPicker } from '../lib/sandbox-picker.mjs';
import { sandboxRouter } from '../lib/sandbox-router.mjs';
import { comparisonPairs } from '../lib/comparisons.mjs';
import { readDiscoveryWeeks } from '../lib/discovery-archive';
import { reuseUpdated } from '../lib/benchmark-reuse.mjs';
import { providerResultsPages, providerResultsUpdated } from '../lib/provider-results.mjs';
import { categoryResultsBoards, categoryResultsUpdated, boardEmbedsUpdated } from '../lib/category-results.mjs';
export function GET() {
  const snapshots = loadSnapshots();
  const resultsPages = providerResultsPages(snapshots);
  const boards = categoryResultsBoards(snapshots);
  const weeks = [...new Set(snapshots.map(s => s.week))];
  const paths = ['/', '/about/', '/find/', '/docs/', '/docs/agents/', '/mcp/', '/contact/', '/terms/', '/privacy/', '/benchmarks/', '/changes/', '/newsletter/', '/newsletter/2026-W53/', '/newsletter/2026-W52/', '/newsletter/2026-W50/', '/subscribe/', '/submit/', '/sponsor/', ...Object.keys(CATS).map(c => `/c/${c}/`), ...all.map(p => `/p/${p.id}/`), ...weeks.map(week => `/benchmarks/weeks/${week}/`), ...snapshots.map(s => `/benchmarks/results/${snapshotSlug(s)}/`)];
  paths.push('/free-tier/', ...Object.keys(CATS).map(id => `/free-tier/${id}/`));
  paths.push(...resultsPages.map(page => page.path));
  paths.push(...boards.map(board => board.path));
  paths.push('/compare/', ...comparisonPairs(all, snapshots).map(pair => pair.url));
  paths.push(...listed.filter(p => hasAlternatives(p, listed)).map(p => `/p/${p.id}/alternatives/`));
  paths.push('/discover/', '/jobs/', ...jobs.map(job => `/jobs/${job.id}/`));
  paths.push('/benchmarks/sandbox-escape/');
  paths.push('/guides/', mcpServers.url, claudeAgentGuardrails.url, workloadAuthorizationGrants.url);
  paths.push(memoryGuide.url);
  paths.push(sandboxPicker.url);
  paths.push(sandboxRouter.url);
  paths.push(browserAgentBlocks.url, sharedAgentMemory.url, sandboxSecrets.url, agentEmailInboxes.url);
  const discoveryWeeks = readDiscoveryWeeks();
  paths.push('/discover/weeks/', ...discoveryWeeks.map(week => week.url));
  paths.push('/pricing/', ...listed.map(p => `/p/${p.id}/pricing/`));
  // Dates come from published evidence or an explicit editorial update.
  // Collection attempts and ordinary rebuilds do not advance them.
  const updates = new Map<string, string | undefined>(snapshots.map(record => [
    `/benchmarks/results/${snapshotSlug(record)}/`, record.result.date,
  ]));
  updates.set('/benchmarks/sandbox-escape/', '2026-12-04');
  updates.set('/find/', '2026-11-28');
  updates.set('/privacy/', '2026-11-28');
  for (const week of discoveryWeeks) updates.set(week.url, week.updated);
  const archiveUpdated = discoveryWeeks.map(week => week.updated).sort().at(-1);
  if (archiveUpdated) for (const path of ['/', '/discover/', '/discover/weeks/']) updates.set(path, archiveUpdated);
  updates.set('/jobs/', jobUpdated({ id: 'jobs', updated: jobsIndexUpdated }));
  for (const job of jobs) updates.set(`/jobs/${job.id}/`, jobUpdated(job));
  // These pages include task-guide navigation. Use its editorial date, not build time.
  const guideDate = jobs.map(job => jobUpdated(job)).sort().at(-1);
  for (const path of ['/pricing/', '/compare/', ...Object.keys(CATS).map(cat => `/c/${cat}/`),
    ...listed.filter(provider => jobs.some(job => job.options.some(option => option.id === provider.id)))
      .flatMap(provider => [`/p/${provider.id}/`, `/p/${provider.id}/pricing/`]),
    ...comparisonPairs(all, snapshots).map(pair => pair.url)]) updates.set(path, guideDate);
  for (const week of weeks) {
    updates.set(`/benchmarks/weeks/${week}/`, [reuseUpdated, providerResultsUpdated, ...snapshots.filter(record => record.week === week)
      .map(record => record.result.date)].sort().at(-1));
  }
  const latestMeasurement = snapshots.map(record => record.result.date).sort().at(-1);
  if (latestMeasurement) updates.set('/benchmarks/', [reuseUpdated, latestMeasurement].sort().at(-1));
  for (const page of resultsPages) {
    updates.set(page.path, page.updated);
    const providerPath = `/p/${page.slug}/`;
    updates.set(providerPath, [updates.get(providerPath), page.updated].filter(Boolean).sort().at(-1));
  }
  for (const board of boards) updates.set(board.path, board.updated);
  for (const path of ['/benchmarks/', '/compare/', ...boards.map(board => `/c/${board.category}/`)]) {
    updates.set(path, [updates.get(path), categoryResultsUpdated].filter(Boolean).sort().at(-1));
  }
  // The home charts and provider share kits follow their category's saved range.
  for (const board of boards) {
    for (const path of ['/', board.path, ...board.rows.map(row => new URL(row.results_url).pathname)]) {
      updates.set(path, [updates.get(path), board.updated, boardEmbedsUpdated].filter(Boolean).sort().at(-1));
    }
  }
  for (const path of ['/docs/', '/mcp/', '/terms/']) updates.set(path, '2026-11-27');
  for (const path of [memoryGuide.url, '/jobs/', '/docs/', '/c/memory/']) updates.set(path, memoryGuide.updated);
  for (const path of [sandboxPicker.url, '/jobs/', '/docs/', '/c/sandboxes/', '/free-tier/sandboxes/']) updates.set(path, new Date().toISOString().slice(0, 10));
  for (const path of [sandboxRouter.url, '/jobs/short-python-sandbox/', '/docs/', '/c/sandboxes/']) updates.set(path, sandboxRouter.updated);
  for (const path of [browserAgentBlocks.url, '/docs/', '/c/browser/']) updates.set(path, browserAgentBlocks.updated);
  for (const path of [sharedAgentMemory.url, '/docs/', '/c/memory/', '/jobs/give-your-agent-memory/', '/changes/']) updates.set(path, sharedAgentMemory.updated);
  for (const path of [sandboxSecrets.url, '/docs/', '/c/sandboxes/', '/guides/sandbox-router/', '/changes/']) updates.set(path, sandboxSecrets.updated);
  for (const path of [agentEmailInboxes.url, '/docs/', '/c/inbox/', '/changes/']) updates.set(path, agentEmailInboxes.updated);
  for (const path of [mcpServers.url, '/docs/', '/mcp/', '/changes/', ...Object.keys(CATS).map(cat => `/c/${cat}/`)]) updates.set(path, mcpServers.updated);
  for (const path of [claudeAgentGuardrails.url, '/docs/', '/mcp/', '/changes/']) updates.set(path, claudeAgentGuardrails.updated);
  for (const path of [workloadAuthorizationGrants.url, mcpServers.url, '/docs/', '/changes/']) updates.set(path, workloadAuthorizationGrants.updated);
  for (const path of ['/', '/mcp/', '/guides/', '/changes/']) updates.set(path, '2026-12-26');
  for (const path of ['/', '/docs/', '/docs/agents/', '/mcp/', '/changes/']) updates.set(path, '2027-01-01');
  // Price checks do not change the editorial dates of linked task guides.
  for (const provider of listed) {
    const checked = [provider.claims.pricing.reviewed_at, provider.claims.free_access.reviewed_at].filter(Boolean).sort().at(-1);
    if (!checked) continue;
    for (const path of ['/pricing/', '/free-tier/', `/p/${provider.id}/pricing/`, ...provider.coverage.categories.map(id => `/free-tier/${id}/`)]) {
      if (checked > (updates.get(path) ?? '')) updates.set(path, checked);
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(path => `<url><loc>${SITE}${path}</loc>${updates.has(path) ? `<lastmod>${updates.get(path)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
