// The composite primary key also indexes expiry. D1 serializes the batch so
// simultaneous requests cannot all claim the last slot in a window.
export const windowSeconds = 600;
export const attemptLimit = 5;

export async function retryAfter(db, ip, now = Date.now()) {
  if (!ip) throw new Error('Missing edge client address');
  const seconds = Math.floor(now / 1000);
  const window = Math.floor(seconds / windowSeconds);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(window + '/' + ip));
  const client = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const [, reservation] = await db.batch([
    db.prepare('DELETE FROM submission_limits WHERE window < ?').bind(window),
    db.prepare(`INSERT INTO submission_limits (window, client, attempts) VALUES (?, ?, 1)
      ON CONFLICT (window, client) DO UPDATE SET attempts = attempts + 1
      WHERE attempts < ?`).bind(window, client, attemptLimit),
  ]);
  return reservation.meta.changes ? 0 : windowSeconds - seconds % windowSeconds;
}
