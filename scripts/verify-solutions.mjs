import fs from "node:fs";
import assert from "node:assert/strict";
import {
  findSolutions,
  getSetupInstructions,
} from "../site/src/lib/solutions.mjs";
import { solutionResponse } from "../site/src/lib/solution-request.mjs";
import { callTool } from "../site/src/lib/mcp.mjs";
const dist = process.argv[2] ?? "site/dist";
const read = (path) => fs.readFileSync(`${dist}/${path}`, "utf8");
const data = JSON.parse(read("data/solutions.json"));
const bundle = JSON.parse(
  fs.readFileSync(
    new URL("../site/src/data/mcp.generated.json", import.meta.url),
    "utf8",
  ),
);
assert.deepEqual(bundle.solutions, data);
const now = new Date();
for (const query of [
  "run Python without a credit card",
  "Playwright browser",
  "give my agent an inbox",
  "remember customers across conversations",
  "sandbox persistent disk",
  "free sandbox 10 concurrent sandboxes",
  "sandbox encrypted storage",
  "cloudbrowser saved browser profile",
  "browser in eu region",
]) {
  const answer = findSolutions(data, query, {}, now);
  assert.ok(answer.total_candidates > 0, query);
  const response = await solutionResponse(
    new Request(
      `https://agentinfraindex.com/api/solutions?q=${encodeURIComponent(query)}`,
    ),
    { fetch: async () => Response.json(data) },
    false,
    now,
  );
  assert.deepEqual(await response.json(), answer);
  const mcp = callTool("find_solutions", { query }, bundle);
  assert.deepEqual(mcp.requirements, answer.requirements);
  assert.deepEqual(mcp.results, answer.results);
}
for (const provider of data.providers) {
  assert.deepEqual(Object.keys(provider.contexts).sort(), [
    "agent_instructions",
    "description",
    "free_access",
    "pricing",
  ]);
  const setup = getSetupInstructions(data, provider.id, now);
  assert.ok(setup.instructions && setup.status && setup.source_url);
  assert.equal(
    setup.verified_at,
    provider.claims.agent_instructions.verified_at,
  );
}
const html = read("find/index.html");
assert.ok(html.includes('id="solution-results"') && html.includes('name="q"'));
assert.ok(read("index.html").includes('action="/find/"'));
for (const file of ["docs/index.html", "llms.txt", "agents.md"])
  assert.ok(read(file).includes("/api/solutions"));
assert.ok(
  read("sitemap.xml").includes("<loc>https://agentinfraindex.com/find/</loc>"),
);
assert.ok(fs.existsSync(`${dist}/find/index.md`));
assert.doesNotMatch(
  JSON.stringify(data),
  /reservations|account_allowance|private_note|BROWSER_USE_API_KEY/,
);
console.log(
  `Solutions: nine real task queries, HTML/API/MCP data agreement and ${data.providers.length} source-dated setup guides verified.`,
);
