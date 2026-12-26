// Offline conformance evaluator. No provider client, network operation or mail transport.
import { createHash } from 'node:crypto';
export const METHOD = 'inbox-workflow-v1';
export const LIMITS = Object.freeze({ samples: 10, events: 200, attachment_bytes: 65536, input_bytes: 262144, run_ms: 120000, arrival_ms: 30000, notification_ms: 30000, reply_ms: 90000 });
const TYPES = new Set(['sender_accepted','received','notified','attachment_read','reply_sent','reply_received','cleanup','reference_failure','harness_failure','unsupported']);
const hash = value => createHash('sha256').update(value).digest('hex');
const validId = value => typeof value === 'string' && /^[a-z0-9_-]{1,80}$/.test(value);
const fail = code => { throw new Error(code); };
export function evaluateInbox(input) {
  // Catch data/contract errors using fixed codes; never echo content, IDs or addresses.
  let outcome, cleanup;
  try {
    const { events, counts } = validatedEvents(input);
    cleanup = verifiedCleanup(events);
    outcome = evaluate(input, events, counts, cleanup);
  }
  catch {
    outcome=result(validId(input?.id) ? input.id : 'invalid', 'harness_invalid_evidence', {}, {});
    // Invalid event streams may still contain independent cleanup evidence.
    if (Array.isArray(input?.events)) cleanup ??= verifiedCleanup(input.events);
  }
  // Cleanup remains visible even when the primary fault was reference/harness-side.
  outcome.cleanup_verified = Boolean(cleanup);
  return outcome;
}
function result(id, outcome, counts, timing) {
  const successful = outcome === 'completed';
  return { id, method: METHOD, synthetic: true, vendor_measurement: false, outcome, successful,
    failure_domain: successful ? null : outcome.startsWith('reference_') ? 'reference' : outcome.startsWith('harness_') ? 'harness' : outcome.startsWith('unsupported_') ? 'unsupported' : 'receiver_or_delivery',
    counts: { duplicate_deliveries: counts.duplicate_deliveries ?? 0, duplicate_notifications: counts.duplicate_notifications ?? 0, duplicate_messages: counts.duplicate_messages ?? 0 },
    latency_ms: successful ? { arrival: timing.received, notification: timing.notified, end_to_end: timing.reply_received } : { arrival: null, notification: null, end_to_end: null } };
}
function verifiedCleanup(events) {
  const cleanups = events.filter(e => e?.type === 'cleanup');
  return cleanups.length === 1 && cleanups[0].verified === true ? cleanups[0] : null;
}
function validatedEvents(input) {
  if(!input || Buffer.byteLength(JSON.stringify(input))>LIMITS.input_bytes || input.method!==METHOD || input.mode!=='synthetic_offline' || !validId(input.id) || !Number.isInteger(input.observed_until_ms) || input.observed_until_ms<0 || input.observed_until_ms>LIMITS.run_ms || !Array.isArray(input.events) || input.events.length>LIMITS.events)fail('contract');
  const expected=input.expected;
  if(!expected || ![expected.message_id,expected.thread_id,expected.reply_thread_id].every(validId) || !/^[a-f0-9]{64}$/.test(expected.attachment_sha256) || !Number.isInteger(expected.attachment_bytes) || expected.attachment_bytes<1 || expected.attachment_bytes>LIMITS.attachment_bytes)fail('reference');
  const events=[],seen=new Map(),counts={duplicate_deliveries:0,duplicate_notifications:0,duplicate_messages:0};
  let last=-1;
  for(const e of input.events) {
    if(!e || !validId(e.event_id) || !TYPES.has(e.type) || !Number.isInteger(e.at_ms) || e.at_ms<0 || e.at_ms>input.observed_until_ms || e.at_ms<last)fail('event');
    last=e.at_ms;
    // Delivery time may differ on a retry; its semantic payload must not change.
    const {at_ms,...payload}=e,signature=hash(JSON.stringify(payload,Object.keys(payload).sort()));
    if(seen.has(e.event_id)){if(seen.get(e.event_id)!==signature)fail('event_identity_collision');counts.duplicate_deliveries++;continue;}
    seen.set(e.event_id,signature);events.push(e);
  }
  return { events, counts };
}
function evaluate(input, events, counts, cleanup) {
  const expected = input.expected;
  const done=(outcome,timing={})=>result(input.id,outcome,counts,timing);
  const find=type=>events.filter(e=>e.type===type);
  const start=find('sender_accepted');
  if(find('harness_failure').length)return done('harness_fault');
  if(find('reference_failure').length)return done('reference_failure');
  const unsupported=find('unsupported');
  if(unsupported.length) {
    if(unsupported.length!==1 || !['notification','attachment','threaded_reply'].includes(unsupported[0].capability) || events.some(e=>!['unsupported','cleanup'].includes(e.type)))fail('unsupported');
    if(!cleanup)return done('harness_cleanup_unverified');
    return done('unsupported_'+unsupported[0].capability);
  }
  if(start.length!==1 || start[0].at_ms!==0)fail('sender_reference');
  if(!cleanup)return done('harness_cleanup_unverified');
  if(events.some(e=>e.type!=='cleanup' && e.at_ms>cleanup.at_ms))fail('cleanup_order');
  const received=find('received');
  if(received.some(e=>e.message_id!==expected.message_id))return done('unexpected_message');
  // Separate event IDs for the same inbound message are duplicate observations, not another reply opportunity.
  counts.duplicate_messages=Math.max(0,received.length-1);
  if(received.length>1)return done('duplicate_message');
  if(!received.length)return done(input.observed_until_ms>=LIMITS.arrival_ms?'arrival_timeout':'harness_incomplete_observation');
  if(received[0].at_ms>LIMITS.arrival_ms)return done('arrival_timeout');
  if(received[0].thread_id!==expected.thread_id)return done('inbound_thread_mismatch');
  const notified=find('notified');
  if(notified.some(e=>e.message_id!==expected.message_id))return done('notification_mismatch');
  counts.duplicate_notifications=Math.max(0,notified.length-1);
  if(!notified.length)return done(input.observed_until_ms>=LIMITS.notification_ms?'notification_timeout':'harness_incomplete_observation');
  if(notified[0].at_ms>LIMITS.notification_ms)return done('notification_timeout');
  const attachment=find('attachment_read');
  if(attachment.length!==1)return done(input.observed_until_ms>=LIMITS.reply_ms?'attachment_missing':'harness_incomplete_observation');
  const a=attachment[0];
  if(a.at_ms<Math.max(received[0].at_ms,notified[0].at_ms))fail('read_order');
  if(a.message_id!==expected.message_id || typeof a.content_base64!=='string' || a.content_base64.length>Math.ceil(LIMITS.attachment_bytes/3)*4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(a.content_base64))fail('attachment_contract');
  const bytes=Buffer.from(a.content_base64,'base64');
  if(bytes.length!==expected.attachment_bytes || hash(bytes)!==expected.attachment_sha256)return done('attachment_integrity_failure');
  const sent=find('reply_sent'),reply=find('reply_received');
  if(sent.length>1 || reply.length>1)return done('duplicate_reply');
  if(!sent.length)return done(input.observed_until_ms>=LIMITS.reply_ms?'reply_not_sent':'harness_incomplete_observation');
  if(sent[0].at_ms<a.at_ms)fail('reply_order');
  if(sent[0].in_reply_to!==expected.message_id || sent[0].thread_id!==expected.thread_id)return done('reply_thread_mismatch');
  if(!reply.length)return done(input.observed_until_ms>=LIMITS.reply_ms?'reply_timeout':'harness_incomplete_observation');
  if(reply[0].at_ms>LIMITS.reply_ms)return done('reply_timeout');
  if(reply[0].at_ms<sent[0].at_ms)fail('receipt_order');
  // Sender and receiver may use different thread IDs; verify each side against its own reference.
  if(reply[0].in_reply_to!==expected.message_id || reply[0].thread_id!==expected.reply_thread_id || reply[0].attachment_sha256!==expected.attachment_sha256)return done('reply_thread_or_content_mismatch');
  return done('completed',{received:received[0].at_ms,notified:notified[0].at_ms,reply_received:reply[0].at_ms});
}
export function summarizeInbox(samples) {
  const completed=samples.filter(s=>s.successful),outcomes={};
  for(const sample of samples)outcomes[sample.outcome]=(outcomes[sample.outcome]??0)+1;
  const percentile=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1]:null;
  return { method:METHOD,mode:'synthetic_offline',vendor_measurement:false,samples:samples.length,completed:completed.length,outcomes,
    successful_latency_ms:Object.fromEntries(['arrival','notification','end_to_end'].map(k=>[k,{n:completed.length,p50:percentile(completed.map(s=>s.latency_ms[k]),.5),p90:percentile(completed.map(s=>s.latency_ms[k]),.9)}])),
    note:'Synthetic conformance fixtures exercise the harness. These are not vendor results, availability, accuracy, cost or speed measurements.' };
}
