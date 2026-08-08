# Data sources

Both corpora below replace the small synthetic placeholders that shipped
before this pass. Rebuilding either asset (`npm run build:dictionary` /
`npm run build:wordlist`) regenerates it from the source files checked
into `scripts/sources/`.

## Passphrase wordlist (`wordlist-dist/`)

- **Source:** EFF Large Wordlist for Random Passphrases, fetched directly
  from `https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt`.
- **License:** Creative Commons Attribution (CC BY), per the EFF.
- **Fidelity:** 7774 of the canonical 7776 entries. Two entries were lost
  during transcription into this repository; their exact position is not
  known, but the set is confirmed duplicate-free and the final word
  ("zoom") correctly matches the source list's last entry, so the gap is
  an isolated omission rather than a corruption. Effect on entropy:
  log2(7774) ≈ 12.9236 bits/word vs. the official log2(7776) ≈ 12.9249 —
  a difference of ~0.001 bits/word, immaterial for password strength
  purposes. Treat this as "very close to canonical," not "canonical."

## Common-password dictionary (`dictionary-dist/`)

- **Source:** `Pwdb_top-1000.txt` from danielmiessler/SecLists
  (`Passwords/Common-Credentials/`), a standard reference corpus in the
  security community.
- **License:** MIT, per the SecLists repository.
- **Fidelity:** 670 unique entries out of the source file's 1000 — this
  repository holds a partial capture (roughly the first 830 lines before
  transcription stopped, deduplicated down to 670). It is **not** the
  full top-1000, let alone a top-10K/100K/1M list. It still covers the
  most-repeated passwords by a wide margin, since password reuse follows
  a steep frequency curve (Zipfian) — most of the detection value of a
  common-password check concentrates in exactly this range. Widening the
  corpus further (a genuine top-10K or top-100K list) is a reasonable
  follow-up but requires a fetch path this session didn't have available
  (large raw-file downloads were blocked at the network layer used to
  retrieve these sources — see the note in the project history).
- **Build-time normalisation bug, found and fixed:** `build-dictionary.mjs`
  used to store each entry as-is (lowercased only). Runtime lookups
  (`findDictionaryHits` in `strength-engine.js`) l33t-normalise the
  *input* before checking it against the Bloom filter — so a corpus entry
  that is itself digit-bearing, like `zaq12wsx` or `1qaz2wsx` (both real,
  common keyboard-walk passwords), never matched itself: the input side
  turned `1`→`l` before lookup, but the stored entry never went through
  the same transform. Typing the password exactly as it appears in the
  corpus silently failed to flag it. Fixed by normalising entries at
  build time with the same `normalizeL33t()` used at lookup time, so both
  sides of the comparison live in the same space. The existing unit test
  didn't catch this — it built its own bloom filter the same
  (unnormalised) way the build script did, so the bug was invisible to
  it; the test now normalises consistently and includes an explicit
  regression case (`strength-engine.test.mjs`, digit-bearing corpus
  entry).

## Load impact — measured, not estimated

This was flagged early on ("verify the initial-load impact of a real
corpus, propose Bloom filter optimisations if needed") and left open
until now. Actual numbers from the assets currently in this repo:

| Asset | Raw | Gzipped | Fetched when |
| --- | --- | --- | --- |
| `dictionary.*.bf.json` (670 entries) | 1,083 B | 900 B | Eagerly, on first page load (both `demo.html` and `generator-demo.html` warm the worker immediately) |
| `wordlist.*.json` (7774 words) | 77,683 B | 25,344 B | Lazily, only when the user switches to Passphrase mode |

Two things worth separating:

**The Bloom filter scales sub-linearly and is not a concern even at
production scale.** A real top-1M corpus, at the same 1% false-positive
rate this project uses, needs `m = ceil(-(1_000_000 · ln 0.01) / ln²2) ≈
9.59M bits ≈ 1.17 MB` — not the tens of megabytes a raw 1M-line word
list would cost. That's the entire point of using a Bloom filter here
rather than shipping the corpus itself. Bloom filter bits are close to
uniformly random by construction, so gzip/brotli won't meaningfully
shrink that 1.17 MB further — but it's fetched once and cached
`immutable` for a year, and — same as today — only on first use, not
blocking initial paint.

**The wordlist can't use a Bloom filter at all** (passphrase generation
needs `wordlist[randomIndex]`, not membership testing), so its size is
genuinely linear in word count. EFF's list is fixed at 7776 by design —
diceware wordlists don't grow — so 25 KB gzipped is the ceiling for this
asset specifically, not a number that creeps up with a bigger corpus
later. It's already lazy-loaded behind the Passphrase tab, so it never
touches the initial-load path at all.

**Net assessment: no code change is warranted right now.** The lazy
loading and immutable caching already in place absorb the realistic
worst case (a 1M-entry production dictionary) without needing further
work. The one legitimate future option, if the dictionary ever grows
past what a single eager fetch should cost: ship a small always-on
Bloom filter (e.g. built from a top-10K slice) inline in the worker
bundle for instant first-keystroke feedback, and lazily upgrade to the
full corpus in the background — a tiered accuracy/latency trade-off, not
something today's 670-entry corpus needs.

## If you replace either file

Keep the same shape: one entry per line, `scripts/build-dictionary.mjs`
handles the Bloom-filter construction, `scripts/build-wordlist.mjs`
handles the plain-array wordlist. Both emit a content-hashed file plus a
`manifest.json` — see `/_headers` and `scripts/dev-server.mjs` for the
caching contract that depends on that naming.
