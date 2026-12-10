import { workloadAuthorizationGrants } from './workload-authorization-grants.mjs';
import { claudeAgentGuardrails } from './claude-agent-guardrails.mjs';
import { mcpServers } from './mcp-servers.mjs';
import { agentEmailInboxes } from './agent-email-inboxes.mjs';
import { sandboxSecrets } from './sandbox-secrets.mjs';
import { sharedAgentMemory } from './shared-agent-memory.mjs';
import { browserAgentBlocks } from './browser-agent-blocks.mjs';
import capabilities from "../data/capabilities.json" with { type: "json" };
import { publicDirectory } from "./public-directory.mjs";
import { sandboxPickerDataset } from "./sandbox-picker.mjs";
import { sourceContext } from "./claims.mjs";
import { decisionDataset } from "./decision-data.mjs";

export function solutionDataset(providers, categories, snapshots, boards) {
  const directory = publicDirectory(
    providers,
    categories,
    new Date().toISOString(),
  );
  const picker = sandboxPickerDataset(providers, boards.sandboxes?.rows ?? []);
  return {
    schema_version: 1,
    categories: directory.categories,
    jobs: decisionDataset(providers, snapshots),
    referenceGuides: [workloadAuthorizationGrants, claudeAgentGuardrails, mcpServers, agentEmailInboxes, browserAgentBlocks, sharedAgentMemory, sandboxSecrets],
    providers: directory.providers.map((provider) => {
      const original = providers.find((item) => item.id === provider.id);
      const row = picker.rows.find((item) => item.id === provider.id);
      return {
        ...provider,
        contexts: original.freshness?.contexts ?? sourceContext(original),
        facets: row?.facets ?? {},
        capabilities: capabilities.records.filter(record => record.provider === provider.id),
        measurement:
          Object.values(boards)
            .flatMap((board) => board?.rows ?? [])
            .find((row) => row.provider === provider.id) ?? null,
      };
    }),
  };
}
