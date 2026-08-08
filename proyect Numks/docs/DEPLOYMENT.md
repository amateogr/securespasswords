# Deployment runbook

**Why this is a runbook and not something already done:** deploying to
Cloudflare requires an authenticated account and real API credentials.
This sandbox has neither network access to Cloudflare nor your
credentials, and pasting API tokens into a chat isn't something you
should do anyway. Everything below is written and ready to run, but
none of it has been executed — treat every command as unverified against
the real platform until you've run it yourself.

## Part A — Deploy the HIBP proxy Worker

```bash
npm install -g wrangler        # or use `npx wrangler ...` throughout, no global install needed
wrangler login

# Creates the KV namespace and prints its id
wrangler kv namespace create RATE_LIMIT_KV
```

Copy the `id` from the output into `server/wrangler.toml`, replacing the
placeholder:

```toml
[[kv_namespaces]]
binding = "RATE_LIMIT_KV"
id = "paste-the-real-id-here"

[vars]
ALLOWED_ORIGIN = "https://your-real-domain.example"
```

```bash
cd server
wrangler deploy
```

### Routing decision — read before deploying

`checkBreach()` in `strength-client.js` calls `/api/pwned-range` as a
**relative, same-origin** path. That's deliberate: it's what lets the
CSP's `connect-src` stay at `'self'` with no third-party exception (see
`docs/HIBP-PROXY-ARCHITECTURE.md` §4). To keep that property:

- **Do** attach a Cloudflare Workers Route so `your-domain.example/api/pwned-range*`
  points at this Worker, on the same domain as the Pages site.
- **Don't** call the Worker's own `*.workers.dev` URL directly from the
  client — that makes it a cross-origin request, which means either
  loosening `connect-src` (weakens the CSP this project has been
  deliberately strict about) or relying solely on the Worker's CORS
  headers as the only boundary. The same-origin route avoids that
  trade-off entirely; take it unless you have a specific reason not to.

## Part B — Deploy the static site to Cloudflare Pages

```bash
npm run build   # regenerates dictionary-dist/ and wordlist-dist/ from
                # the real corpora in scripts/sources/ — these are
                # gitignored, so Pages must run this as part of its own
                # build step, not rely on them being committed
```

In the Cloudflare Pages project settings:
- Build command: `npm run build`
- Build output directory: repository root (`.`) — this is a static
  multi-page site with no bundler
- Cloudflare Pages picks up `/_headers` automatically; no extra config
  needed for the CSP/HSTS/cache rules in that file

Attach the Workers Route from Part A to the same custom domain the Pages
project is served on.

## Part C — Verify after deploying

`scripts/verify-deployment.sh` runs the same class of checks as
`scripts/e2e-smoke.sh`, but against a real deployed URL over the public
internet instead of the local dev server:

```bash
bash scripts/verify-deployment.sh https://your-real-domain.example
```

It checks: CSP/HSTS/X-Frame-Options headers present on a page response,
correct `Cache-Control` on the manifest vs. the hashed dictionary/wordlist
files, and that `/api/pwned-range?prefix=5BAA6` (a real HIBP prefix, the
one for the password "password") returns a non-empty breach list — a
working end-to-end proof that the Workers Route from Part A is wired up
correctly.

If any check fails, the two usual causes are: the Workers Route isn't
attached to the same domain (Part A), or the KV namespace id in
`wrangler.toml` doesn't match a real namespace (Part A, first step).
