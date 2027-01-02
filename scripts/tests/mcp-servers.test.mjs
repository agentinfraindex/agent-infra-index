import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readCatalog} from '../../site/src/lib/catalog.mjs';
import {mcpServers, mcpServersDataset, mcpServersRecords, mcpServersFields} from '../../site/src/lib/mcp-servers.mjs';
import {findSolutions} from '../../site/src/lib/solutions.mjs';
import {callTool} from '../../site/src/lib/mcp.mjs';
const providers=readCatalog(JSON.parse(fs.readFileSync(new URL('../../providers.json',import.meta.url)))).providers;
const now=new Date('2027-01-01T15:00:00Z');
const futureDate='2027-01-02';
const data=mcpServersDataset(providers,{items:[]},now);
const rows=Object.fromEntries(data.rows.map(r=>[r.id,r]));

test('MCP inventory covers every listed provider and category with explicit field unknowns',()=>{
 assert.deepEqual(data.rows.map(r=>r.id).sort(),providers.filter(p=>!p.coverage.archived).map(p=>p.id).sort());
 assert.equal(new Set(mcpServersRecords.map(r=>`${r.provider}.${r.field}`)).size,mcpServersRecords.length);
 for(const row of data.rows){
  assert.deepEqual(Object.keys(row.facts),Object.keys(mcpServersFields));
  for(const [field,fact] of Object.entries(row.facts)){
   const record=mcpServersRecords.find(r=>r.provider===row.id&&r.field===field);
   assert.equal(fact.state,record && record.review_outcome !== 'unknown'?'partial':'unknown',`${row.id}.${field}`);
   if(!record){assert.equal(fact.value,'unknown');assert.deepEqual(fact.evidence,[]);}
   for(const e of fact.evidence)assert.ok(e.verified_at&&e.review_after&&e.source_url.startsWith('https://'));
  }
 }
 const fresh={...providers[0],id:'new-provider',coverage:{categories:['new-category']}};
 assert.ok(Object.values(mcpServersDataset([fresh]).rows[0].facts).every(f=>f.value==='unknown'));
 fresh.coverage.archived=true;assert.equal(mcpServersDataset([fresh]).rows.length,0);
});

test('category totals use multi-category membership and mode overlap without inventing no answers',()=>{
 for(const cat of data.categories){
  const members=data.rows.filter(r=>r.categories.includes(cat.id));
  assert.equal(cat.total,members.length);assert.equal(cat.yes+cat.no+cat.unknown,cat.total);
  for(const mode of ['hosted','local','self_hosted'])assert.equal(cat[mode],members.filter(r=>Array.isArray(r.facts.deployment.value)&&r.facts.deployment.value.includes(mode)).length);
 }
 assert.deepEqual(rows.aside.facts.deployment.value,['local']);
 assert.deepEqual(rows['easi-run'].facts.deployment.value,['local','self_hosted']);
 assert.deepEqual(rows.sandscale.facts.deployment.value,['hosted','local']);
 const p={...providers[0],coverage:{categories:['one','two']}};
 const mixed=mcpServersDataset([p]);assert.equal(mixed.rows.length,1);assert.equal(mixed.categories.length,2);
 assert.ok(data.categories.every(c=>c.no===0));
});

test('BitFetcher distinguishes hosted MCP access from access to metered browser tools', () => {
 const {facts} = rows.bitfetcher;
 assert.equal(facts.official.value, 'yes');
 assert.deepEqual(facts.deployment.value, ['hosted']);
 assert.match(facts.auth.display, /OAuth.*bearer/);
 assert.match(facts.plan.display, /Cloud Browser enabled/);
 assert.equal(facts.write_access.value, 'yes');
 assert.equal(facts.spend.value, 'yes');
 assert.equal(facts.read_only.value, 'unknown');
});

test('file storage MCP evidence separates remote drives from local management and filesystem mounts', () => {
 const ids = ['flashdrive', 'mountable', 'agentdrive', 'ctxfs', 'tigerfs'];
 const cohort = mcpServersDataset(providers.filter(p => ids.includes(p.id)), {items: []}, now);
 assert.deepEqual(cohort.categories, [{id: 'agent-file-storage', total: 5, yes: 4, no: 0, unknown: 1, hosted: 3, local: 1, self_hosted: 0}]);
 assert.match(rows.flashdrive.facts.deployment.display, /Console.*Unknown/);
 assert.match(rows.mountable.facts.transport.display, /stdio/);
 assert.match(rows.agentdrive.facts.deployment.display, /useagentdrive\.com\/mcp/);
 assert.match(rows.ctxfs.facts.deployment.display, /mcp\.ctxfs\.dev\/mcp/);
 assert.equal(rows.tigerfs.facts.official.value, 'unknown');
});

