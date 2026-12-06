import { validateFormFields } from './inquiry-request.mjs';
import { keyedHash } from './submission-limit.mjs';
import { validateSubmission } from './submission-validation.mjs';

const dayMs = 86400000;
const ruleVersion = 1;
const disposableDomains = new Set(['mailinator.com', 'yopmail.com']);
export const defaultLimits = Object.freeze({
  provider: 80, json: 20, sponsor: 20, quarantine_provider: 30, quarantine_sponsor: 10,
  kv: 120, unresolved: 560, reviewMs: 14 * dayMs, fingerprintMs: dayMs, fastFillMs: 2000,
  leaseMs: 30000, maxClaims: 5, repairAgeMs: dayMs,
});

function settings(options) {
  const limits = { ...defaultLimits, ...options.limits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(defaultLimits, key) || !Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid inquiry limit');
  }
  if (limits.leaseMs < 1000 || !limits.maxClaims || !limits.fingerprintMs) throw new TypeError('Invalid reservation lifetime');
  const now = options.now ?? Date.now();
  return { limits, now, day: Math.floor(now / dayMs) };
}

function normalizedUrl(value) {
  const url = new URL(value);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key)) url.searchParams.delete(key);
  }
  url.search = url.searchParams.toString();
  return url.href;
}

export function classifyInquiry({ fields, honeypot, fillMs }, verified, fastFillMs = defaultLimits.fastFillMs) {
  const reasons = [];
  const email = (fields.email || '').toLowerCase();
  if (/^dir-[a-z0-9]+(?:-[a-z0-9]+)*@reg\.[a-z0-9.-]+$/.test(email)) reasons.push('directory_contact');
  if (disposableDomains.has(email.split('@')[1])) reasons.push('disposable_contact');
  if (fields.website && fields.pricing_url && Number.isFinite(fillMs) && fillMs >= 0 && fillMs < fastFillMs &&
      [...new URL(fields.website).searchParams.keys()].some(key => /^utm_/i.test(key)) &&
      normalizedUrl(fields.website) === normalizedUrl(fields.pricing_url)) reasons.push('tracked_fast_repeat');
  if (verified && honeypot) reasons.push('verified_honeypot');
  return { reasons, ruleVersion };
}

export async function inquiryFingerprint(key, { kind, fields }) {
  const entries = [];
  for (const name of Object.keys(fields).sort()) {
    let value = fields[name];
    if (!value) continue;
    if (['website', 'pricing_url', 'docs_url'].includes(name)) value = normalizedUrl(value);
    if (name === 'email') {
      const [local, domain] = value.split('@');
      value = local + '@' + domain.toLowerCase();
    }
    entries.push([name, value]);
  }
  return keyedHash(key, JSON.stringify(['inquiry', kind, entries]));
}

// Check every applicable counter in the same D1 transaction as the insert
// or claim. Each increment depends on the unique writer that actually won.
const available = 'COALESCE((SELECT used FROM inquiry_budgets WHERE day = ? AND bucket = ?), 0) < ?';
function budgetGate(buckets, { limits, day }) {
  return {
    sql: buckets.map(() => available).join(' AND '),
    args: buckets.flatMap(bucket => [day, bucket, limits[bucket]]),
  };
}

function charges(db, buckets, day, id, claim) {
  return buckets.map(bucket => db.prepare(`INSERT INTO inquiry_budgets(day, bucket, used)
    SELECT ?, ?, 1 FROM inquiry_admissions WHERE id = ? AND claim IS ?
    ON CONFLICT(day, bucket) DO UPDATE SET used = used + 1`).bind(day, bucket, id, claim));
}

function ordinaryBuckets(kind, format) {
  return format === 'json' ? [kind, 'json', 'kv'] : [kind, 'kv'];
}

function capacity({ now, day }) {
  return { status: 'capacity', retryAfter: Math.ceil(((day + 1) * dayMs - now) / 1000) };
}

function pending(row, now) {
  return { status: 'pending_kv', id: row.id, retryAfter: Math.max(1, Math.ceil((row.lease_until - now) / 1000)) };
}

async function finalize(db, row, claim, { now, limits }) {
  const [result] = await db.batch([
    db.prepare(`UPDATE inquiry_admissions SET state = 'ready', payload = NULL,
      claim = NULL, lease_until = NULL WHERE id = ? AND state = 'pending_kv' AND claim = ?`).bind(row.id, claim),
    db.prepare(`UPDATE inquiry_fingerprints SET expires = MAX(expires, ?) WHERE admission = ?
      AND EXISTS (SELECT 1 FROM inquiry_admissions WHERE id = ? AND state = 'ready')`)
      .bind(now + limits.fingerprintMs, row.id, row.id),
  ]);
  return result.meta.changes ? { status: 'ready', id: row.id } : pending(row, now);
}

