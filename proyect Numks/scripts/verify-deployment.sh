#!/usr/bin/env bash
# Verifies a REAL deployment (Cloudflare Pages + the HIBP proxy Workers
# Route) over the public internet. Unlike scripts/e2e-smoke.sh, this
# never ran successfully as part of this project's work — there is
# nothing to point it at yet. Run it yourself once Part A/B of
# docs/DEPLOYMENT.md are done:
#
#   bash scripts/verify-deployment.sh https://your-real-domain.example
set -euo pipefail

BASE="${1:?usage: verify-deployment.sh <base-url, e.g. https://example.com>}"
BASE="${BASE%/}"

fail=0
check_contains() {
  local desc="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -qi "$needle"; then
    echo "PASS  $desc"
  else
    echo "FAIL  $desc (did not find: $needle)"
    fail=1
  fi
}
check_eq() {
  local desc="$1" expected="$2" actual="$3"
  if [ "$actual" = "$expected" ]; then
    echo "PASS  $desc"
  else
    echo "FAIL  $desc (expected [$expected], got [$actual])"
    fail=1
  fi
}

echo "=== security headers (index page) ==="
HEADERS="$(curl -s -I "$BASE/")"
check_contains "Content-Security-Policy present" "content-security-policy" "$HEADERS"
check_contains "CSP has frame-ancestors 'none' (meta tags can't set this — HTTP-only check)" "frame-ancestors 'none'" "$HEADERS"
check_contains "Strict-Transport-Security present" "strict-transport-security" "$HEADERS"
check_contains "X-Frame-Options: DENY present" "x-frame-options: deny" "$HEADERS"
check_contains "X-Content-Type-Options: nosniff present" "x-content-type-options: nosniff" "$HEADERS"

echo "=== cache contract for versioned assets ==="
check_eq "dictionary manifest -> no-cache" "no-cache" \
  "$(curl -s -I "$BASE/dictionary/manifest.json" | grep -i '^cache-control:' | sed 's/^[Cc]ache-[Cc]ontrol: *//' | tr -d '\r\n')"
check_eq "wordlist manifest -> no-cache" "no-cache" \
  "$(curl -s -I "$BASE/wordlist/manifest.json" | grep -i '^cache-control:' | sed 's/^[Cc]ache-[Cc]ontrol: *//' | tr -d '\r\n')"

DHASH="$(curl -s "$BASE/dictionary/manifest.json" | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).file))")"
WHASH="$(curl -s "$BASE/wordlist/manifest.json" | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).file))")"
check_eq "dictionary hashed file -> immutable" "public, max-age=31536000, immutable" \
  "$(curl -s -I "$BASE/dictionary/$DHASH" | grep -i '^cache-control:' | sed 's/^[Cc]ache-[Cc]ontrol: *//' | tr -d '\r\n')"
check_eq "wordlist hashed file -> immutable" "public, max-age=31536000, immutable" \
  "$(curl -s -I "$BASE/wordlist/$WHASH" | grep -i '^cache-control:' | sed 's/^[Cc]ache-[Cc]ontrol: *//' | tr -d '\r\n')"

echo "=== HIBP proxy Workers Route (same-origin) ==="
# 5BAA6 is the real SHA-1 prefix for the password "password" — this
# should always come back with a non-empty breach list on a working proxy.
PROXY_BODY="$(curl -s "$BASE/api/pwned-range?prefix=5BAA6")"
if [ -n "$PROXY_BODY" ]; then
  echo "PASS  /api/pwned-range returns a non-empty body"
else
  echo "FAIL  /api/pwned-range returned nothing — check the Workers Route (docs/DEPLOYMENT.md Part A)"
  fail=1
fi

echo "=== pages load ==="
for path in / /demo.html /generator-demo.html; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE$path")"
  check_eq "$path -> 200" "200" "$code"
done

exit $fail