test('agentdrive credentials cover all tools on one drive with no read-only mode', () => {
 const {facts} = rows.agentdrive;
 assert.match(facts.transport.display, /Streamable HTTP/);
 assert.match(facts.auth.display, /PKCE S256.*device authorization.*bearer/);
 assert.equal(facts.scoped_token.value, 'yes');
 assert.equal(facts.read_only.value, 'no');
 assert.equal(facts.write_access.value, 'yes');
 assert.equal(facts.delete_access.value, 'yes');
 assert.match(facts.delete_access.display, /delete_file and delete_files permanently/);
 assert.match(facts.token_lifetime.display, /until the owner revokes/);
 assert.match(facts.plan.display, /Free and Drive/);
 assert.match(facts.spend.display, /No overage charges/);
 for (const field of ['skills', 'prompts', 'resources']) assert.equal(facts[field].value, 'unknown');
});

test('changed saved evidence withdraws its availability, mode or capability and counts',()=>{
 for(const record of mcpServersRecords.filter(r=>r.saved_refs))for(const ref of record.saved_refs){
  for(const change of ['text','status','date','url']){
   const p=structuredClone(providers.find(p=>p.id===record.provider));const c=p.claims[ref.field];
   if(change==='text'){const keys=ref.path.split('.');keys.slice(0,-1).reduce((v,k)=>v[k],c)[keys.at(-1)]='Changed evidence';}
   if(change==='status')c.status='needs_review';
   if(change==='date')c.verified_at=futureDate;
   if(change==='url')c.evidence.url='javascript:invalid';
   const result=mcpServersDataset([p],{items:[]},now);const f=result.rows[0].facts[record.field];
   assert.equal(f.state,'unknown',`${record.provider}.${record.field}/${change}`);assert.equal(f.value,'unknown');assert.deepEqual(f.evidence,[]);
   if(record.field==='official')assert.equal(result.categories[0].yes,0);
  }
 }
});

test('independent reviews validate dates and copied reviews retain source binding',()=>{
 const record=mcpServersRecords.find(r=>r.provider==='browserbase'&&r.field==='official');
 for(const patch of [{status:'needs_review'},{verified_at:null},{verified_at:futureDate},{review_after:null},{review_after:'2026-11-01'},{source_url:'http://example.com'}]){
  assert.equal(mcpServersDataset(providers,{items:[]},now,[{...record,...patch}]).rows.find(r=>r.id==='browserbase').facts.official.state,'unknown');
 }
 const copied=mcpServersRecords.find(r=>r.review_ref);
 for(const patch of [{verified_at:'2026-12-04'},{source_url:'https://example.com'},{review_ref:{...copied.review_ref,display:'Changed source'}}]){
  assert.equal(mcpServersDataset(providers,{items:[]},now,[{...copied,...patch}]).rows.find(r=>r.id===copied.provider).facts[copied.field].state,'unknown');
 }
 assert.equal(rows.zep.facts.plan.evidence[0].verified_at,providers.find(p=>p.id==='zep').claims.free_access.verified_at);
 assert.equal(rows.agentmail.facts.official.evidence[0].verified_at,'2026-12-03');
 assert.equal(rows.hindsight.facts.official.evidence[0].verified_at,'2026-12-01');
 const later=mcpServersDataset(providers,{items:[]},new Date('2030-01-01'));
 for(const row of later.rows)for(const [field,fact]of Object.entries(row.facts))for(const [i,e]of fact.evidence.entries()){
  assert.equal(e.verified_at,rows[row.id].facts[field].evidence[i].verified_at);assert.equal(e.review_state,'overdue');
 }
});

