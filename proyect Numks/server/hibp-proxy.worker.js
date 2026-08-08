/**
 * Cloudflare Worker — k-anonymity proxy for the HIBP Range API. Receives
 * only a 5-hex-char prefix, never the password or the full hash. Caches
 * at the edge (Cache API) and rate-limits per IP via KV. CORS restricted
 * to our own origin — never wide open ('*').
 *
 * Expected bindings (see wrangler.toml):
 *   - RATE_LIMIT_KV: KV namespace for the rate-limit counters
 *   - ALLOWED_ORIGIN: string, e.g. "https://yourdomain.com"
 */
import { isValidPrefix, checkRateLimit } from './hibp-proxy-logic.js';

const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const CACHE_TTL_SECONDS = 60 * 60; // 1h — the HIBP corpus doesn't change minute to minute

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
  };
}

function withCors(response, env) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(corsHeaders(env))) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(env) });
    }
    if (request.method !== 'GET') {
      return new Response('method not allowed', { status: 405, headers: corsHeaders(env) });
    }

    const url = new URL(request.url);
    const prefix = (url.searchParams.get('prefix') || '').toUpperCase();
    if (!isValidPrefix(prefix)) {
      // We never echo the raw input back in the error, even though
      // here it's only 5 hex chars — a habit kept consistent throughout
      // this project.
      return new Response('invalid prefix', { status: 400, headers: corsHeaders(env) });
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const allowed = await checkRateLimit(env.RATE_LIMIT_KV, ip);
    if (!allowed) {
      return new Response('rate limit exceeded', {
        status: 429,
        headers: { ...corsHeaders(env), 'Retry-After': String(60) },
      });
    }

    // Edge Cache API: there are only 2^20 possible prefixes in total,
    // very high hit rate — avoids hitting HIBP on every repeated request.
    const cacheKey = new Request(url.toString(), request);
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) return withCors(cached, env);

    let upstream;
    try {
      upstream = await fetch(HIBP_RANGE_URL + prefix, {
        headers: { 'Add-Padding': 'true' }, // mitigates size/timing inference on the response
        cf: { cacheTtl: CACHE_TTL_SECONDS, cacheEverything: true },
      });
    } catch {
      // HIBP down/unreachable. The client already distinguishes this
      // state from "no matches" — see checkBreach() in strength-client.js.
      return new Response('upstream unavailable', { status: 502, headers: corsHeaders(env) });
    }
    if (!upstream.ok) {
      return new Response('upstream error', { status: 502, headers: corsHeaders(env) });
    }

    const body = await upstream.text();
    const response = new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
        ...corsHeaders(env),
      },
    });

    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  },
};