async function putClaimed({ db, kv }, row, claim, config) {
  try {
    await kv.put(row.kv_key, row.payload);
    return await finalize(db, row, claim, config);
  } catch {
    // The put or its receipt may already be durable. Keep the staged bytes.
    return pending(row, config.now);
  }
}

const matching = `SELECT a.* FROM inquiry_fingerprints f JOIN inquiry_admissions a ON a.id = f.admission
  WHERE f.fingerprint = ? AND (f.expires > ? OR a.state = 'pending_kv')`;

export async function admitInquiry(options, inquiry, verification) {
  const { db, hmacKey, ruleMode = 'observe', intakeMode = 'open' } = options;
  if (intakeMode === 'hold') return { status: 'hold' };
  if (intakeMode !== 'open' || !['observe', 'quarantine'].includes(ruleMode)) throw new TypeError('Unknown intake mode');
  const { kind, format, fields } = inquiry;
  if (!['provider', 'sponsor'].includes(kind) || !['form', 'json'].includes(format) ||
      (format === 'json' && kind !== 'provider')) return { status: 'invalid' };
  const error = format === 'json' ? validateSubmission(fields) : validateFormFields(kind, fields);
  if (error) return { status: 'invalid', error };
  if (format === 'form' && verification?.allowed !== true) {
    return { status: verification?.reason === 'unavailable' ? 'unavailable' : 'challenge' };
  }
  const config = settings(options);
  const { day, now, limits } = config;
  const { reasons } = classifyInquiry(inquiry, format === 'form' && verification.verified, limits.fastFillMs);
  const quarantine = ruleMode === 'quarantine' && reasons.length > 0;
  const buckets = quarantine ? ['quarantine_' + kind] : ordinaryBuckets(kind, format);
  const gate = budgetGate(buckets, config);
  const fingerprint = await inquiryFingerprint(hmacKey, inquiry);
  const websiteGroup = fields.website ? await keyedHash(hmacKey, 'website/' + normalizedUrl(fields.website)) : null;
  const id = crypto.randomUUID();
  const claim = quarantine ? null : crypto.randomUUID();
  const date = new Date(now).toISOString();
  const kvKey = (kind === 'provider' ? 'sub:' : 'sponsor:') + date + ':' + id.replaceAll('-', '').slice(0, 12);
  const payload = JSON.stringify({ date, fields: kind === 'provider' ? { notes: '', ...fields } : fields,
    country: options.country || null, user_agent: (options.userAgent || '').slice(0, 400) });
  const ceiling = quarantine ? "AND (SELECT COUNT(*) FROM inquiry_admissions WHERE state = 'quarantine') < ?" : '';
  const results = await db.batch([
    db.prepare(`INSERT INTO inquiry_admissions
      (id, kind, format, created, state, kv_key, payload, reasons, rule_version, review_due, claim, lease_until, claims, staged_at, website_group)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (${matching}) AND ${gate.sql} ${ceiling}`)
      .bind(id, kind, format, now, quarantine ? 'quarantine' : 'pending_kv', kvKey, payload, JSON.stringify(reasons),
        ruleVersion, quarantine ? now + limits.reviewMs : null, claim, quarantine ? null : now + limits.leaseMs,
        quarantine ? 0 : 1, quarantine ? null : now, websiteGroup, fingerprint, now, ...gate.args, ...(quarantine ? [limits.unresolved] : [])),
    db.prepare(`INSERT INTO inquiry_fingerprints(fingerprint, admission, expires)
      SELECT ?, id, ? FROM inquiry_admissions WHERE id = ?
      ON CONFLICT(fingerprint) DO UPDATE SET admission = excluded.admission, expires = excluded.expires`)
      .bind(fingerprint, now + limits.fingerprintMs, id),
    ...charges(db, buckets, day, id, claim),
    db.prepare(matching).bind(fingerprint, now),
  ]);
  const row = results.at(-1).results[0];
  if (!row) return capacity(config);
  if (row.id !== id) {
    if (row.state === 'pending_kv') return repairInquiry(options, row.id);
    return { status: row.state === 'dismissed' ? 'reviewed' : row.state, id: row.id, duplicate: true };
  }
  return quarantine ? { status: 'quarantine', id } : putClaimed(options, row, claim, config);
}