test('archived offerings, local cloud access, auth and feature gates remain qualified',()=>{
 assert.match(rows.e2b.facts.official.display,/archived and deprecated/);
 assert.match(rows.klavis.facts.official.display,/archived/);
 assert.match(rows['stripe-agent-toolkit'].facts.deployment.display,/deprecated/);
 assert.match(rows['easi-run'].facts.deployment.display,/No vendor-hosted/);
 assert.match(rows.sandscale.facts.deployment.display,/coming soon/);
 assert.match(rows.zep.facts.plan.display,/1 Context MCP Server seat/);
 assert.match(rows['deed-page'].facts.plan.display,/passwords and forms require Hobby or Pro/);
 assert.match(rows.workos.facts.official.display, /workspace management server/);
 assert.equal(rows.daytona.facts.transport.value,'unknown'); // CLI configuration does not explicitly establish transport.
 assert.match(rows['cloudflare-email-routing-workers'].facts.tools.display, /Mailbox contents and message retrieval remain unconfirmed/);
});

test('skills context does not turn ordinary skill files into extension support or invent usage figures',()=>{
 assert.equal(new URL(data.skills_context.source_url).hostname,'skills.extensions.modelcontextprotocol.io');
 assert.equal(rows.aside.facts.skills.value,'unknown');
 assert.equal(rows['browser-use-cloud'].facts.skills.value,'unknown');
 assert.equal(rows['bright-data-browser-api'].facts.skills.value,'unknown');
 assert.match(rows['scrapfly-cloud-browser'].facts.skills.display,/beta Skills over MCP extension/);
 assert.match(rows['scrapfly-cloud-browser'].facts.resources.display,/MCP resources/);
 assert.match(rows.kernel.facts.prompts.display,/browser-session debugging/);
 assert.match(rows.hyperbrowser.facts.resources.display,/Hyperbrowser documentation/);
 assert.match(data.limits,/have not connected to or tested any provider MCP server for this guide/);
 assert.doesNotMatch(JSON.stringify(data),/\b(best|fastest|winner|cheapest|most reliable|billion)\b/i);
});

test('sandbox MCP request surfaces the guide and leaves live connection eligibility unresolved',()=>{
 const query='which sandbox has an MCP server I can connect my agent to';
 const solutionData={providers:[],categories:[{id:'sandboxes',title:'Sandboxes'}],jobs:[],referenceGuides:[mcpServers]};
 const bundle={solutions:solutionData,directory:{providers:[],categories:solutionData.categories},schedule:{},referenceGuides:[{...mcpServers,providers:data.rows.map(r=>r.id)}]};
 for(const result of [findSolutions(solutionData,query,{},now),callTool('find_solutions',{query},bundle)]){
  assert.equal(result.guides[0].url,mcpServers.url);assert.equal(result.total_matches,0);assert.equal(result.status,'needs_clarification');
  assert.ok(result.unresolved.some(s=>s.includes('MCP connectivity')));
 }
 assert.equal(callTool('search_providers',{query},bundle).task_guides[0].url,mcpServers.url);
});

test('J5 A2A MCP facts preserve documented modes, session auth and unknown priced gates',()=>{
 const row=rows['j5-a2a'];
 assert.equal(row.facts.official.value,'yes');
 assert.deepEqual(row.facts.deployment.value,['hosted','local']);
 assert.match(row.facts.deployment.display,/CLI is not published to a public package registry/);
 assert.match(row.facts.transport.display,/HTTP \/ streamable-http.*2026-07-28.*stdio/);
 assert.match(row.facts.auth.display,/session-scoped token returned by Connection join/);
 assert.match(row.facts.auth.display,/URL alone does not authorize/);
 assert.match(row.facts.tools.display,/change shared session state/);
 assert.equal(row.facts.plan.value,'unknown');
 assert.match(row.facts.plan.display,/private beta.*waitlist/);
 for(const field of ['skills','prompts','resources'])assert.equal(row.facts[field].state,'unknown');
 for(const fact of Object.values(row.facts))for(const e of fact.evidence){
  assert.ok(['2026-12-04', '2026-12-14'].includes(e.verified_at));
  assert.equal(e.review_after, e.verified_at === '2026-12-04' ? '2026-12-18' : '2027-01-11');
  assert.equal(new URL(e.source_url).hostname,'www.j5a2a.com');
 }
});

