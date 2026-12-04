import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readCatalog} from '../../site/src/lib/catalog.mjs';
import {mcpServers, mcpServersDataset, mcpServersRecords, mcpServersFields} from '../../site/src/lib/mcp-servers.mjs';
import {findSolutions} from '../../site/src/lib/solutions.mjs';
import {callTool} from '../../site/src/lib/mcp.mjs';
const providers=readCatalog(JSON.parse(fs.readFileSync(new URL('../../providers.json',import.meta.url)))).providers;
const now=new Date('2026-12-04T15:00:00Z');
const data=mcpServersDataset(providers,{items:[]},now);
const rows=Object.fromEntries(data.rows.map(r=>[r.id,r]));

test('MCP inventory covers every listed provider and category with explicit field unknowns',()=>{
 assert.deepEqual(data.rows.map(r=>r.id).sort(),providers.filter(p=>!p.coverage.archived).map(p=>p.id).sort());
 assert.equal(new Set(mcpServersRecords.map(r=>`${r.provider}.${r.field}`)).size,mcpServersRecords.length);
 for(const row of data.rows){
  assert.deepEqual(Object.keys(row.facts),Object.keys(mcpServersFields));
  for(const [field,fact] of Object.entries(row.facts)){
   const record=mcpServersRecords.find(r=>r.provider===row.id&&r.field===field);
   assert.equal(fact.state,record?'partial':'unknown',`${row.id}.${field}`);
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
 assert.deepEqual(rows['easi-run'].facts.deployment.value,['local','self_hosted']);
 assert.deepEqual(rows.sandscale.facts.deployment.value,['hosted','local']);
 const p={...providers[0],coverage:{categories:['one','two']}};
 const mixed=mcpServersDataset([p]);assert.equal(mixed.rows.length,1);assert.equal(mixed.categories.length,2);
 assert.ok(data.categories.every(c=>c.no===0));
});

test('changed saved evidence withdraws its availability, mode or capability and counts',()=>{
 for(const record of mcpServersRecords.filter(r=>r.saved_refs))for(const ref of record.saved_refs){
  for(const change of ['text','status','date','url']){
   const p=structuredClone(providers.find(p=>p.id===record.provider));const c=p.claims[ref.field];
   if(change==='text'){const keys=ref.path.split('.');keys.slice(0,-1).reduce((v,k)=>v[k],c)[keys.at(-1)]='Changed evidence';}
   if(change==='status')c.status='needs_review';
   if(change==='date')c.verified_at='2027-01-01';
   if(change==='url')c.evidence.url='javascript:invalid';
   const result=mcpServersDataset([p],{items:[]},now);const f=result.rows[0].facts[record.field];
   assert.equal(f.state,'unknown',`${record.provider}.${record.field}/${change}`);assert.equal(f.value,'unknown');assert.deepEqual(f.evidence,[]);
   if(record.field==='official')assert.equal(result.categories[0].yes,0);
  }
 }
});

test('independent reviews validate dates and copied reviews retain source binding',()=>{
 const record=mcpServersRecords.find(r=>r.provider==='browserbase'&&r.field==='official');
 for(const patch of [{status:'needs_review'},{verified_at:null},{verified_at:'2027-01-01'},{review_after:null},{review_after:'2026-11-01'},{source_url:'http://example.com'}]){
  assert.equal(mcpServersDataset(providers,{items:[]},now,[{...record,...patch}]).rows.find(r=>r.id==='browserbase').facts.official.state,'unknown');
 }
 const copied=mcpServersRecords.find(r=>r.review_ref);
 for(const patch of [{verified_at:'2026-12-04'},{source_url:'https://example.com'},{review_ref:{...copied.review_ref,display:'Changed source'}}]){
  assert.equal(mcpServersDataset(providers,{items:[]},now,[{...copied,...patch}]).rows.find(r=>r.id===copied.provider).facts[copied.field].state,'unknown');
 }
 assert.equal(rows.zep.facts.plan.evidence[0].verified_at,'2026-11-17');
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
 assert.equal(rows.workos.facts.official.value,'unknown'); // Auth for servers does not prove a provider server.
 assert.equal(rows.daytona.facts.transport.value,'unknown'); // CLI configuration does not explicitly establish transport.
 assert.equal(rows['cloudflare-email-routing-workers'].facts.official.value,'unknown');
});

test('skills context does not turn ordinary skill files into extension support or invent usage figures',()=>{
 assert.equal(new URL(data.skills_context.source_url).hostname,'skills.extensions.modelcontextprotocol.io');
 for(const row of data.rows)for(const field of ['skills','prompts','resources'])assert.equal(row.facts[field].value,'unknown');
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
  assert.equal(e.verified_at,'2026-12-04');
  assert.equal(e.review_after,'2026-12-18');
  assert.equal(new URL(e.source_url).hostname,'www.j5a2a.com');
 }
});
