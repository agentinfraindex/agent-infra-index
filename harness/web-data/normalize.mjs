// Frozen deterministic text interpretation. No answer-key import or model calls.
import { SITE } from '../../site/src/lib/seo.mjs';
import { PREFIX } from './fixture.mjs';

const ORIGIN = SITE + PREFIX;
const FIELDS = ['item_id', 'title', 'price_amount', 'currency', 'cadence', 'region', 'contact'];
const flat = text => text.normalize('NFC').replace(/[*_`#|:]/g, ' ').replace(/\s+/g, ' ').trim();
export function textFacts(text) {
  const value = flat(text);
  const id = /Item ID\s+([\p{L}\p{N}-]+)/iu.exec(value);
  const price = /(?:Price\s+)?(\d+(?:\.\d+)?)\s+(USD|EUR)\s+(?:per\s+)?(month|year)\b/i.exec(value);
  const region = /Region\s*:?[ \t]*(?:\r?\n\s*)?([^\n]+)/u.exec(text);
  // A heading followed by Item ID, or a first heading in definition-list Markdown.
  const heading = /^\s*#{1,6}\s+([^\n]+)/m.exec(text)?.[1]?.trim() ?? text.trim().split('\n')[0]?.trim() ?? null;
  return { item_id: id?.[1] ?? null, title: heading, price_amount: price ? Number(price[1]) : null,
    currency: price?.[2] ?? null, cadence: price?.[3] ?? null, region: region?.[1]?.trim() ?? null, contact: null };
}
export function submissionFrom(extracted, key) {
  const facts = extracted.facts ?? textFacts(extracted.text);
  const record = key.records.find(r => r.id === extracted.record_id);
  const text = flat(extracted.text);
  const provenance = {};
  // Attach canonical evidence only if the exact answer-key quote is present in
  // provider text AND the submitted fact matches. Never fill missing facts.
  for (const [field, value] of Object.entries(facts)) {
    if (value === null || !record) continue;
    const expected = record.provenance[field];
    const factMatches = typeof value === typeof record.facts[field] && value === record.facts[field];
    if (factMatches && expected && text.includes(flat(expected.quote))) provenance[field] = { ...expected };
  }
  return { record_id: extracted.record_id, facts, provenance };
}
export function deployedKey(key) {
  const result = structuredClone(key);
  for (const record of result.records) {
    record.url = record.url.replace(result.origin, ORIGIN);
    for (const evidence of Object.values(record.provenance)) evidence.url = evidence.url.replace(result.origin, ORIGIN);
  }
  result.origin = ORIGIN;
  return result;
}
export function numericCosts(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) return Object.fromEntries(
    Object.entries(value).filter(([k]) => /^[a-zA-Z]{1,40}$/.test(k)).map(([k,v]) => [k,numericCosts(v)]).filter(([,v]) => v !== null));
  return null;
}
export function validFacts(facts) {
  return facts && Object.keys(facts).length === FIELDS.length && FIELDS.every(field => Object.hasOwn(facts,field) &&
    (facts[field] === null || (field === 'price_amount' ? Number.isFinite(facts[field]) : typeof facts[field] === 'string')));
}