test('dated inconclusive reviews retain checked pages without becoming yes or no',()=>{
 for(const id of ['codesandbox-sdk','freestyle','modal','sandbox0','tensorlake']){
  const fact=rows[id].facts.official;
  assert.equal(fact.state,'unknown');assert.equal(fact.value,'unknown');
  assert.equal(fact.evidence[0].verified_at,'2026-12-05');
  assert.ok(fact.evidence[0].sources.length>=2);
  const record=mcpServersRecords.find(r=>r.provider===id&&r.field==='official');
  // An inconclusive review cannot accidentally qualify through a stale value.
  const guarded=mcpServersDataset(providers,{items:[]},now,[{...record,value:'yes'}]);
  assert.equal(guarded.rows.find(r=>r.id===id).facts.official.value,'unknown');
  for(const patch of [{verified_at:futureDate},{status:'needs_review'},{source_url:'javascript:invalid'}]){
   const invalid=mcpServersDataset(providers,{items:[]},now,[{...record,...patch}]).rows.find(r=>r.id===id).facts.official;
   assert.equal(invalid.value,'unknown');assert.deepEqual(invalid.evidence,[]);
  }
 }
 assert.match(rows.modal.facts.official.display,/custom date\/time tool/);
 assert.match(rows['codesandbox-sdk'].facts.official.display,/HTTP 403/);
});

test('sandbox reviews distinguish hosted bridges, platform scope and paid operations',()=>{
 for(const id of ['adf','blaxel','cloudflare-sandbox','digitalocean-harness-runtime','fly-sprites','northflank-sandboxes','runloop','sandbase','upstash-box','vercel-sandbox']){
  assert.equal(rows[id].facts.official.value,'yes');
  assert.equal(rows[id].facts.official.evidence[0].verified_at,id === 'vercel-sandbox' ? '2026-12-09' : '2026-12-05');
 }
 assert.deepEqual(rows['fly-sprites'].facts.deployment.value,['hosted']);
 assert.deepEqual(rows['northflank-sandboxes'].facts.deployment.value,['hosted']);
 assert.deepEqual(rows.runloop.facts.deployment.value,['local','self_hosted']);
 assert.match(rows.runloop.facts.transport.display,/SSE/);
 assert.match(rows.runloop.facts.auth.display,/HTTP listener is not established/);
 assert.match(rows['vercel-sandbox'].facts.tools.display,/sandbox creation, command execution, file writes/);
 assert.match(rows['vercel-sandbox'].facts.plan.display,/does not grant free Sandbox compute/);
 assert.match(rows.sandbase.facts.plan.display,/external MCP endpoint is unknown/);
 assert.match(rows['cloudflare-sandbox'].facts.tools.display,/not a Sandbox SDK lifecycle guarantee/);
 assert.equal(rows['fly-sprites'].facts.plan.value,'unknown');
});

test('browser and memory reviews cover each previous availability unknown without broadening product scope',()=>{
 // Keep the December 6 review cohort fixed as new providers join the catalog.
 const reviewed={
  browser:['anchor-browser','bright-data-browser-api','browser-use-cloud','browserless','cloudbrowser','cloudflare-browser-rendering','hyperbrowser','kernel','scrapfly-cloud-browser','solari','steel'],
  memory:['chroma','langmem-langgraph-platform','letta','mem0','qdrant','upstash-vector','weaviate'],
 };
 const previous=mcpServersDataset(providers,{items:[]},new Date('2026-12-05T15:00:00Z'));
 for(const [category,ids] of Object.entries(reviewed))for(const id of ids){
  const before=previous.rows.find(row=>row.id===id);
  assert.ok(before.categories.includes(category),id);
  assert.equal(before.facts.official.value,'unknown',id);
  const fact=rows[id].facts.official;
  assert.equal(fact.value,'yes',id);
  assert.equal(fact.evidence[0].verified_at,'2026-12-06',id);
 }
 assert.deepEqual(rows['browser-use-cloud'].facts.deployment.value,['hosted']);
 assert.match(rows['browser-use-cloud'].facts.tools.display,/scopes these tools to V3/);
 assert.deepEqual(rows['cloudflare-browser-rendering'].facts.deployment.value,['self_hosted']);
 assert.match(rows.cloudbrowser.facts.tools.display,/Personal tokens follow the browser network settings.*OAuth apps use deployment-configured destinations/);
 assert.deepEqual(rows.chroma.facts.deployment.value,['local']);
 assert.deepEqual(rows['upstash-vector'].facts.deployment.value,['hosted']);
 assert.match(rows.qdrant.facts.tools.display,/Collection data storage and semantic retrieval use the open-source server/);
 assert.match(rows['langmem-langgraph-platform'].facts.tools.display,/to the extent its graph implements them/);
 assert.match(rows.weaviate.facts.tools.display,/switch enables upserts/);
});

