import { claimPresentation, sourceContext } from './claims.mjs';
import type { ReviewQueue } from './types';
import type { GuideProvider } from './types/guide';

export const memoryGuide = {
  id: 'give-your-agent-memory', title: 'Give your agent memory',
  url: '/jobs/give-your-agent-memory/', updated: '2026-11-27',
  source_url: 'https://agentinfraindex.com/data/memory-guide.json',
  description: 'Add durable context with a hosted memory service, run a memory layer yourself, or build retrieval on a vector store. Budget separately for models, embeddings and storage.',
  limits: 'Claims only. Listed, not yet benchmarked for memory. No recall quality, latency, isolation, deletion or operating cost was measured. Saved terms are not account allowances; recheck overdue claims before choosing or budgeting.',
};

// Editorial synthesis of the saved provider claims and setup reviews. Unknown
// dependencies stay unknown; this map must never renew a provider claim date.
const setups: Record<string, [deployment: string, requirements: string | null]> = {
  mem0: ['Memory service · hosted or open source', 'Hosted writes need your own model key after the initial 30 days. Model charges are separate. For open source, confirm the embedding and storage configuration; the saved review does not specify a complete deployment bill.'],
  zep: ['Memory service · hosted', 'An authorized Zep key, user and thread. Ingestion consumes credits; the saved pricing says retrieval and storage are unmetered. External model/embedding requirements are not specified in this saved setup review.'],
  letta: ['Stateful agent runtime · hosted or self-hosted', 'Free includes no model usage: bring a model key or coding plan, or purchase credits. Choose the execution mode explicitly. The saved review does not establish a self-hosted embedding/storage bill.'],
  supermemory: ['Memory service · hosted', 'An authorized API connection. Ingestion, memory generation, search and operations share the credit pool. Indexing completion and memory-generation completion are separate; bound polling. External model/embedding requirements are not established by the saved review.'],
  'langmem-langgraph-platform': ['Memory library · self-hosted', 'An external model key and a store; the quickstart uses an in-memory store. Configure persistent storage separately. LLM, embeddings, storage and hosting are outside the MIT software license. LangSmith plans are a separate product.'],
  cognee: ['Memory layer · hosted or self-hosted', 'Choose Cloud or the local package. Model, embedding and storage dependencies differ; no all-in self-hosted cost is established. Isolate test storage: the quickstart’s global prune/reset example must not target existing data.'],
  hindsight: ['Memory service · hosted or self-hosted', null],
  'vaas-x': ['Memory connector · hosted MCP; separate SDK', 'The remote connector requires email sign-in; its no-key-to-paste flow is not anonymous access. SDK device/episode limits are separate from hosted notes/search limits. The saved review does not establish external LLM, embedding or storage requirements.'],
  pinecone: ['Retrieval store · hosted', 'An index/namespace and application retrieval logic. The saved guide separates integrated embedding costs from full-text/semantic retrieval. A vector store alone does not define which facts an agent should remember or revise.'],
  'upstash-vector': ['Retrieval store · hosted', 'An index and application retrieval logic. Confirm embedding/model choices separately: the saved setup review does not establish an included model allowance. Adding a card upgrades the index to PAYG.'],
  qdrant: ['Retrieval store · hosted or self-hosted', 'A cluster and application retrieval logic. Hosted Free is a single node. The saved review does not establish embedding or LLM allowances, or the cost of operating a self-hosted database.'],
  weaviate: ['Retrieval store · hosted or self-hosted', 'A database and application retrieval logic. The saved review gives managed storage/memory limits but does not establish included embedding or LLM usage. Self-hosted operating costs remain unmeasured.'],
  chroma: ['Retrieval store · self-hosted; Cloud separate', 'Local collections, embeddings and application retrieval logic. Free software does not supply hosting or model usage. Cloud terms and a complete operating budget are not established by the saved review.'],
  pgvector: ['Retrieval store · self-hosted', 'Enable the vector extension in a PostgreSQL database you provide and store embeddings for similarity search. The PostgreSQL host determines capacity and cost. Embedding and model requirements are unknown.'],
  zilliz: ['Retrieval store · hosted', 'Connect to a managed cluster and create a collection for inserting and searching vectors. Serverless bills reads, writes and storage. Included embedding or model usage is unknown.'],
  lancedb: ['Retrieval store · self-hosted', 'Provide compute and local disk or object storage for Lance tables. Commercial pricing is unknown, as are embedding and model requirements.'],
  vespa: ['Retrieval store · hosted or self-hosted', 'Configure tensor fields for vector search. Choose Vespa Cloud or provide your own infrastructure. Cloud Startup bills allocated resources by the hour. Embedding and model requirements are unknown.'],
  txtai: ['Retrieval library · self-hosted', 'Run the Python package on your own infrastructure and configure an embeddings index. Budget for the runtime and any models or services you use. Specific model and resource requirements are unknown.'],
  sinapsi: ['Memory service · hosted MCP', 'An MCP client and a Sinapsi account for private spaces. Public wikis at https://sinapsi.wiki/mcp/hub/ can be queried without an account; private spaces at https://sinapsi.wiki/mcp/ need a token or OAuth sign-in. Sinapsi states that it does not train models on stored content. External model requirements are set by the client.'],
  mnemoverse: ['Memory service · hosted MCP', 'An MCP client and a Mnemoverse account. The hosted remote MCP server at https://mcp.mnemoverse.com/mcp connects through OAuth sign-in or an API key; the local @mnemoverse/mcp-memory-server package and the REST API use an API key. External model requirements are set by the client.'],
};

export function memoryGuideDataset(providers: readonly GuideProvider[], queue: ReviewQueue = { items: [] }, now = new Date()) {
  const rows = providers.filter(p => setups[p.id] && !(p.coverage?.archived)).map(p => {
    const context = p.freshness?.contexts ?? sourceContext(p, queue);
    const claims = Object.fromEntries((['pricing', 'free_access', 'agent_instructions'] as const).map(field => {
      const c = p.claims[field], view = claimPresentation(c, { ...context[field], now });
      return [field, { value: field === 'agent_instructions' ? null : c.value,
        scope: c.scope, state: view.state, label: view.label,
        verified_at: c.verified_at, review_after: c.review_after,
        source_url: c.evidence.url, sources: c.evidence.sources ?? [] }];
    }));
    return { id: p.id, name: p.name, url: `/p/${p.id}/`,
      deployment: setups[p.id][0], requirements: setups[p.id][1] ?? p.claims.agent_instructions.scope.requirements,
      claims };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return { schema_version: 1, ...memoryGuide, status_as_of_build: now.toISOString().slice(0, 10), rows };
}
