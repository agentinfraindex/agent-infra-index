const slotMs = 6 * 60 * 60 * 1000;
const eligible = "digest_slot IS NULL AND state IN ('ready', 'quarantine')";

export async function sendInquiryDigest({ db, send, mode = 'off', now = Date.now(), batchSize = 10 }) {
  if (mode === 'off') return { status: 'off' };
  if (mode !== 'digest' || typeof send !== 'function') throw new TypeError('Invalid digest configuration');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 10) throw new RangeError('Invalid digest batch size');

  const slot = Math.floor(now / slotMs);
  const claim = crypto.randomUUID();
  const [reservation, , batch] = await db.batch([
    // Leave an uncertain receipt even if execution stops immediately after claiming.
    db.prepare(`INSERT INTO inquiry_digest_slots(slot, claim, state, created)
      SELECT ?, ?, 'needs_review', ? WHERE EXISTS (SELECT 1 FROM inquiry_admissions WHERE ${eligible})
      ON CONFLICT(slot) DO NOTHING`).bind(slot, claim, now),
    db.prepare(`UPDATE inquiry_admissions SET digest_slot = ? WHERE id IN (
      SELECT id FROM inquiry_admissions WHERE ${eligible} ORDER BY created, id LIMIT ?
    ) AND EXISTS (SELECT 1 FROM inquiry_digest_slots WHERE slot = ? AND claim = ?)`).bind(slot, batchSize, slot, claim),
    db.prepare(`SELECT id, kind, inquiry_admissions.state, inquiry_admissions.created FROM inquiry_admissions
      JOIN inquiry_digest_slots ON slot = digest_slot WHERE slot = ?
      AND inquiry_digest_slots.claim = ? ORDER BY inquiry_admissions.created, id`)
      .bind(slot, claim),
  ]);
  if (!reservation.meta.changes) return { status: 'idle' };
  const rows = batch.results;
  const digest = {
    provider: rows.filter(row => row.kind === 'provider').length,
    sponsor: rows.filter(row => row.kind === 'sponsor').length,
    quarantine: rows.filter(row => row.state === 'quarantine').length,
    oldestAgeSeconds: Math.max(0, Math.floor((now - rows[0].created) / 1000)),
    references: rows.map(row => row.id),
  };
  try {
    if (await send(digest) === true) {
      await db.prepare("UPDATE inquiry_digest_slots SET state = 'delivered' WHERE slot = ? AND claim = ?").bind(slot, claim).run();
      return { status: 'delivered', slot };
    }
  } catch {
    // Transport acceptance or receipt persistence is uncertain.
  }
  return { status: 'needs_review', slot };
}