test('workflow and gateway reviews retain official scope, plan boundaries and inconclusive evidence', () => {
 const previous = mcpServersDataset(providers, {items: []}, new Date('2026-12-06T15:00:00Z'));
 const cohorts = [
  ['durable-workflows', ['inngest', 'trigger-dev', 'temporal', 'restate', 'hatchet'], 5],
  ['llm-gateways', ['openrouter', 'litellm', 'portkey'], 2],
 ];
 for (const [category, reviewed, documented] of cohorts) {
  for (const id of reviewed) {
   const before = previous.rows.find(row => row.id === id);
   assert.ok(before.categories.includes(category), id);
   assert.equal(before.facts.official.value, 'unknown', id);
   assert.equal(rows[id].facts.official.evidence[0].verified_at, id === 'temporal' ? '2026-12-11' : '2026-12-07', id);
  }
  const beforeCount = previous.categories.find(row => row.id === category).unknown;
  const afterCount = data.categories.find(row => row.id === category).unknown;
  assert.equal(beforeCount - afterCount, documented);
 }
 assert.deepEqual(rows.inngest.facts.deployment.value, ['hosted', 'local']);
 assert.match(rows.inngest.facts.auth.display, /Dev Server endpoint has no authentication/);
 assert.deepEqual(rows['trigger-dev'].facts.deployment.value, ['hosted', 'local', 'self_hosted']);
 assert.match(rows['trigger-dev'].facts.prompts.display, /MCP health-report prompt/);
 assert.equal(rows['trigger-dev'].facts.skills.value, 'unknown');
 assert.match(rows.temporal.facts.official.display, /pre-release MCP server/);
 assert.match(rows.restate.facts.official.display, /documentation-search MCP server/);
 assert.match(rows.hatchet.facts.auth.display, /explicitly granted CLI profiles/);
 assert.match(rows.openrouter.facts.plan.display, /billable inference/);
 assert.match(rows.litellm.facts.plan.display, /embedded server requires a LiteLLM Enterprise license/);
 assert.equal(rows.portkey.facts.official.value, 'unknown');
 assert.equal(rows.portkey.facts.official.state, 'unknown');
 assert.ok(rows.portkey.facts.official.evidence[0].sources.length >= 2);
 assert.equal(rows.portkey.facts.deployment.value, 'unknown');
});

test('observability reviews distinguish product access, documentation servers and deployment limits',()=>{
 const ids=['phoenix','braintrust','langfuse','langsmith','opik','promptfoo'];
 const previous=mcpServersDataset(providers,{items:[]},new Date('2026-12-06T15:00:00Z'));
 for(const id of ids){
  assert.equal(previous.rows.find(row=>row.id===id).facts.official.value,'unknown',id);
  assert.equal(rows[id].facts.official.value,'yes',id);
  assert.equal(rows[id].facts.official.evidence[0].verified_at,'2026-12-07',id);
 }
 const category=data.categories.find(cat=>cat.id==='observability-evals');
 assert.equal(category.unknown,category.total-category.yes-category.no);
 assert.match(rows.phoenix.facts.deployment.display,/hosted server for documentation search/);
 assert.match(rows.phoenix.facts.skills.display,/MCP Skills extension/);
 assert.match(rows.braintrust.facts.plan.display,/Loop or Patterns consumes credits/);
 assert.match(rows.langfuse.facts.auth.display,/project or organization secret API key.*docs server is unauthenticated/);
 assert.match(rows.langsmith.facts.official.display,/standalone project is archived/);
 assert.match(rows.opik.facts.plan.display,/free, open-source platform.*Hosted availability depends/);
 assert.equal(rows.opik.facts.skills.value,'unknown');
 assert.deepEqual(rows.promptfoo.facts.deployment.value,['local','self_hosted']);
 assert.equal(rows.promptfoo.facts.auth.value,'unknown');
 assert.equal(rows.promptfoo.facts.auth.evidence[0].verified_at,'2026-12-12');
});


test('December 8 source reviews preserve product scope and evidence for inconclusive searches', () => {
 const reviewed = data.rows.filter(row => row.facts.official.evidence[0]?.verified_at === '2026-12-08');
 const inconclusive = reviewed.filter(row => row.facts.official.value === 'unknown');
 assert.equal(reviewed.length, 23); // includes the Keenable listing review
 assert.deepEqual(inconclusive.map(row => row.id).sort(), ['a2a-registry', 'ably', 'pusher', 'routemux']);
 for (const row of inconclusive) {
  assert.equal(row.facts.official.state, 'unknown');
  assert.ok(row.facts.official.evidence[0].sources.length >= 2);
 }
 assert.match(rows['google-vertex-ai-agent-engine'].facts.official.display, /runtime deployment and management through this server remain unconfirmed/);
 assert.match(rows['elevenlabs-agents'].facts.deployment.display, /archived local package covered audio/);
 assert.deepEqual(rows.payman.facts.deployment.value, ['hosted', 'local']);
 assert.equal(rows.pipecat.facts.skills.value, 'unknown');
});

