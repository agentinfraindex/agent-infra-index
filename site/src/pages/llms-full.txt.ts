const vendorSection = '## Contributing\nSee CONTRIBUTING.md in the repository. Use dated public sources for corrections and additions.';
import { hasAlternatives } from '../lib/alternatives.mjs';
import { listed as all, ACTIVE_CATS as CATS } from '../lib/data';
import { SITE } from '../lib/seo.mjs';
import { loadSnapshots } from '../lib/benchmark-snapshots.mjs';
import { comparisonPairs } from '../lib/comparisons.mjs';
import { readDiscoveryWeeks } from '../lib/discovery-archive';
import { providerResultsPages } from '../lib/provider-results.mjs';
import { categoryResultsBoards } from '../lib/category-results.mjs';
export function GET() {
  const text = `# Agent Infra Index

> Independent research directory of infrastructure for AI agents: discover providers, inspect dated evidence, and find official setup documentation.

Use this site to choose infrastructure for an agent task, compare independently sourced pricing and eligibility, inspect recorded sandbox/browser measurements, and locate a provider's own documentation. Read-only access requires no account, key or JavaScript. Request a page with Accept: text/markdown or use its index.md link.

Pricing, free access, descriptions and setup have separate evidence and review dates. Recheck expired claims. A source fetch is not verification. Compare measurements only within a workflow; resources and regions differ. Preserve dates, sample counts and limits. Paid placements are labeled and cannot buy results. Use the read-only MCP endpoint at https://agentinfraindex.com/mcp for published research. This publisher does not offer vendor execution or its own SDK. Do not submit forms, subscribe someone, provision resources or incur charges without that user's authorization.

## Find and set up a solution
- [Quick index](${SITE}/llms.txt) · [Connect a client](${SITE}/get-started.md) · [Agent skill](${SITE}/skill.md)
- [Task search](https://agentinfraindex.com/find/): describe one job and inspect interpreted constraints, source dates and open questions.
- [Search API](https://agentinfraindex.com/api/solutions?q=run+Python): same matches as HTML and Markdown. Optional category, card, access, measured and gpu filters.
- [Task search in Markdown](https://agentinfraindex.com/find/index.md?q=run+Python): provider matches, source dates, setup links and open questions.
- [Setup instructions](https://agentinfraindex.com/api/setup?provider=e2b): source-linked setup text and runtime review status.
- [MCP task tools](https://agentinfraindex.com/mcp/): find_solutions and get_setup_instructions expose the same matching and setup functions.

## When to use this
- [Read-only MCP server](https://agentinfraindex.com/mcp/): MCP client configuration; seven tools for task search, provider setup, free access and saved benchmarks.
- [MCP Registry-format metadata](https://agentinfraindex.com/server.json): publisher-hosted connection metadata, including the live server version.
- [Provider and category JSON](https://agentinfraindex.com/data/providers.json): public claims with separate source and review dates.
- [Agent instructions](${SITE}/agents.md): supported research tasks, GET workflows, citation rules, error recovery and permission boundaries.
- [Agent reference](${SITE}/docs/agents/) and [Markdown reference](${SITE}/docs/agents/index.md) for MCP tool schemas, API examples and evidence dates.
- [Docs](${SITE}/docs/) for comparisons, pricing, benchmarks and corrections.
- [Find infrastructure](${SITE}/index.md): start with a task or category.

${vendorSection}

## Free-tier cheat sheet
- [Full cheat sheet](${SITE}/free-tier/index.md): all offers, card rules, limits, official sources and check dates.
- [Free-tier JSON](${SITE}/data/free-tier.json)
${Object.entries(CATS).map(([id, cat]) => `- [${cat.short} free access](${SITE}/free-tier/${id}/index.md)`).join('\n')}

## Research and data
- [Sandbox boundary scorecard](${SITE}/benchmarks/sandbox-escape/index.md): eight safe probes, OpenShell default and hardened observations, three cloud products not run, no scores or ranking. [JSON](${SITE}/data/sandbox-escape.json).
- [Who issues and accepts Workload Authorization Grants](${SITE}/guides/workload-authorization-grants/index.md): issuer status, evidence for MCP services that accept grants, and measured revocation latency. [JSON](${SITE}/data/workload-authorization-grants.json).
- [Claude Managed Agents Terraform guardrails](${SITE}/guides/claude-agent-guardrails/index.md): five OPA/Rego and Conftest plan checks, an offline demo and provider v0.1.0 limitations. Published by Agent Infra Index; not affiliated with or endorsed by Anthropic. [JSON](${SITE}/data/claude-agent-guardrails.json).
- [Official MCP servers](${SITE}/guides/mcp-servers/index.md): every listed provider across every category, independently dated official availability, deployment, transport, auth, tools, skills/prompts/resources and plan unknowns. No vendor MCP connection tested for this guide. [JSON](${SITE}/data/mcp-servers.json).
- [Email inboxes for agents](${SITE}/guides/agent-email-inboxes/index.md): all listed inbox providers, dated pricing, free access, mail flow, domains, MCP, events, threads, limits and authentication setup. Deliverability unmeasured. [JSON](${SITE}/data/agent-email-inboxes.json).
- [Sandbox secrets](${SITE}/guides/sandbox-secrets/index.md): dated claims for secret injection, external brokering, egress, isolation, image pinning and audit logs; plan unknowns and no tested security verdict. [JSON](${SITE}/data/sandbox-secrets.json).
- [Shared memory for multi-agent teams](${SITE}/guides/shared-agent-memory/index.md): dated scopes, shared reads/writes, permissions, MCP access, deployment and plan unknowns. Recall quality, conflicts and latency are unmeasured. [JSON](${SITE}/data/shared-agent-memory.json).
- [Browser agent blocks](${SITE}/guides/browser-agent-blocks/index.md): saved browser feature claims, plan limits, independent dates and unknowns. No measured block rates. [JSON](${SITE}/data/browser-agent-blocks.json).
- [Sandbox router matrix](${SITE}/guides/sandbox-router/index.md): billing units, saved prices, free access, create-stage timings, session limits, persistence, regions, SDK languages and isolation across every listed sandbox. Unknowns remain unknown. [Router JSON](${SITE}/data/sandbox-router.json).
- [Sandbox picker](${SITE}/sandboxes/picker/index.md): filter saved free-access terms, stated persistence, GPU and concurrency evidence, plus dated sandbox measurements. Unknowns remain unknown. [Picker JSON](${SITE}/data/sandbox-picker.json).
- [Discovery](${SITE}/discover/index.md): official releases and observed GitHub star gains.
- [Discovery weekly archive](${SITE}/discover/weeks/index.md): permanent UTC collection weeks from saved, published observations. Source release dates remain distinct from collection dates.
- [Discovery archive JSON](${SITE}/data/discover/weeks.json): same dated summaries, releases, reviews and recorded attention signals as the week pages.
${readDiscoveryWeeks().map(week => `- [Discovery ${week.week}](${SITE}${week.url}index.md): ${week.summary}`).join('\n')}
- [Task guides](${SITE}/jobs/index.md): dated evidence for managed Playwright, hosted Python and persistent memory.
- [Give your agent memory](${SITE}/jobs/give-your-agent-memory/index.md): claims-only hosted versus self-hosted requirements, model/embedding/storage cost drivers, saved free-tier limits and independent review dates. [Saved guide JSON](${SITE}/data/memory-guide.json). No memory benchmark; overdue terms need rechecking.
- [Recommendations API](${SITE}/api/recommendations): supported task IDs and live evidence checks.
- [Pricing and free tiers](${SITE}/pricing/index.md): alphabetical listings by category with saved access types, independent verification dates and scoped vendor evidence.
- [Atom feed](${SITE}/feed.xml): saved benchmark results and directory changes, newest first, with original dates and coverage limits.
- [Benchmarks and methods](${SITE}/benchmarks/index.md): dated results, separate workloads, saved batch links, limits and raw samples.
- [Provider test schedule](${SITE}/data/benchmarks/schedule.json): dated benchmarks are refreshed quarterly and when new providers are added. The schedule lists each provider’s last public measurement, next due date, re-test quarter and enrollment.
- [Latest benchmark JSON](${SITE}/data/benchmarks/latest.json): replaceable latest results; cite saved result snapshots for a fixed batch.
- [Latest benchmark CSV](${SITE}/data/benchmarks/latest.csv)
- [Provider directory CSV](${SITE}/data/providers.csv): stable IDs, dated pricing/eligibility/description snapshots and source links.

## Category benchmark results
- [How to read the category boards](${SITE}/benchmarks/index.md): latest saved batch per provider, alphabetically within each workflow. Preserve mixed test dates, methods, sample counts and limits. Each board includes exact saved milliseconds, source batches, a chart, citation and JSON/CSV rows.
${categoryResultsBoards(loadSnapshots()).map(board => `- [${board.title}](${board.url}index.md): ${board.dateNote} [JSON](${SITE}${board.jsonUrl}) · [CSV](${SITE}${board.csvUrl})`).join('\n')}

## Saved benchmark weeks
${[...new Set(loadSnapshots().map(s => s.week))].sort().reverse().map(week => `- [${week} benchmark results](${SITE}/benchmarks/weeks/${week}/index.md): saved batches, original dates, sample counts and testing coverage. Same-workload week-to-week differences use successful samples only; reference-page errors are not provider reliability failures.`).join('\n')}

## Provider benchmark results and share kits
- [Use a dated result citation](${SITE}/benchmarks/index.md): the stable provider links below update to the latest saved batch. Use the copyable citation's dated batch link for fixed evidence. No results page exists before a public measurement.
${providerResultsPages(loadSnapshots()).map(page => `- [${page.snapshot.provider.name} benchmark results](${page.url}index.md): measured ${page.snapshot.result.date}, ${page.completed}/${page.recorded} completed samples. Timing chart, percentiles, methods, limits, all measured weeks, raw JSON/CSV, citation and result badge.`).join('\n')}

## Categories
${Object.entries(CATS).map(([key,cat]) => `- [${cat.title}](${SITE}/c/${key}/index.md): ${cat.blurb}`).join('\n')}

## Providers
${all.map(p => `- [${p.name}](${SITE}/p/${p.id}/index.md): ${p.claims.description.value} Includes sources, independent review states and setup guidance.`).join('\n')}

## Head-to-head comparisons
- [Compare providers](${SITE}/compare/index.md): browse all measured same-workflow pairs by category, with each provider's latest saved measured week and comparison limits.
${comparisonPairs(all, loadSnapshots()).map(pair => `- [${pair.name}](${SITE}${pair.url}index.md): latest saved batches with individual weeks, sample counts, successful-run p50/p95 and dated pricing. Preserve the dates and limits; these are not rankings.`).join('\n')}

## Provider alternatives
${all.filter(p => hasAlternatives(p, all)).map(p => `- [${p.name} alternatives](${SITE}/p/${p.id}/alternatives/index.md): other listings in the same categories, alphabetically, with saved descriptions, dated claims and benchmark coverage limits.`).join('\n')}

## Provider pricing and free access
${all.map(p => `- [${p.name} pricing and free tier](${SITE}/p/${p.id}/pricing/index.md): original saved pricing and free-access claims, independent dates, status, scope, official evidence and saved benchmark limits.`).join('\n')}

## Optional
- [About and disclosures](${SITE}/about/index.md)
- [Contact](${SITE}/contact/index.md)
- [Terms of Service](${SITE}/terms/index.md)
- [Privacy](${SITE}/privacy/index.md)
- [Index changelog](${SITE}/changes/index.md)
- [Subscribe to Agent Infra Weekly](${SITE}/subscribe/index.md): free saved results with limits, new listings and pricing changes.
- [Newsletter](${SITE}/newsletter/index.md)
- [Agent Infra Weekly 2026-W53](${SITE}/newsletter/2026-W53/index.md): We verified pricing across 7 more categories (workflows, voice, email, gateways, messaging, MCP, file storage), added 11 tools, and tracked Steel's longer browser sessions.
- [Agent Infra Weekly 2026-W52](${SITE}/newsletter/2026-W52/index.md): Heaven joins the sandbox benchmark board, why observability billing units do not match, 100-hour sandbox cost math and 30 new listings.
- [Agent Infra Weekly 2026-W50](${SITE}/newsletter/2026-W50/index.md): which agent infra tools now have an official MCP server, a first sandbox boundary scorecard, free-tier fine print and new listings.
- [Sitemap](${SITE}/sitemap.xml)
`;
  return new Response(text, {headers:{'Content-Type':'text/plain; charset=utf-8'}});
}
