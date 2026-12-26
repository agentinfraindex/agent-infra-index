import { workloadAuthorizationGrants } from './workload-authorization-grants.mjs';
import { claudeAgentGuardrails } from './claude-agent-guardrails.mjs';
import { mcpServers } from './mcp-servers.mjs';
import { agentEmailInboxes } from './agent-email-inboxes.mjs';
import { sandboxSecrets } from './sandbox-secrets';
import { sharedAgentMemory } from './shared-agent-memory';
import { browserAgentBlocks } from './browser-agent-blocks.mjs';
import capabilities from "../data/capabilities.json" with { type: "json" };
import { publicDirectory } from "./public-directory.mjs";
import { sandboxPickerDataset } from "./sandbox-picker.mjs";
import { sourceContext } from "./claims.mjs";
import { decisionDataset } from "./decision-data.mjs";
import type { BenchmarkSnapshot, CategoryMap, ClaimKey, ProviderRecord } from './types';
import type { categoryResults } from './category-results.mjs';

interface Directory {
  categories: { id: string; title: string; description: string; source_url: string }[];
  providers: (Pick<ProviderRecord, 'id' | 'name' | 'pricing_url' | 'claims'> & {
    categories: string[];
    website: string;
    source_url: string;
    monthly_example?: {
      category: string;
      hours: number;
      usd: number | null;
      terms: string;
      verified_at: string | null;
      reviewed_at?: string | null;
      source_url: string;
      limits: string;
    };
  })[];
}

interface PickerRow {
  id: string;
  facets: Record<string, {
    state: 'yes' | 'no' | 'partial' | 'unknown';
    detail: string;
    tier_scope?: string;
    evidence: { field: ClaimKey; quote: string } | null;
  }>;
}

type Boards = Record<string, ReturnType<typeof categoryResults>>;

export function solutionDataset(
  providers: readonly ProviderRecord[],
  categories: CategoryMap,
  snapshots: readonly BenchmarkSnapshot[],
  boards: Boards,
) {
  const directory: Directory = publicDirectory(
    providers,
    categories,
    new Date().toISOString(),
  );
  const picker: { rows: PickerRow[] } = sandboxPickerDataset(providers, boards.sandboxes?.rows ?? []);
  return {
    schema_version: 1,
    categories: directory.categories,
    jobs: decisionDataset(providers, snapshots),
    referenceGuides: [workloadAuthorizationGrants, claudeAgentGuardrails, mcpServers, agentEmailInboxes, browserAgentBlocks, sharedAgentMemory, sandboxSecrets],
    providers: directory.providers.map((provider) => {
      // Each directory entry was projected from this same provider list.
      const original = providers.find((item) => item.id === provider.id)!;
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