test('December 9 sandbox permission counts distinguish read-only grants from other restrictions', () => {
 const cohort = ['adf', 'blaxel', 'canter', 'cloudflare-sandbox', 'daytona', 'digitalocean-harness-runtime',
  'e2b', 'fly-sprites', 'northflank-sandboxes', 'runloop', 'sandbase', 'sandscale', 'upstash-box', 'vercel-sandbox'];
 const snapshot = mcpServersDataset(providers.filter(p => cohort.includes(p.id)), {items: []}, now);
 assert.deepEqual(snapshot.permission_summary, {reviewed: 14, write_access: 14, read_only: 3, scoped_token: 7});
 for (const row of snapshot.rows) {
  assert.ok(row.categories.includes('sandboxes'));
  for (const field of ['auth','write_access','delete_access','spend','read_only','scoped_token','token_lifetime','skills','prompts','resources']) {
   const evidence = row.facts[field].evidence[0];
   assert.equal(evidence.verified_at, '2026-12-09', row.id + '.' + field);
   assert.equal(evidence.review_after, '2027-01-06');
  }
 }
 assert.deepEqual(snapshot.rows.filter(r => r.facts.read_only.value === 'yes').map(r => r.id).sort(),
  ['blaxel', 'digitalocean-harness-runtime', 'upstash-box']);
 assert.equal(rows['vercel-sandbox'].facts.read_only.value, 'restricted');
 assert.equal(rows.daytona.facts.read_only.value, 'unknown');
 assert.equal(rows.canter.facts.token_lifetime.value, 'short_lived');
 assert.equal(rows.canter.facts.scoped_token.value, 'unknown');
 const unreviewed = mcpServersDataset(providers, {items: []}, new Date('2026-12-08T12:00:00Z'));
 assert.equal(unreviewed.permission_summary.reviewed, 0);
 const overlapping = {...providers.find(p => p.id === 'blaxel'), coverage: {categories: ['sandboxes','example']}};
 assert.equal(mcpServersDataset([overlapping], {items: []}, now).permission_summary.read_only, 1);
});

test('read-only MCP task search links to the guide without assuming a working connection', () => {
 const query = 'which MCP servers have a read-only mode';
 const solutions = {providers: [], categories: [], jobs: [], referenceGuides: [mcpServers]};
 const bundle = {solutions, directory: {providers: [], categories: []}, schedule: {}, referenceGuides: [{...mcpServers, providers: []}]};
 for (const result of [findSolutions(solutions, query, {}, now), callTool('find_solutions', {query}, bundle)]) {
  assert.equal(result.guides[0].url, mcpServers.url);
  assert.equal(result.total_matches, 0);
 }
 assert.equal(callTool('search_providers', {query}, bundle).task_guides[0].url, mcpServers.url);
});

test('December 10 browser reviews distinguish restricted toolsets, read-only grants and their costs', () => {
 const ids = ['anchor-browser', 'aside', 'bright-data-browser-api', 'browser-use-cloud', 'browserbase',
  'browserless', 'cloudbrowser', 'cloudflare-browser-rendering', 'easi-run', 'hyperbrowser', 'kernel',
  'scrapfly-cloud-browser', 'solari', 'staticbox', 'steel'];
 const cohort = mcpServersDataset(providers.filter(p => ids.includes(p.id)), {items: []}, now);
 assert.deepEqual(cohort.permission_summary, {reviewed: 15, write_access: 15, read_only: 6, scoped_token: 11});
 for (const row of cohort.rows) {
  assert.ok(row.categories.includes('browser'));
  for (const field of ['auth','write_access','delete_access','spend','read_only','scoped_token','token_lifetime','skills','prompts','resources']) {
   assert.equal(row.facts[field].evidence[0]?.verified_at, '2026-12-10', row.id + '.' + field);
  }
 }
 assert.equal(rows.kernel.facts.read_only.value, 'restricted');
 assert.equal(rows['bright-data-browser-api'].facts.scoped_token.value, 'unknown');
 assert.match(rows.steel.facts.spend.display, /charge in read-only mode/);
 assert.match(rows['browser-use-cloud'].facts.read_only.display, /early-access projects/);
 assert.deepEqual(rows.hyperbrowser.facts.deployment.value, ['hosted']);
 assert.match(rows.hyperbrowser.facts.token_lifetime.display, /ten minutes/);
 assert.equal(rows.staticbox.facts.token_lifetime.value, 'unknown');
});