export async function repairInquiry(options, id) {
  const { db, kv } = options;
  const config = settings(options);
  const { now, limits, day } = config;
  const row = await db.prepare('SELECT * FROM inquiry_admissions WHERE id = ?').bind(id).first();
  if (!row) return { status: 'missing' };
  if (row.state !== 'pending_kv') return { status: row.state, id };
  if (row.repair_issue === 'kv_conflict') return { status: 'needs_review', id };
  if (row.lease_until > now) return pending(row, now);
  if (row.claims >= limits.maxClaims || row.staged_at + limits.repairAgeMs <= now) return { status: 'needs_review', id };
  const claim = crypto.randomUUID();
  row.lease_until = now + limits.leaseMs;
  const lease = await db.prepare(`UPDATE inquiry_admissions SET claim = ?, lease_until = ?, claims = claims + 1
    WHERE id = ? AND state = 'pending_kv' AND lease_until <= ? AND claims < ?`)
    .bind(claim, row.lease_until, id, now, limits.maxClaims).run();
  if (!lease.meta.changes) return pending(row, now);
  let existing;
  try {
    existing = await kv.get(row.kv_key);
  } catch {
    return pending(row, now);
  }
  if (existing === row.payload) return finalize(db, row, claim, config);
  if (existing !== null) {
    await db.prepare("UPDATE inquiry_admissions SET repair_issue = 'kv_conflict' WHERE id = ? AND claim = ?").bind(id, claim).run();
    return { status: 'needs_review', id };
  }
  const gate = budgetGate(['kv'], config);
  const reservation = await db.prepare(`INSERT INTO inquiry_budgets(day, bucket, used)
    SELECT ?, 'kv', 1 FROM inquiry_admissions WHERE id = ? AND claim = ? AND ${gate.sql}
    ON CONFLICT(day, bucket) DO UPDATE SET used = used + 1`).bind(day, id, claim, ...gate.args).run();
  if (!reservation.meta.changes) {
    await db.prepare(`UPDATE inquiry_admissions SET claims = claims - 1, lease_until = ?
      WHERE id = ? AND claim = ?`).bind((day + 1) * dayMs, id, claim).run();
    return { ...capacity(config), id };
  }
  return putClaimed(options, row, claim, config);
}

export async function promoteInquiry(options, id) {
  const { db } = options;
  const config = settings(options);
  const { day, now, limits } = config;
  const row = await db.prepare('SELECT * FROM inquiry_admissions WHERE id = ?').bind(id).first();
  if (!row) return { status: 'missing' };
  if (row.state !== 'quarantine') return repairInquiry(options, id);
  const buckets = ordinaryBuckets(row.kind, row.format);
  const gate = budgetGate(buckets, config);
  const claim = crypto.randomUUID();
  row.lease_until = now + limits.leaseMs;
  const [update] = await db.batch([
    db.prepare(`UPDATE inquiry_admissions SET state = 'pending_kv', decision = 'promoted', staged_at = ?,
      claim = ?, lease_until = ?, claims = 1 WHERE id = ? AND state = 'quarantine' AND ${gate.sql}`)
      .bind(now, claim, row.lease_until, id, ...gate.args),
    ...charges(db, buckets, day, id, claim),
  ]);
  if (!update.meta.changes) {
    const current = await db.prepare('SELECT state FROM inquiry_admissions WHERE id = ?').bind(id).first();
    return current.state === 'quarantine' ? capacity(config) : repairInquiry(options, id);
  }
  return putClaimed(options, row, claim, config);
}

export function reviewQuarantine(db, id, decision) {
  if (!['held', 'dismissed'].includes(decision)) throw new TypeError('Invalid review decision');
  const state = decision === 'held' ? 'quarantine' : 'dismissed';
  return db.prepare("UPDATE inquiry_admissions SET decision = ?, state = ? WHERE id = ? AND state = 'quarantine'")
    .bind(decision, state, id).run();
}

export function cleanInquiryRecords(db, now = Date.now()) {
  return db.batch([
    db.prepare(`DELETE FROM inquiry_fingerprints WHERE fingerprint IN (
      SELECT f.fingerprint FROM inquiry_fingerprints f JOIN inquiry_admissions a ON a.id = f.admission
      WHERE f.expires <= ? AND a.state != 'pending_kv' ORDER BY f.expires LIMIT 100)`).bind(now),
    db.prepare(`UPDATE inquiry_admissions SET payload = NULL WHERE id IN (
      SELECT id FROM inquiry_admissions WHERE state = 'dismissed' AND payload IS NOT NULL LIMIT 100)`),
  ]);
}
