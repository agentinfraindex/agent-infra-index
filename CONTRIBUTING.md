# Contributing to Agent Infra Index

We accept tool listing additions and corrections, benchmark reproductions, data fixes backed by dated public sources, and bug fixes. Scope is developer tools and infrastructure for AI agents only. Consumer applications are out of scope.

## Propose a listing or correction

Open the relevant issue form or send a pull request. Edit the root `providers.json`, not its generated mirror. Include a stable lowercase `id`, `name`, valid `category`, `homepage`, `pricing_url`, and all four claims: `pricing`, `free_access`, `agent_instructions`, `description`. Each claim needs `value`, `status`, `verified_at`, `review_after`, and an `evidence` object with the source fields required by `site/src/lib/claims.mjs`. Follow a current listing for the exact schema. Add the matching `provider_id`, categories and public status to `data/coverage/registry.json`.

Every factual claim needs a public source URL and the date checked. Prefer official documentation and pricing pages. Mark unknowns as unknown rather than guessing. Do not use unverifiable superlatives such as “best”, “fastest” or “leading”. No paid placement, sponsored language or purchased listings are accepted. Listings cannot be bought.

## Reproduce measurements

Follow [the harness instructions](harness/README.md). Include the methodology version, date, requested and recorded sample counts, successful and failed samples, source links and limitations. Do not mix workload types or methodology versions. Keep failed samples; do not select only favorable runs. Remove credentials, account identifiers, personal information and raw vendor responses before sharing results.

## Code changes

Match the existing style and formatting. Keep dependencies minimal. Run `bun install --frozen-lockfile && bun run build` in `site/` and `bash scripts/check-public.sh` at the repository root. For harness changes, run the offline checks documented in `harness/README.md`. Add focused tests when behavior changes. Do not run live benchmarks as part of a pull request check.

## Review and independence

Vendor employees, contractors, investors and affiliates must disclose relevant conflicts of interest in their pull request. Review is vendor-neutral and evaluates evidence, relevance and reproducibility. All merges to `main` require approval from the maintainer through code owner review, and CI must pass. The repository administrator must enable these requirements in branch protection settings.

Never include secrets, tokens, private logs or personal information in issues or pull requests. Report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Pull request checklist

- [ ] The change is within developer infrastructure scope.
- [ ] Each factual claim has a dated public source; unknowns remain unknown.
- [ ] No unverifiable superlatives, paid placement or sponsored language.
- [ ] Relevant vendor employment or affiliation is disclosed.
- [ ] No secrets, tokens, personal information or account identifiers.
- [ ] The site build, public-release check and relevant offline tests pass.
- [ ] Changed data and documentation agree; measurement limitations are explicit.
- [ ] Maintainer code owner approval and passing CI are required before merge.

No DCO or sign-off is required. By contributing, you license code under Apache-2.0 and data under CC BY 4.0, consistent with the repository licenses. You must have the right to contribute the material.

Agent Infra Index — hello@agentinfraindex.com
