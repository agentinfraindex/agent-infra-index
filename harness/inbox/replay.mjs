// Deliberately has no live mode, credentials, recipient argument or vendor adapter.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { evaluateInbox,summarizeInbox } from './evaluate.mjs';
if(process.argv.length!==2)throw new Error('Offline replay accepts no live/provider/output arguments.');
const file=fileURLToPath(new URL('./fixtures/workflows.json',import.meta.url));
if(fs.statSync(file).size>4*1024*1024)throw new Error('Offline fixture set exceeds its bound.');
const fixtures=JSON.parse(fs.readFileSync(file,'utf8'));
if(!Array.isArray(fixtures)||fixtures.length>30)throw new Error('Invalid offline fixture set.');
const outcomes=fixtures.map(f=>evaluateInbox(f));
const mismatches=fixtures.filter((f,i)=>f.expected_outcome!==outcomes[i].outcome).map(f=>f.id);
console.log(JSON.stringify({ ...summarizeInbox(outcomes),conformance_passed:mismatches.length===0,mismatched_case_ids:mismatches,sample_outcomes:outcomes },null,2));
if(mismatches.length)process.exitCode=1;
