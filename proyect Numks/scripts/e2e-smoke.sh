#!/usr/bin/env bash
# E2E smoke test for the dev-server against real HTTP traffic — not
# static evaluation. The 3 real bugs found in dev-server.mjs during
# development (traversal guard, manifest path, hashed-file regex) would
# have been caught automatically by this script instead of by hand.
set -euo pipefail

PORT="${E2E_PORT:-8299}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

node scripts/build-dictionary.mjs scripts/sources/seclists_top1000_unique.txt ./dictionary-dist >/dev/null
node scripts/build-wordlist.mjs scripts/sources/eff_words_only.txt ./wordlist-dist >/dev/null

node scripts/dev-server.mjs --port="$PORT" --root=. --dict=./dictionary-dist --wordlist=./wordlist-dist \
  > /tmp/e2e-devserver.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
sleep 1

fail=0
check() {
  local desc="$1" expected="$2" actual="$3"
  if [ "$actual" != "$expected" ]; then
    echo "FAIL  $desc (expected [$expected], got [$actual])"
    fail=1
  else
    echo "PASS  $desc"
  fi
}

cache_header() {
  curl -s -I "$1" | grep -i '^cache-control:' | sed 's/^[Cc]ache-[Cc]ontrol: *//' | tr -d '\r\n'
}

DHASH=$(node -e "console.log(JSON.parse(require('fs').readFileSync('dictionary-dist/manifest.json')).file)")
WHASH=$(node -e "console.log(JSON.parse(require('fs').readFileSync('wordlist-dist/manifest.json')).file)")

check "dict manifest -> no-cache" "no-cache" \
  "$(cache_header "http://localhost:$PORT/dictionary/manifest.json")"
check "dict hashfile -> immutable" "public, max-age=31536000, immutable" \
  "$(cache_header "http://localhost:$PORT/dictionary/$DHASH")"
check "wordlist manifest -> no-cache" "no-cache" \
  "$(cache_header "http://localhost:$PORT/wordlist/manifest.json")"
check "wordlist hashfile -> immutable" "public, max-age=31536000, immutable" \
  "$(cache_header "http://localhost:$PORT/wordlist/$WHASH")"
check "traversal ..%2f -> 403" "403" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/dictionary/..%2fstrength-engine.js")"
check "index.html -> 200" "200" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/index.html")"
check "/ -> 200 (serves index.html)" "200" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/")"
check "demo.html -> 200" "200" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/demo.html")"
check "generator-demo.html -> 200" "200" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/generator-demo.html")"
check "styles.css -> 200" "200" \
  "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/styles.css")"

exit $fail
