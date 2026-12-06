export const windowSeconds = 600;
export const attemptLimit = 5;

// Local test runners can exercise the original call signature. Hosted
// routes must share a configured key across instances.
let localKey;
export async function keyedHash(key, input) {
  if (!key) throw new TypeError('Missing HMAC key');
  const encoder = new TextEncoder();
  const hmac = typeof key === 'string'
    ? await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    : key;
  const digest = await crypto.subtle.sign('HMAC', hmac, encoder.encode(input));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function retryAfter(db, ip, now = Date.now(), key = undefined,
  { secondsPerWindow = windowSeconds, attempts = attemptLimit } = {}) {
  if (!ip) throw new Error('Missing edge client address');
  if (!Number.isSafeInteger(secondsPerWindow) || secondsPerWindow < 1 || !Number.isSafeInteger(attempts) || attempts < 1) {
    throw new TypeError('Invalid attempt limit');
  }
  if (key === undefined && typeof process !== 'undefined' && process.env?.NODE_TEST_CONTEXT) {
    localKey ??= crypto.randomUUID();
    key = localKey;
  }
  const seconds = Math.floor(now / 1000);
  const window = Math.floor(seconds / secondsPerWindow);
  const client = await keyedHash(key, 'ip/' + window + '/' + ip);
  const reservation = await db.prepare(`INSERT INTO submission_limits (window, client, attempts) VALUES (?, ?, 1)
    ON CONFLICT (window, client) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ?`).bind(window, client, attempts).run();
  return reservation.meta.changes ? 0 : secondsPerWindow - seconds % secondsPerWindow;
}

export function cleanExpiredLimits(db, now = Date.now(), secondsPerWindow = windowSeconds) {
  const window = Math.floor(now / (1000 * secondsPerWindow));
  return db.prepare(`DELETE FROM submission_limits WHERE (window, client) IN
    (SELECT window, client FROM submission_limits WHERE window < ? ORDER BY window, client LIMIT 100)`).bind(window).run();
}
