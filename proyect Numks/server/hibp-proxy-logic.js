/**
 * HIBP proxy business logic, separated from the Cloudflare Workers
 * runtime (KV, caches.default, ctx.waitUntil) so it can be tested with
 * plain Node — no Miniflare, no wrangler.
 */

export const RATE_LIMIT_WINDOW_SECONDS = 60;
export const RATE_LIMIT_MAX_REQUESTS = 30; // per IP, per window

export function isValidPrefix(prefix) {
  return typeof prefix === 'string' && /^[0-9A-Fa-f]{5}$/.test(prefix);
}

/**
 * A simple token bucket over an injected `store`: any object with
 * get(key) -> Promise<string|null> and put(key, value, {expirationTtl}) ->
 * Promise<void> — the Cloudflare KV interface, but also easy to stub in
 * memory for tests.
 */
export async function checkRateLimit(
  store,
  ip,
  { windowSeconds = RATE_LIMIT_WINDOW_SECONDS, maxRequests = RATE_LIMIT_MAX_REQUESTS } = {},
) {
  const key = `rl:${ip}`;
  const raw = await store.get(key);
  const count = raw ? Number(raw) : 0;
  if (count >= maxRequests) return false;
  await store.put(key, String(count + 1), { expirationTtl: windowSeconds });
  return true;
}
