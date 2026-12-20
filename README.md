# Agent Infra Index

**Find the infrastructure your agent needs. See the evidence behind each choice.**

Where can an agent run Python without a credit card? Which hosted browsers work with Playwright? Agent Infra Index helps builders and their agents turn a task into a shortlist, check dated sources, and get to the provider’s setup guide.

[Explore the index](https://agentinfraindex.com/) · [Compare providers](https://agentinfraindex.com/compare/) · [Use it with an agent](https://agentinfraindex.com/docs/) · [Contribute a correction](https://github.com/agentinfraindex/agent-infra-index/issues/new/choose)

[![Directory map showing how one agent can use infrastructure for code execution, browsers, memory, web data, voice, and other jobs.](docs/images/directory-map.png)](https://agentinfraindex.com/jobs/)

## Try it on a real decision

| What are you building? | Where to start |
| --- | --- |
| An agent that runs customer code | [Filter sandboxes by free access, persistence, GPU support, and measured startup](https://agentinfraindex.com/sandboxes/picker/) |
| An agent that needs a browser | [Compare saved browser measurements and inspect the samples](https://agentinfraindex.com/benchmarks/) |
| An agent that chooses its own tools | [Read the agent guide](https://agentinfraindex.com/llms.txt) or [connect via MCP](https://agentinfraindex.com/mcp/) |

Saved comparisons show the workload, date, sample size, and limits. A provider can be listed before it has a published measurement. Listings and benchmark results are independent of sponsorship.

<details>
<summary>See a provider comparison on mobile</summary>
<p><a href="https://agentinfraindex.com/compare/daytona-vs-e2b/"><img src="docs/images/mobile-comparison.png" width="320" alt="Daytona and E2B on a phone, showing each sandbox’s sample count, timing, measurement date, and caveats."></a></p>
</details>

## Make your first contribution

A corrected price or a clearer setup link is a good first contribution. Include the provider’s official source and the date you checked it. If the documentation leaves a detail unclear, say so.

- **Suggest a tool or fix a listing.** [Open a listing or correction form](https://github.com/agentinfraindex/agent-infra-index/issues/new/choose). A code change is optional.
- **Improve the directory.** Edit the root [provider catalog](providers.json) and its [category memberships](data/coverage/registry.json). The build updates the site’s catalog copy.
- **Reproduce a measurement.** Start with the [methodology](docs/METHODOLOGY.md) and [offline harness](harness/README.md). Include failed samples and the conditions of the run.

[Contribution guide](CONTRIBUTING.md) · [Community guidelines](CODE_OF_CONDUCT.md) · [Report a security issue](SECURITY.md)

## Run the site locally

Use Bun 1.4.5, Node.js 22 or newer, and Python 3. From the repository root:

```sh
cd site
bun install --frozen-lockfile
bun run build
bun run dev
```

Open the local address printed by Astro. The build generates the Markdown, JSON, and CSV downloads and checks the rendered comparisons. You can build the site and run the offline tests without provider accounts.

## Inside the repository

| Path | What you’ll find |
| --- | --- |
| [providers.json](providers.json) | Directory listings with independently dated pricing, free access, descriptions, and setup guidance |
| [data/published-benchmarks](data/published-benchmarks/) | Content-addressed, dated measurement snapshots |
| [harness](harness/) | Browser and sandbox workloads, synthetic fixtures, and reproduction instructions |
| [site](site/) | Astro pages, reader-facing guides, and read-only Pages Functions |
| [scripts](scripts/) | Data exports, page verification, and release checks |

### Hosting your own copy

Serve the generated `site/dist/` on a static host. On Cloudflare Pages, the included Functions also handle MCP, Markdown negotiation, and query-driven search. For your own project, run `npx wrangler pages deploy dist --project-name YOUR_PROJECT --branch main` from `site/` after building. The public configuration serves read-only requests without KV or D1. Hosted newsletter signup, inquiry collection, and analytics are specific to the official site.

If you extend the site with inquiry handling, supply your KV namespace ID, D1 database ID, and D1 database name through the environment. In a disposable release checkout, render `site/wrangler.toml` before deployment. The command validates all three settings before replacing the template.

```sh
cd site
umask 077
node ../scripts/render-pages-config.mjs YOUR_PROJECT > .wrangler-release.tmp &&
  mv .wrangler-release.tmp wrangler.toml &&
  npx wrangler pages deploy dist --project-name YOUR_PROJECT --branch main
```

Use `PAGES_KV_NAMESPACE_ID`, `PAGES_D1_DATABASE_ID`, and `PAGES_D1_DATABASE_NAME`. Keep the generated configuration out of commits.

### Deploy and live smoke test

`node scripts/deploy-pages.mjs` builds `site/`, deploys `site/dist` with `npx wrangler pages deploy dist --project-name agent-infra-index --branch main` from `site/`, and then runs the live smoke test. Wrangler looks for Pages Functions in `functions/` under its working directory, so deploying from the repository root would upload only static files. The script refuses to deploy if `site/functions/mcp.js` or `site/functions/_middleware.js` is missing. Use `--skip-build` to deploy an existing build, `--no-smoke` to skip the smoke test, and `--url` to smoke-test another host. It exits non-zero if the build, the deploy, or any smoke-test check fails.

`node scripts/verify-live.mjs` runs the smoke test on its own against `https://agentinfraindex.com`, or against another deployment with `--url`. It checks the home page, Markdown negotiation, MCP `initialize` and `tools/list`, the read-only `/api/solutions`, `/api/recommendations` and `/api/setup` endpoints, `/pricing/`, and `/data/pricing/web-data.json`. It retries with increasing delays (`--attempts`, `--delay`) and exits non-zero if any check still fails.

### Reuse and attribution

Code is available under [Apache 2.0](LICENSE). The catalog and published datasets are available under [CC BY 4.0](LICENSE-DATA.md). When reusing a result, credit **Agent Infra Index**, link to the dated batch, and keep the workload and sample size with the number.
