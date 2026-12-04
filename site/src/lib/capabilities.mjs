import { claimState } from './claims.mjs';

// Each record pins its original review window and exact saved evidence. Parent
// refreshes cannot silently renew it; changed quotes/sources withdraw it.
export function capabilityState(record, provider, now = new Date()) {
  const parent = provider.claims[record.evidence.field];
  let saved = parent;
  for (const key of record.evidence.path.split('.')) saved = saved?.[key];
  if (typeof saved !== 'string' || saved !== record.evidence.source_text || !saved.includes(record.evidence.quote) ||
      parent?.evidence.url !== record.evidence.url ||
      JSON.stringify(parent.evidence.sources ?? []) !== JSON.stringify(record.evidence.sources ?? [])) return 'needs_review';
  const independent = claimState(record, { now });
  if (independent !== 'confirmed') return independent;
  return claimState(parent, { ...provider.contexts?.[record.evidence.field], now });
}

export const capabilityValue = value => value === true ? "required" : value === false ? "not supported" : String(value);

export const capabilityLabels = {
  disk: 'Files survive pause or stop', memory: 'Sandbox memory survives pause',
  volume: 'Attached volume survives pause', snapshot: 'Saved snapshot restore',
  profile: 'Saved browser profile', page_memory: 'Live browser page memory',
  concurrency: 'Concurrent running resources', isolation: 'Isolation boundary',
  encrypted_storage: 'Encrypted storage', proxy_country: 'Proxy egress country',
  billing_region: 'Regional price example', region: 'Compute region',
};

// Recognize narrow phrases only. Broad persistence, security and region wording
// stays a question; numbers never become tested throughput or account capacity.
export function interpretCapabilities(text, category) {
  const requirements = [], unresolved = [];
  let rest = text;
  const take = (pattern, kind, value) => {
    rest = rest.replace(pattern, (match, ...groups) => {
      requirements.push({ kind, value: typeof value === 'function' ? value(groups) : value });
      return ' ';
    });
  };
  if (!['sandboxes', 'browser'].includes(category)) return { requirements, unresolved, rest };
  take(/\b(?:persistent (?:disk|files)|(?:disk|files) (?:survive|persist)(?: across)? (?:pause|stop|sleep))\b/g, 'disk', true);
  take(/\b(?:preserve (?:ram|memory)|memory survives pause)\b/g, category === 'browser' ? 'page_memory' : 'memory', true);
  take(/\b(?:persistent |saved )browser profiles?\b/g, 'profile', true);
  take(/\b(?:attached |persistent )volumes?\b/g, 'volume', true);
  take(/\b(?:snapshot restore|snapshots?)\b/g, 'snapshot', true);
  take(/\b(?:at least )?(\d+) concurrent (?:browsers?|sandboxes?|boxes|vms|sessions)\b/g, 'concurrency', groups => Number(groups[0]));
  take(/\bmicrovm isolation\b/g, 'isolation', 'microvm');
  take(/\bcontainer isolation\b/g, 'isolation', 'container');
  take(/\bisolated (?:chromium|browsers?)\b/g, 'isolation', 'browser');
  take(/\bencrypted storage\b/g, 'encrypted_storage', true);
  take(/\b(us|eu) (?:residential )?proxy\b/g, 'proxy_country', groups => groups[0]);
  take(/\b(?:in |compute region )?(us|eu) region\b/g, 'region', groups => groups[0]);
  if (/\b(persistent|persistence)\b/.test(rest)) unresolved.push('Specify what must persist: files, attached volumes, sandbox memory, snapshots, or a saved browser profile. These are different guarantees.');
  if (/\b(?:not|no|without|don't|do not)\b/.test(text.replace(/\bwithout (?:a |an? )?(?:credit )?card\b|\bno[ -](?:credit )?card\b/g, '')) && requirements.length) unresolved.push('Negated capability requirements need clarification; supported capability phrases describe required features.');
  return { requirements, unresolved, rest };
}

export function matchCapabilities(provider, requirements, access, now) {
  return requirements.map(required => {
    const records = (provider.capabilities ?? []).filter(record => record.kind === required.kind);
    const evidence = records.map(record => ({ ...record, state: capabilityState(record, provider, now) }));
    const supported = evidence.find(record => record.state === 'confirmed' &&
      (access !== 'ongoing' || ['all', 'ongoing'].includes(record.access)) &&
      (required.kind === 'concurrency' ? record.value >= required.value : record.value === required.value));
    return { ...required, label: capabilityLabels[required.kind], status: supported ? 'supported' : 'unknown', evidence,
      detail: supported ? `${capabilityLabels[required.kind]}: ${typeof supported.value === "boolean" ? "documented" : supported.value}. Scope: ${supported.scope}.` : `${capabilityLabels[required.kind]} (${capabilityValue(required.value)}) needs current evidence for the requested scope.` };
  });
}
