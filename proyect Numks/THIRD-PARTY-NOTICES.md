# Third-party notices

This project's own code is under the PolyForm Noncommercial License
1.0.0 — see `LICENSE`. Both third-party corpora below are compatible
with wrapping them in a more restrictive licence: CC BY 3.0 isn't
share-alike, and MIT explicitly permits sublicensing under different
terms, so long as attribution is preserved. That's what the rest of
this file exists to do.

The two data files bundled under `scripts/sources/` and built into
`dictionary-dist/` / `wordlist-dist/` are third-party and carry their
own licences, reproduced below. Both require attribution to remain
distributable; removing this file while still shipping the built assets
would put the project out of compliance with the wordlist's licence.

---

## EFF Large Wordlist for Random Passphrases

- **Files:** `scripts/sources/eff_large_wordlist_raw.txt`,
  `scripts/sources/eff_words_only.txt`, and the built `wordlist-dist/`
  output derived from them.
- **Author:** Electronic Frontier Foundation (https://www.eff.org)
- **Source:** https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt
- **Licence:** Creative Commons Attribution 3.0 Unported (CC BY 3.0)
  — https://creativecommons.org/licenses/by/3.0/us/
- **Attribution statement:** "EFF Large Wordlist" by the Electronic
  Frontier Foundation, used under CC BY 3.0. No changes were made to the
  word list content beyond the incomplete transcription noted in
  `docs/DATA-SOURCES.md` (7774 of the canonical 7776 entries).

## SecLists common-password corpus

- **Files:** `scripts/sources/seclists_top1000_partial.txt`,
  `scripts/sources/seclists_top1000_unique.txt`, and the built
  `dictionary-dist/` output derived from them.
- **Author:** Daniel Miessler and SecLists contributors
  (https://github.com/danielmiessler/SecLists)
- **Source:** `Passwords/Common-Credentials/` in the SecLists repository
- **Licence:** MIT — see
  https://github.com/danielmiessler/SecLists/blob/master/LICENSE
- **Note:** this repository holds a partial, deduplicated capture (670
  of 1000 entries) — see `docs/DATA-SOURCES.md` for why.
