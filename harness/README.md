# Benchmark harness

This harness reproduces browser and sandbox workloads and evaluates synthetic memory and inbox fixtures. See [methodology](../docs/METHODOLOGY.md) for timing definitions and limitations.

## Offline checks

From the repository root, using Bun 1.4.5, Node.js 22 or newer and Python 3:

```sh
cd harness
bun install --frozen-lockfile
cd ..
node --test harness/tests/*.test.mjs scripts/tests/*.test.mjs
python3 -m unittest discover -s harness/tests -p 'test_*.py'
node harness/memory/replay.mjs
node harness/inbox/replay.mjs
```

These checks use fixtures and mocked provider responses. They do not need credentials or make provider requests. The site build also verifies exported benchmark snapshots and rendered comparisons.

## Browser reproduction

Install the harness dependencies above. Choose exactly one supported adapter from `harness/browsers/adapters.mjs` and provide its credential variables through your environment. For example, the Browserless adapter reads `BROWSERLESS_TOKEN`; Browserbase additionally needs `BROWSERBASE_PROJECT_ID`. Do not place credential values in shell history or commit them.

After reviewing the selected provider's pricing and limits, run:

```sh
BENCH_ALLOW_PAID=1 BENCH_RUNS=10 BENCH_OUTPUT_DIR=./results/browser node harness/browsers/run.mjs browserless
```

The command makes live provider and reference-page requests and can incur charges. Remote CDP connections use Playwright; no local browser installation is needed. `BENCH_RUNS` accepts 1–10. Fewer than ten samples are diagnostics. The fixture is `https://agentinfraindex.com/fixture.html`; adapters that allow a custom fixture use `FIXTURE_URL`. Release failures stop the batch and must be investigated before another run.

## Sandbox reproduction

Create a Python virtual environment and install the pinned requirements:

```sh
python3 -m venv .venv
.venv/bin/pip install -r harness/requirements.txt
BENCH_ALLOW_PAID=1 BENCH_RUNS=10 BENCH_OUTPUT_DIR=./results/sandbox .venv/bin/python harness/sandboxes/run.py e2b
```

Set the selected adapter's environment variables first; `harness/sandboxes/run.py` lists the accepted provider IDs and variables. Use only your own account. Each sample creates a resource and attempts cleanup even after a workload failure. The command may install a package inside the remote sandbox as part of its timed workload.

## Results and publication

Use an explicit ignored output directory such as `results/`. Results contain sample timings, classified errors, dates and a methodology version. Inspect error text for private information before sharing. The public site consumes `data/runs/` and immutable, content-addressed `data/published-benchmarks/` snapshots. A new reproduction is not automatically published: submit it for review with the exact workload, date, all samples and limitations. See [CONTRIBUTING.md](../CONTRIBUTING.md).

Agent Infra Index — hello@agentinfraindex.com
