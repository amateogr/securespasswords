# HIBP (Have I Been Pwned) proxy architecture

This document was drafted from an external review of the project. Two
inaccuracies relative to the actual implementation have been corrected
before filing it here — see the note at the end of §2.

## 1. Purpose

This proxy lets the tool check whether a password has appeared in a
known data breach, without ever sending the password — or even its full
hash — anywhere. The client never transmits plaintext, not even to our
own server, in order to preserve the zero-exposure design and to keep
the strict Content Security Policy (`connect-src 'self'`, no third-party
origins) intact end to end.

## 2. System components

- **Client (browser):** runs the initial cryptographic step using the
  native Web Crypto API (`crypto.subtle.digest('SHA-1', ...)`).
- **Proxy (Cloudflare Worker):** a stateless intermediary that handles
  requests to the public HIBP API. Implementation: `server/hibp-proxy.worker.js`.
- **Edge cache (Workers Cache API, `caches.default`):** caches HIBP Range
  responses at the edge, TTL 1 hour (`CACHE_TTL_SECONDS = 3600` in the
  worker). Since there are only 2^20 possible 5-character hex prefixes in
  total, the cache hit rate is very high in practice.
- **Rate-limit store (Cloudflare KV, `RATE_LIMIT_KV`):** holds per-IP
  request counters only — a token-bucket implemented in
  `server/hibp-proxy-logic.js`, window 60s, 30 requests/IP by default.
  KV is not used for caching HIBP responses; that is the Cache API's job
  above. Conflating the two was the main inaccuracy in the original
  draft of this document — worth calling out explicitly since a future
  reader debugging cache behaviour would otherwise look in the wrong
  place.

## 3. Privacy model: k-anonymity

1. **Local hashing:** the client's Web Worker computes a SHA-1 of the
   password locally.
2. **Splitting:** the hash is split into a 5-character prefix and the
   remaining suffix.
3. **Transmission:** only the prefix travels to our Cloudflare Worker,
   via `GET`. The suffix never leaves the device.
4. **Proxy resolution:** the Worker queries HIBP's Range API
   (`https://api.pwnedpasswords.com/range/{prefix}`), which returns every
   suffix sharing that prefix along with its breach count.
5. **Local match:** the full list comes back to the client, which checks
   its own (still-secret) suffix against it locally.

## 4. Security and scalability properties

- **CSP compliance:** routing the request through our own Worker means
  `connect-src` never needs a third-party exception — everything stays
  under `'self'`.
- **Abuse protection:** the edge cache absorbs repeat lookups of the same
  prefix without ever reaching HIBP again inside the TTL window; the KV-backed
  rate limit caps worst-case load per client IP regardless of cache state.
- **User IP protection:** HIBP only ever sees Cloudflare's own egress IP,
  never the end user's.
- **No header leakage to the third party:** the Worker issues a fresh
  outbound `fetch()` to HIBP with only the headers it explicitly sets
  (`Add-Padding: true`, to reduce response-size-based inference) — the
  original request's headers (User-Agent, Referer, etc.) are never
  forwarded, because they were never attached to that outbound request
  in the first place.

## Status

Code complete and unit-tested (`server/hibp-proxy-logic.test.mjs`).
**Not deployed** — see `docs/DEPLOYMENT.md` for the steps required, which
this document deliberately doesn't duplicate.
