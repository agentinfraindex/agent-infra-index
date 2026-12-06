const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const serviceErrors = ['internal-error', 'missing-input-secret', 'invalid-input-secret', 'bad-request'];

async function checkToken(fetcher, signal, { token, secret, hostname, action }) {
  const response = await fetcher(siteverify, {
    method: 'POST', redirect: 'error', signal,
    body: new URLSearchParams({ secret, response: token }),
  });
  if (!response.ok) return 'unavailable';
  const data = await response.json();
  if (typeof data?.success !== 'boolean') return 'unavailable';
  if (!data.success) {
    const codes = data['error-codes'];
    return Array.isArray(codes) && codes.some(code => serviceErrors.includes(code)) ? 'unavailable' : 'invalid';
  }
  if (typeof data.hostname !== 'string' || typeof data.action !== 'string') return 'unavailable';
  return data.hostname === hostname && data.action === action ? 'verified' : 'invalid';
}

export async function verifyTurnstile({
  mode = 'off', token, secret, hostname, action, fetch: fetcher = fetch, timeoutMs = 3000,
}) {
  if (!['off', 'observe', 'enforce'].includes(mode)) throw new TypeError('Unknown Turnstile mode');
  const result = reason => ({ reason, verified: reason === 'verified', allowed: mode !== 'enforce' || reason === 'verified' });
  if (mode === 'off') return result('off');
  if (!secret || !hostname || !['submit', 'sponsor'].includes(action)) throw new TypeError('Missing Turnstile configuration');
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) return result('invalid');
  const controller = new AbortController();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve('unavailable'); }, timeoutMs);
  });
  try {
    const check = checkToken(fetcher, controller.signal, { token, secret, hostname, action });
    return result(await Promise.race([check, timeout]));
  } catch {
    return result('unavailable');
  } finally {
    clearTimeout(timer);
  }
}
