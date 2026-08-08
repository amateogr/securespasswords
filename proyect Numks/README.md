# Password Tools

Client-side password strength checker and password generator. No password
ever leaves the browser except for an explicit, opt-in k-anonymity breach
check that only ever transmits 5 hex characters — never the password, never
the full hash.

## Modules

| Module | Status | Entry point |
| --- | --- | --- |
| 1 — Strength checker | Complete, tested | `demo.html` |
| 2 — Password generator | Complete, tested | `generator-demo.html` |
| 3 — Infrastructure | Partial — see below | `server/`, `_headers` |

**Module 3 in detail:** the HIBP proxy (`server/hibp-proxy.worker.js`) is
complete Cloudflare Worker code with its own test suite
(`server/hibp-proxy-logic.test.mjs`), but it has **not been deployed** —
`server/wrangler.toml` still has a placeholder KV namespace id. The `/_headers`
file targets Cloudflare Pages and is written and reviewed but **unverified
against the real platform**. Everything else in this repo (the two demo
pages, the dev server, the build scripts, all four unit-test suites, the
end-to-end smoke test) has been run and verified locally.

## Architecture

- **No backend for scoring or generation.** Both run entirely in the
  browser; the strength checker isolates its computation in a Web Worker.
- **Dictionaries are versioned static assets, not bundled code.** The common-password
  corpus (a Bloom filter) and the passphrase wordlist are fetched lazily,
  behind a manifest + content-hashed filename, so updating either never
  breaks a client's existing cache (see `scripts/build-dictionary.mjs`,
  `scripts/build-wordlist.mjs`, and the cache rules in `_headers`).
- **The HIBP breach check goes through our own proxy, never directly to
  the third party.** This keeps client IPs off HIBP's logs, lets us cache
  and rate-limit centrally, and means our CSP's `connect-src` never needs
  an external allowance.
- **CSP with no `unsafe-inline`.** All CSS and JS live in external files
  (`styles.css`, `demo-app.js`, `generator-app.js`) specifically so the
  policy can stay strict.

```
index.html           landing page, links to both modules
demo.html             Module 1 UI
demo-app.js
generator-demo.html   Module 2 UI
generator-app.js
styles.css            shared stylesheet

strength-engine.js     scoring: entropy + pattern detection
strength.worker.js     Web Worker wrapper around strength-engine.js
strength-client.js     main-thread API for the worker
generator-engine.js     CSPRNG password/passphrase generation
clipboard-utils.js      copy-with-auto-clear
bloom-filter.js
dictionary-loader.js / wordlist-loader.js   lazy asset loading
dictionary-seed.js / wordlist-demo.js       small embedded placeholders

scripts/
  build-dictionary.mjs / build-wordlist.mjs   offline asset builders
  dev-server.mjs                              local static server, mirrors prod cache rules
  test-all.mjs                                test runner (no framework)
  e2e-smoke.sh                                HTTP-level smoke test

server/
  hibp-proxy.worker.js       Cloudflare Worker (not deployed)
  hibp-proxy-logic.js        its testable pure logic
  wrangler.toml               deployment config (placeholder KV id)

_headers                     Cloudflare Pages security + cache headers
.github/workflows/ci.yml     build + test + e2e on every push
```

## Documentation

- `docs/DATA-SOURCES.md` — provenance and licensing for the real
  dictionary and wordlist corpora, including known fidelity gaps
- `docs/HIBP-PROXY-ARCHITECTURE.md` — how the k-anonymity breach check
  works end to end
- `docs/DEPLOYMENT.md` — step-by-step runbook for deploying the Worker
  and the Pages site, plus a post-deploy verification script
- `THIRD-PARTY-NOTICES.md` — required attribution for the two bundled
  data corpora (EFF, CC BY; SecLists, MIT). This project's own code has
  no licence file yet — deliberately left for the project owner to pick.

## Running locally

```
npm run build   # generates the dictionary/wordlist assets from the
                # real corpora in scripts/sources/ (see docs/DATA-SOURCES.md)
npm run dev     # static server on :8080, same cache rules as production
npm test        # all four unit-test suites
npm run e2e     # HTTP-level smoke test (headers, path traversal, routes)
npm run ci      # build + test + e2e, exactly what CI runs
```

`demo.html` and `generator-demo.html` use ES modules and Web Workers, so
they must be served over HTTP — opening them via `file://` will fail.

## Known limitations

- The dictionary and wordlist are real corpora now (see
  `docs/DATA-SOURCES.md`), not synthetic placeholders — but neither is
  the full canonical set. The wordlist is 7774/7776 EFF words (~0.001
  bits/word short, immaterial). The dictionary is 670 unique entries
  from SecLists' top-1000, not a top-10K/100K/1M list — a reasonable
  follow-up, blocked this session by the fetch mechanism available for
  large raw files, not by design.
- The tiny embedded fallbacks (`dictionary-seed.js`, `wordlist-demo.js`)
  are intentionally much smaller than the real corpora — they exist only
  for the case where the real asset fails to load, not as a substitute.
- The clipboard auto-clear (`clipboard-utils.js`) can only *verify* before
  clearing when `clipboard-read` permission is already granted; otherwise
  it clears unconditionally after the TTL, which can overwrite unrelated
  clipboard content copied in the meantime. This is a disclosed trade-off,
  not an oversight — see the comment in that file.
- No production deployment has happened. `docs/DEPLOYMENT.md` has exact
  commands for both the Worker and the Pages site, and
  `scripts/verify-deployment.sh` is ready to validate one once it
  exists — none of it has been run against the real platform yet.
