# Agent Infra Index

Agent Infra Index (AII) is an independent directory of developer tools and infrastructure for AI agents. It combines dated, source-linked listings with reproducible browser and sandbox measurements. Visit https://agentinfraindex.com.

## Build and run

Use Node.js 22 or newer, npm and Python 3. From the repository root:

```sh
cd site
npm ci
npm run build
npm run dev
```

The build validates and exports data before generating the Astro site, then checks rendered pages and produces Markdown, CSV and JSON downloads. Run the build before the development server so its generated exports exist. `npm run preview` previews the static output. No provider credentials are required to build or test offline.

## Repository layout

- `site/`: Astro pages, components, public guides and optional read-only Pages Functions.
- `providers.json`: canonical public directory; the build synchronizes `site/src/data/providers.json`.
- `data/coverage/`: public category taxonomy and provider category memberships.
- `data/published-benchmarks/`: dated, content-addressed public measurement snapshots.
- `data/runs/`: public result records derived from those snapshots for site rendering.
- `harness/`: browser and sandbox workloads, synthetic memory and inbox evaluators, and tests.
- `scripts/`: public data exports, page validation and release checks.
- `docs/METHODOLOGY.md`: measurement interpretation and reproduction limits.

## Data format

`providers.json` is an array. Each listing has a unique `id`, `name`, `category`, `homepage`, `pricing_url`, and `claims`. Each claim records `value`, `status`, `verified_at`, `review_after` and `evidence` with a dated public source URL. Required claims are `pricing`, `free_access`, `agent_instructions` and `description`. Inspect an existing listing and the validator in `site/src/lib/claims.mjs` before editing. Unknowns must remain unknown.

`data/coverage/categories.json` defines category IDs, display labels, workload scopes and aliases. `data/coverage/registry.json` maps each `provider_id` to its categories and public status. Add both a listing and its registry entry. `site/src/data/jobs.json`, `capabilities.json`, `category-introductions.json`, `changes.json` and the `*-claims.json` files supply public guides and dated changes. `featured.json` is empty in this release.

A benchmark snapshot contains `schema_version`, `week`, `provider`, `result` and `method`. Results contain measurement date, workload kind, methodology version, requested sample count, individual samples and summaries. Content hashes identify snapshots; do not edit historical measurements in place. A corrected reproduction should be a new dated record with its method and limitations. `data/runs/` contains only the published result projection, without account or execution identifiers.

## Benchmarks and reproduction

See [harness/README.md](harness/README.md) for commands and [methodology](docs/METHODOLOGY.md) for interpretation. Browser workloads create a session, load the fixture and a reference page, extract titles, take a screenshot and release the session. Sandbox workloads create a sandbox, install a package, perform CPU and file I/O work, then destroy it. Memory and inbox replay commands use synthetic fixtures entirely offline.

Live reproduction uses your own credentials, can incur provider charges, and requires an explicit provider selection and `BENCH_ALLOW_PAID=1`. Live runs are never part of CI. Keep new raw output in an ignored directory and review it before proposing public data. No unattended benchmark scheduling is included.

## Optional hosting

The generated `site/dist/` can be served by a static host. Read-only functions in `site/functions/` additionally support Cloudflare Pages API, MCP, filtered search and Markdown negotiation. Their data is generated during the build. Static development and preview do not execute these functions; query-driven task search and recommendation filters need the Pages Functions runtime. Inquiry collection, signup embeds and analytics are disabled in this release.

`site/wrangler.toml` keeps the project name and has commented example bindings with placeholders. If extending the site to use KV or D1, create your own resources and replace `YOUR_KV_NAMESPACE_ID` and `YOUR_D1_DATABASE_ID` before enabling those sections. The included read-only functions do not require either binding. Configure credentials through your hosting environment; never commit them.

## Contributing and governance

Read [CONTRIBUTING.md](CONTRIBUTING.md). We welcome developer infrastructure listings, dated source corrections, benchmark reproductions and bug fixes. Listings cannot be bought. All merges to `main` require maintainer approval through code owner review and passing CI.

Repository administrators must create the CODEOWNERS team with visible membership and write access, then configure a branch protection rule or ruleset requiring code owner approval and the `build` and `secret-scan` checks. These settings cannot be enforced by files alone.

## Licenses and contact

Code: [Apache License 2.0](LICENSE). Data in `data/`, `site/src/data/` and the canonical `providers.json`: [CC BY 4.0](LICENSE-DATA.md), with attribution **Agent Infra Index, agentinfraindex.com**.

Agent Infra Index — hello@agentinfraindex.com
