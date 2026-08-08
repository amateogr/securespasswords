/**
 * Password strength scoring engine.
 *
 * Design: Shannon entropy as a baseline, with a penalty for segments an
 * attacker doesn't need to brute-force (repeats, sequences, keyboard
 * adjacency, dictionary hits with l33t normalisation, date patterns).
 * A simplified approximation of zxcvbn's "guesses per token" model — not
 * an empirically calibrated crack-time estimate (see the caveats
 * wherever this engine's output is surfaced).
 *
 * Every function is O(n) or O(n·k) with k bounded — no multi-quantifier
 * regex over the whole string, to rule out ReDoS on adversarial long
 * input.
 */

export const PATTERN_LABEL = {
  repeat: 'repeated characters',
  sequence: 'sequence',
  keyboard: 'keyboard pattern',
  dictionary: 'dictionary word',
  date: 'date',
  personal: 'personal detail',
};

export const MAX_PASSWORD_LENGTH = 128;

const CLASS_SIZE = { lower: 26, upper: 26, digit: 10, symbol: 33, extended: 100, other: 1 };

function classifyChar(ch) {
  const code = ch.codePointAt(0);
  if (code >= 97 && code <= 122) return 'lower';
  if (code >= 65 && code <= 90) return 'upper';
  if (code >= 48 && code <= 57) return 'digit';
  if (
    (code >= 33 && code <= 47) ||
    (code >= 58 && code <= 64) ||
    (code >= 91 && code <= 96) ||
    (code >= 123 && code <= 126)
  ) return 'symbol';
  if (code > 126) return 'extended';
  return 'other';
}

export function detectCharsetSize(pw) {
  const seen = new Set();
  for (const ch of pw) seen.add(classifyChar(ch));
  let size = 0;
  for (const cls of seen) size += CLASS_SIZE[cls];
  return size || 1;
}

export function shannonBits(pw) {
  if (pw.length === 0) return 0;
  return pw.length * Math.log2(detectCharsetSize(pw));
}

// --- Repeats: "aaaa", "ababab" handled via simple run-length ---
// Every exported detector below starts by splitting the string with
// `[...pw]` rather than indexing it directly. Plain `pw[i]`/`pw.length`
// count UTF-16 code units, not characters — a password containing a
// surrogate-pair character (any emoji, most non-BMP symbols) would get
// sliced mid-character, inflate its own length count, and throw off
// every start/end index reported to the UI. Bug found and fixed via
// `correct🔒horse🐴battery` scoring 2 characters "longer" than it is;
// see the regression test in strength-engine.test.mjs.
export function findRepeats(pw) {
  const chars = [...pw];
  const matches = [];
  let i = 0;
  while (i < chars.length) {
    let j = i + 1;
    while (j < chars.length && chars[j] === chars[i]) j++;
    const runLength = j - i;
    if (runLength >= 3) {
      matches.push({ type: 'repeat', start: i, end: j, bits: Math.log2(Math.max(runLength, 2)) + 4 });
    }
    i = j;
  }
  return matches;
}

// --- Ascending/descending sequences by code point: "abcd", "4321" ---
function stepDirection(a, b) {
  const d = b.codePointAt(0) - a.codePointAt(0);
  return d === 1 ? 1 : d === -1 ? -1 : 0;
}

export function findSequences(pw) {
  const chars = [...pw];
  const matches = [];
  let i = 0;
  while (i < chars.length - 1) {
    const dir = stepDirection(chars[i], chars[i + 1]);
    if (dir === 0) { i++; continue; }
    let j = i + 1;
    while (j < chars.length - 1 && stepDirection(chars[j], chars[j + 1]) === dir) j++;
    const runLength = j - i + 1;
    if (runLength >= 3) {
      matches.push({ type: 'sequence', start: i, end: j + 1, bits: Math.log2(Math.max(runLength, 2)) + 2 });
    }
    i = j + 1;
  }
  return matches;
}

// --- Keyboard adjacency (QWERTY rows), both directions ---
const KEYBOARD_ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const KB_NEIGHBOR = new Map();
for (const row of KEYBOARD_ROWS) {
  for (let i = 0; i < row.length; i++) {
    KB_NEIGHBOR.set(row[i], { next: row[i + 1] || null, prev: row[i - 1] || null });
  }
}

export function findKeyboardRuns(pw) {
  const lower = [...pw].map((c) => c.toLowerCase());
  const matches = [];
  let i = 0;
  while (i < lower.length - 1) {
    const nb = KB_NEIGHBOR.get(lower[i]);
    const b = lower[i + 1];
    if (!nb || (nb.next !== b && nb.prev !== b)) { i++; continue; }
    const dir = nb.next === b ? 'next' : 'prev';
    let j = i + 1;
    while (j < lower.length - 1) {
      const cur = KB_NEIGHBOR.get(lower[j]);
      const expected = cur && (dir === 'next' ? cur.next : cur.prev);
      if (expected !== lower[j + 1]) break;
      j++;
    }
    const runLength = j - i + 1;
    if (runLength >= 3) {
      matches.push({ type: 'keyboard', start: i, end: j + 1, bits: Math.log2(Math.max(runLength, 2)) + 3 });
    }
    i = j + 1;
  }
  return matches;
}