test('December 11 memory and workflow reviews keep grants, tool filters and downstream effects distinct', () => {
 const cohorts = [
  [['chroma', 'cognee', 'hindsight', 'langmem-langgraph-platform', 'letta', 'mem0', 'pinecone',
    'qdrant', 'supermemory', 'upstash-vector', 'vaas-x', 'weaviate', 'zep'], 'memory', 13, 7, 9],
  [['hatchet', 'inngest', 'restate', 'temporal', 'trigger-dev'], 'durable-workflows', 4, 5, 4],
 ];
 for (const [ids, category, writes, reads, scopes] of cohorts) {
  const cohort = mcpServersDataset(providers.filter(p => ids.includes(p.id)), {items: []}, now);
  assert.deepEqual(cohort.permission_summary, {reviewed: ids.length, write_access: writes, read_only: reads, scoped_token: scopes});
  for (const row of cohort.rows) {
   assert.ok(row.categories.includes(category));
   for (const field of ['auth','write_access','delete_access','spend','read_only','scoped_token','token_lifetime','skills','prompts','resources']) {
    assert.equal(row.facts[field].evidence[0]?.verified_at, '2026-12-11', row.id + '.' + field);
   }
  }
 }
 assert.equal(rows.cognee.facts.read_only.value, 'unknown');
 assert.equal(rows['vaas-x'].facts.read_only.value, 'restricted');
 assert.equal(rows.restate.facts.write_access.value, 'unknown');
 assert.match(rows.temporal.facts.write_access.display, /allowlisted workflow/);
 assert.match(rows.qdrant.facts.auth.display, /OAuth login is unavailable/);
 assert.match(rows.supermemory.facts.delete_access.display, /source document/);
 assert.match(rows.zep.facts.resources.display, /accessible shared graphs/);
});

test('December 12 gateway and observability permissions cover every official offering in both categories', () => {
 const cohorts = [
  ['llm-gateways', {reviewed: 2, write_access: 2, read_only: 1, scoped_token: 1}],
  ['observability-evals', {reviewed: 10, write_access: 10, read_only: 7, scoped_token: 6}],
 ];
 for (const [category, counts] of cohorts) {
  const cohort = mcpServersDataset(providers.filter(provider => provider.coverage.categories.includes(category)), {items: []}, now);
  const official = cohort.rows.filter(row => row.facts.official.value === 'yes');
  assert.equal(official.length, counts.reviewed);
  assert.deepEqual(cohort.permission_summary, counts);
  for (const row of official) {
   for (const field of ['auth','write_access','delete_access','spend','read_only','scoped_token','token_lifetime','skills','prompts','resources']) {
    assert.equal(row.facts[field].evidence[0]?.verified_at, ['wandb-weave', 'noveum'].includes(row.id) ? '2026-12-19' : row.id === 'agent-inspect' ? '2026-12-17' : '2026-12-12', row.id + '.' + field);
   }
  }
 }
 assert.equal(rows.openrouter.facts.token_lifetime.value, 'short_lived');
 assert.equal(rows.openrouter.facts.scoped_token.value, 'unknown');
 assert.equal(rows.litellm.facts.read_only.value, 'yes');
 assert.match(rows.langfuse.facts.read_only.display, /documentation endpoint.*allowlist enforced by the client/);
 assert.equal(rows.langfuse.facts.skills.value, 'documented');
 assert.equal(rows.opik.facts.delete_access.value, 'no');
 assert.equal(rows.neomundi.facts.spend.value, 'metered');
});