// --- l33t normalisation for the dictionary check ---
const LEET_MAP = { '@': 'a', '4': 'a', '0': 'o', '1': 'l', '!': 'i', '3': 'e', '$': 's', '5': 's', '7': 't', '+': 't' };

export function normalizeL33t(pw) {
  let out = '';
  let substitutions = 0;
  for (const ch of pw.toLowerCase()) {
    if (LEET_MAP[ch]) { out += LEET_MAP[ch]; substitutions++; }
    else out += ch;
  }
  return { normalized: out, substitutions };
}

/**
 * Same substitution table as normalizeL33t(), but returns one array
 * entry per input CODE POINT instead of a joined string. normalizeL33t()
 * itself stays string-in/string-out for its existing callers
 * (build-dictionary.mjs, tests) — dictionary entries are plain ASCII, so
 * that path was never affected by the bug this exists to avoid. This
 * version exists for findDictionaryHits/findPersonalInfoHits, where the
 * INPUT is the user's password and needs to stay index-aligned with
 * `chars` (and therefore with every other detector's start/end indices)
 * even when it contains a surrogate-pair character.
 */
function normalizeCharsL33t(chars) {
  let substitutions = 0;
  const normalizedChars = chars.map((ch) => {
    const lower = ch.toLowerCase();
    const mapped = LEET_MAP[lower];
    if (mapped) { substitutions++; return mapped; }
    return lower;
  });
  return { normalizedChars, substitutions };
}

/** Array-based substring search — keeps indices in code-point space. */
function indexOfCharsSlice(haystack, needle, fromIndex = 0) {
  const limit = haystack.length - needle.length;
  outer: for (let i = fromIndex; i <= limit; i++) {
    for (let k = 0; k < needle.length; k++) {
      if (haystack[i + k] !== needle[k]) continue outer;
    }
    return i;
  }
  return -1;
}

// --- Dictionary hits via Bloom filter, bounded window (4..20 chars) ---
// 16, not an arbitrary round number: the real corpus (seclists_top1000_unique.txt)
// tops out at 12 characters (p99 is 11) — see docs/DATA-SOURCES.md. 16 gives
// headroom above every entry actually in use. Measured impact of this specific
// change on the worst case (a 128-char password with no dictionary hits, so
// every window gets checked): ~30% faster (689µs -> 484µs per composeScore()
// call) — this loop dominates composeScore's cost by two orders of magnitude
// over every other detector combined, so it's the only one worth tuning.
const MAX_DICTIONARY_WORD_LEN = 16;
const MIN_DICTIONARY_WORD_LEN = 4;