test('December 13 permissions cover the four categories and preserve limits on read access', () => {
 const cohorts = [
  ['inbox', {reviewed: 7, write_access: 7, read_only: 4, scoped_token: 6}],
  ['tools-mcp', {reviewed: 8, write_access: 8, read_only: 3, scoped_token: 4}],
  ['agent-ops', {reviewed: 5, write_access: 5, read_only: 2, scoped_token: 3}],
  ['real-time-messaging', {reviewed: 3, write_access: 3, read_only: 3, scoped_token: 3}],
 ];
 for (const [category, counts] of cohorts) {
  const dataset = mcpServersDataset(providers.filter(provider => provider.coverage.categories.includes(category)), {items: []}, now);
  const official = dataset.rows.filter(row => row.facts.official.value === 'yes');
  assert.equal(official.length, counts.reviewed);
  assert.deepEqual(dataset.permission_summary, counts);
  for (const row of official) {
   for (const field of ['auth','write_access','delete_access','spend','read_only','scoped_token','token_lifetime','skills','prompts','resources']) {
    assert.equal(row.facts[field].evidence[0]?.verified_at, row.id === 'beads' ? '2026-12-19' : row.id === 'api-market-mcp-gateway' ? '2026-12-17' : row.id === 'ontoloop' ? '2026-12-15' : ['openany', 'agent-barn', 'nitrosend'].includes(row.id) ? '2026-12-14' : '2026-12-13', row.id + '.' + field);
   }
  }
 }
 assert.equal(rows['resend-inbound'].facts.read_only.value, 'restricted');
 assert.equal(rows['postmark-inbound'].facts.read_only.value, 'unknown');
 assert.equal(rows['mailgun-routes'].facts.delete_access.value, 'no');
 assert.equal(rows.nylas.facts.token_lifetime.value, 'short_lived');
 assert.equal(rows.pipedream.facts.read_only.value, 'restricted');
 assert.match(rows.klavis.facts.official.display, /archived/);
 assert.equal(rows.pragor.facts.read_only.value, 'restricted');
 assert.equal(rows.hamster.facts.spend.value, 'yes');
 assert.equal(rows['agent-barn'].facts.delete_access.value, 'yes');
 assert.equal(rows['agent-barn'].facts.token_lifetime.value, 'expiring');
 assert.equal(rows.openany.facts.read_only.value, 'restricted');
 assert.equal(rows.openany.facts.scoped_token.value, 'unknown');
 assert.equal(rows.openany.facts.spend.value, 'metered');
 assert.equal(rows.pubnub.facts.prompts.value, 'yes');
 assert.equal(rows.pubnub.facts.resources.value, 'yes');
 assert.match(rows.liveblocks.facts.read_only.display, /list rooms and read their Storage/);
 assert.match(rows['supabase-realtime'].facts.write_access.display, /Direct Realtime publish and presence tools remain unconfirmed/);
});

test('December 14 permissions cover voice and A2A, hosting and payments', () => {
 const fields = ['auth', 'write_access', 'delete_access', 'spend', 'read_only',
  'scoped_token', 'token_lifetime', 'skills', 'prompts', 'resources'];
 const cohorts = [
  ['voice-agents', ['dial', 'elevenlabs-agents', 'livekit', 'pipecat', 'retell-ai', 'vapi'],
   {reviewed: 6, write_access: 6, read_only: 2, scoped_token: 3}],
  ['a2a_hosting_payments', ['agentpeering', 'aws-bedrock-agentcore', 'bitpont', 'coinbase-x402',
   'deed-page', 'google-vertex-ai-agent-engine', 'j5-a2a', 'payman', 'skyfire', 'stripe-agent-toolkit'],
   {reviewed: 10, write_access: 8, read_only: 4, scoped_token: 7}],
 ];
 for (const [category, ids, counts] of cohorts) {
  const cohort = mcpServersDataset(providers.filter(provider => ids.includes(provider.id)), {items: []}, now);
  assert.deepEqual(cohort.permission_summary, counts);
  for (const row of cohort.rows) {
   assert.ok(row.categories.includes(category));
   for (const field of fields) {
    const [evidence] = row.facts[field].evidence;
    assert.equal(evidence?.verified_at, '2026-12-14', row.id + '.' + field);
   }
  }
 }
 assert.equal(rows.livekit.facts.resources.value, 'yes');
 for (const id of ['agentpeering', 'payman']) {
  assert.equal(rows[id].facts.write_access.value, 'unknown');
  assert.match(rows[id].facts.write_access.evidence[0].review_method, /Direct retrieval/);
 }
 assert.equal(rows['j5-a2a'].facts.read_only.value, 'yes');
 assert.equal(rows['coinbase-x402'].facts.read_only.value, 'restricted');
 assert.equal(rows.skyfire.facts.scoped_token.value, 'unknown');
 assert.equal(rows['stripe-agent-toolkit'].facts.token_lifetime.value, 'short_lived');
});