export function findDictionaryHits(pw, bloom) {
  const chars = [...pw];
  const { normalizedChars, substitutions } = normalizeCharsL33t(chars);
  const n = normalizedChars.length;
  const covered = new Uint8Array(n);
  const matches = [];
  for (let len = Math.min(MAX_DICTIONARY_WORD_LEN, n); len >= MIN_DICTIONARY_WORD_LEN; len--) {
    for (let start = 0; start + len <= n; start++) {
      if (covered[start]) continue;
      const slice = normalizedChars.slice(start, start + len).join('');
      if (bloom.has(slice)) {
        matches.push({ type: 'dictionary', start, end: start + len, bits: 17 + Math.min(substitutions, 4) });
        for (let k = start; k < start + len; k++) covered[k] = 1;
      }
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

// --- User personal details (first name, surname, email, company) ---
// A short-lived, tiny list (a handful of terms) — doesn't warrant a
// Bloom filter; a direct substring search is enough and avoids the cost
// of probabilistic false positives on data we already know for certain.
// Each input is tokenised BEFORE l33t-normalising (not after): the l33t
// map turns '@' into 'a', so tokenising an email after that conversion
// would merge "john" and "acmecorp" into a single token.
function tokenizeRaw(s) {
  const tokens = [];
  let cur = '';
  for (const ch of String(s).toLowerCase()) {
    const isAlnum = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (isAlnum) cur += ch;
    else { if (cur) tokens.push(cur); cur = ''; }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

export function findPersonalInfoHits(pw, personalInputs) {
  if (!personalInputs || personalInputs.length === 0) return [];
  const chars = [...pw];
  const { normalizedChars } = normalizeCharsL33t(chars);
  const n = normalizedChars.length;
  const covered = new Uint8Array(n);
  const matches = [];

  const rawTerms = new Set();
  for (const input of personalInputs) {
    for (const token of tokenizeRaw(input)) rawTerms.add(token);
  }
  // Longer terms first, so a full match (e.g. a whole surname) wins
  // over a short substring of it.
  const termCharsList = [...rawTerms]
    .map((t) => [...normalizeL33t(t).normalized])
    .filter((t) => t.length >= 3)
    .sort((a, b) => b.length - a.length);

  for (const termChars of termCharsList) {
    let idx = indexOfCharsSlice(normalizedChars, termChars);
    while (idx !== -1) {
      let alreadyCovered = false;
      for (let k = idx; k < idx + termChars.length; k++) {
        if (covered[k]) { alreadyCovered = true; break; }
      }
      if (!alreadyCovered) {
        // bits=12: more predictable than a generic dictionary hit — in
        // a targeted attack, personal details are the first guess.
        matches.push({ type: 'personal', start: idx, end: idx + termChars.length, bits: 12 });
        for (let k = idx; k < idx + termChars.length; k++) covered[k] = 1;
      }
      idx = indexOfCharsSlice(normalizedChars, termChars, idx + 1);
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

// --- Date-like patterns: runs of 6 or 8 digits ---
export function findDateLike(pw) {
  const chars = [...pw];
  const matches = [];
  let i = 0;
  while (i < chars.length) {
    if (chars[i] < '0' || chars[i] > '9') { i++; continue; }
    let j = i;
    while (j < chars.length && chars[j] >= '0' && chars[j] <= '9') j++;
    const runLength = j - i;
    if (runLength === 6 || runLength === 8) {
      matches.push({ type: 'date', start: i, end: j, bits: 15 });
    }
    i = j;
  }
  return matches;
}

// --- Greedy selection of non-overlapping matches (longest first) ---
function selectNonOverlapping(allMatches) {
  const sorted = [...allMatches].sort((a, b) => (b.end - b.start) - (a.end - a.start));
  const selected = [];
  const taken = [];
  for (const m of sorted) {
    const overlaps = taken.some((r) => m.start < r.end && r.start < m.end);
    if (!overlaps) { selected.push(m); taken.push({ start: m.start, end: m.end }); }
  }
  return selected.sort((a, b) => a.start - b.start);
}

export function bitsToScore(bits) {
  // Non-linear mapping calibrated against standard guidance: <28 bits is
  // trivially crackable offline, ~60 bits is reasonable against
  // throttled online attacks, ~80+ resists sustained offline GPU
  // cracking, 100+ gives headroom against future hardware. A UX
  // approximation, not a real crack-time estimate.
  const clamped = Math.max(0, bits);
  return Math.round(Math.min(100, 100 * (1 - Math.exp(-clamped / 45))));
}

export function scoreBand(score) {
  if (score < 20) return 'very weak';
  if (score < 40) return 'weak';
  if (score < 60) return 'fair';
  if (score < 80) return 'strong';
  return 'very strong';
}

/**
 * Main entry point. `bloom` is optional (without it, the dictionary
 * check is skipped — see dictionaryReady in the result). `personalInputs`
 * is optional: first name/surname/email/company the user entered in
 * separate fields, never derived from the password itself. `breached`
 * comes from the k-anonymity HIBP check, computed separately and
 * explicitly — see strength-client.js.
 */
export function composeScore(rawPassword, { bloom = null, breached = false, personalInputs = null } = {}) {
  if (typeof rawPassword !== 'string') throw new TypeError('password must be a string');
  // Truncate on the CODE-POINT array, not the raw string. `rawPassword
  // .slice(0, MAX_PASSWORD_LENGTH)` operates on UTF-16 code units and
  // can cut a surrogate-pair character in half right at the boundary,
  // leaving a lone surrogate in `pw` — this avoids that, and every
  // length/index below is now counted in characters, not code units.
  const allChars = [...rawPassword];
  const chars = allChars.slice(0, MAX_PASSWORD_LENGTH);
  const truncated = allChars.length > MAX_PASSWORD_LENGTH;
  const pw = chars.join('');

  if (chars.length === 0) {
    return {
      score: 0, bits: 0, baselineBits: 0, length: 0, truncated, charsetSize: 0,
      patterns: [], breached: false, band: 'empty', dictionaryReady: bloom !== null,
    };
  }

  const charsetSize = detectCharsetSize(pw);
  const baselineBits = chars.length * Math.log2(charsetSize);

  const allMatches = [
    ...findRepeats(pw),
    ...findSequences(pw),
    ...findKeyboardRuns(pw),
    ...findDateLike(pw),
    ...(bloom ? findDictionaryHits(pw, bloom) : []),
    ...findPersonalInfoHits(pw, personalInputs),
  ];
  const patterns = selectNonOverlapping(allMatches);

  let effectiveBits = 0;
  let cursor = 0;
  for (const m of patterns) {
    if (m.start > cursor) effectiveBits += (m.start - cursor) * Math.log2(charsetSize);
    effectiveBits += m.bits;
    cursor = m.end;
  }
  if (cursor < chars.length) effectiveBits += (chars.length - cursor) * Math.log2(charsetSize);

  // A breach hit collapses the effective strength regardless of the
  // computed entropy — a leaked password is a known guess.
  if (breached) effectiveBits = Math.min(effectiveBits, 10);

  const score = bitsToScore(effectiveBits);

  return {
    score,
    bits: Math.round(effectiveBits * 10) / 10,
    baselineBits: Math.round(baselineBits * 10) / 10,
    length: chars.length,
    truncated,
    charsetSize,
    patterns: patterns.map(({ type, start, end }) => ({ type, start, end })),
    breached,
    band: scoreBand(score),
    dictionaryReady: bloom !== null,
  };
}
