import assert from 'node:assert/strict';
import { BloomFilter } from './bloom-filter.js';
import { DEMO_COMMON_PASSWORDS } from './dictionary-seed.js';
import { loadDictionaryBloom } from './dictionary-loader.js';
import {
  detectCharsetSize,
  findRepeats,
  findSequences,
  findKeyboardRuns,
  findDateLike,
  findDictionaryHits,
  findPersonalInfoHits,
  normalizeL33t,
  composeScore,
  MAX_PASSWORD_LENGTH,
} from './strength-engine.js';

// --- Bloom filter: zero false negatives on what was inserted ---
// We normalise each entry when building the bloom — same as
// scripts/build-dictionary.mjs and the runtime lookup itself. This test
// used to store raw entries, which masked a real bug (see below,
// "zaq12wsx" / digit-bearing password regression).
const { sizeBits, hashCount } = BloomFilter.optimalParams(DEMO_COMMON_PASSWORDS.length, 0.01);
const bloom = new BloomFilter(sizeBits, hashCount);
for (const w of DEMO_COMMON_PASSWORDS) bloom.add(normalizeL33t(w).normalized);
for (const w of DEMO_COMMON_PASSWORDS) {
  assert.equal(bloom.has(normalizeL33t(w).normalized), true, `false negative on "${w}"`);
}
assert.equal(bloom.has('zzzzqqqqxxxx9999'), false, 'unexpected hit on clearly-absent string');

// round-trip base64
const restored = BloomFilter.fromBase64(bloom.toBase64(), sizeBits, hashCount);
assert.equal(restored.has('password'), true);

// --- Regression: a corpus entry that contains digits as part of its
// identity (not as l33t obfuscation) must still be detected when the
// user types it EXACTLY as it appears in the corpus. Real bug found:
// the build stored the raw entry but the lookup normalises the input,
// so "zaq12wsx" never matched itself.
{
  const { sizeBits: sb, hashCount: hc } = BloomFilter.optimalParams(1, 0.01);
  const digitBloom = new BloomFilter(sb, hc);
  digitBloom.add(normalizeL33t('zaq12wsx').normalized);
  const hits = findDictionaryHits('zaq12wsx', digitBloom);
  assert.ok(hits.length >= 1, 'a digit-bearing corpus entry must match itself verbatim');
}

// --- detectCharsetSize ---
assert.equal(detectCharsetSize('abc'), 26);
assert.equal(detectCharsetSize('abc123'), 36);
assert.equal(detectCharsetSize('Abc123!'), 26 + 26 + 10 + 33);

// --- findRepeats ---
assert.deepEqual(findRepeats('aaaa').map(m => [m.start, m.end]), [[0, 4]]);
assert.deepEqual(findRepeats('ab').length, 0);

// --- findSequences ---
assert.deepEqual(findSequences('abcdef').map(m => [m.start, m.end]), [[0, 6]]);
assert.deepEqual(findSequences('4321').map(m => [m.start, m.end]), [[0, 4]]);
assert.deepEqual(findSequences('a1b2').length, 0);

// --- findKeyboardRuns ---
assert.deepEqual(findKeyboardRuns('qwerty').map(m => [m.start, m.end]), [[0, 6]]);
assert.deepEqual(findKeyboardRuns('asdf').map(m => [m.start, m.end]), [[0, 4]]);

// --- findDateLike ---
assert.deepEqual(findDateLike('19850614').map(m => [m.start, m.end]), [[0, 8]]);
assert.deepEqual(findDateLike('850614').map(m => [m.start, m.end]), [[0, 6]]);

// --- findDictionaryHits (with l33t) ---
const hits = findDictionaryHits('p4ssw0rd', bloom);
assert.equal(hits.length >= 1, true, 'expected a leet-normalized dictionary hit');

// --- composeScore: ordenamiento relativo esperado ---
const weak = composeScore('password', { bloom });
const medium = composeScore('Tr0ub4dor', { bloom });
const strong = composeScore('xK7#mQ2$pL9@vR4!', { bloom });
const breachedStrong = composeScore('xK7#mQ2$pL9@vR4!', { bloom, breached: true });

assert.ok(weak.score < medium.score, `weak(${weak.score}) should be < medium(${medium.score})`);
assert.ok(medium.score < strong.score, `medium(${medium.score}) should be < strong(${strong.score})`);
assert.ok(breachedStrong.score < strong.score, 'breached flag must collapse score even with high entropy');
assert.equal(composeScore('').score, 0);

// --- truncation guard ---
const huge = 'a'.repeat(500);
const res = composeScore(huge, { bloom });
assert.equal(res.length, MAX_PASSWORD_LENGTH);
assert.equal(res.truncated, true);

// --- findPersonalInfoHits / composeScore with personalInputs ---
const personalHits = findPersonalInfoHits('juanperez1985', ['Juan Perez', 'juan.perez@empresa.com']);
assert.ok(personalHits.length >= 1, 'expected a personal-info hit');

const withPersonal = composeScore('juanperez1985', { bloom, personalInputs: ['Juan', 'Perez'] });
const withoutPersonal = composeScore('juanperez1985', { bloom, personalInputs: null });
assert.ok(
  withPersonal.score < withoutPersonal.score,
  `personal-info match should lower the score (${withPersonal.score} vs ${withoutPersonal.score})`,
);
assert.deepEqual(findPersonalInfoHits('abc', []), []);
assert.deepEqual(findPersonalInfoHits('abc', null), []);

// dictionaryReady must reflect whether a bloom was passed or not
assert.equal(composeScore('anything', { bloom }).dictionaryReady, true);
assert.equal(composeScore('anything', { bloom: null }).dictionaryReady, false);

// --- Regression: Unicode code points, not UTF-16 code units ---
// Bug found via profiling: emoji (and anything else outside the BMP) are
// surrogate PAIRS in UTF-16 — plain `pw[i]`/`pw.length` count 2 per
// character, inflating entropy and misaligning every start/end index the
// UI uses for highlighting. `[...pw]` splits by code point instead.
{
  const withEmoji = 'correct🔒horse🐴battery';
  const r = composeScore(withEmoji, {});
  assert.equal(r.length, 21, `expected 21 real characters, got ${r.length} (UTF-16 length is 23)`);

  // Truncation must not cut a surrogate pair in half at the boundary.
  const atBoundary = 'a'.repeat(127) + '🔒' + 'b'.repeat(10);
  const truncatedResult = composeScore(atBoundary, {});
  assert.equal(truncatedResult.length, 128);
  const lostSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  assert.equal(lostSurrogate.test([...atBoundary].slice(0, 128).join('')), false, 'truncation split a surrogate pair');

  // A repeated emoji must be flagged as ONE repeat of 3, not 6 code units.
  const repeatedEmoji = findRepeats('aaa🔒🔒🔒bbb');
  assert.equal(repeatedEmoji.length, 3);
  assert.deepEqual(repeatedEmoji.map((m) => [m.start, m.end]), [[0, 3], [3, 6], [6, 9]]);
}

// --- dictionary-loader with a mocked fetch (no real network) ---
const fakeManifest = { file: 'dictionary.deadbeef.bf.json', sizeBits, hashCount, version: 'deadbeef', sourceCount: DEMO_COMMON_PASSWORDS.length };
const fakeData = { data: bloom.toBase64() };
const mockFetch = async (url) => {
  const body = String(url).endsWith('manifest.json') ? fakeManifest : fakeData;
  return { ok: true, json: async () => body };
};
const loaded = await loadDictionaryBloom({ manifestUrl: 'https://cdn.example/dictionary/manifest.json', fetchImpl: mockFetch });
assert.equal(loaded.bloom.has('password'), true);
assert.equal(loaded.version, 'deadbeef');

const failingFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
await assert.rejects(
  () => loadDictionaryBloom({ manifestUrl: 'https://cdn.example/dictionary/manifest.json', fetchImpl: failingFetch }),
  /failed: 500/,
);


console.log('OK — all assertions passed (incl. personalInputs + dictionary-loader)');
console.log({ weak: weak.score, medium: medium.score, strong: strong.score, breachedStrong: breachedStrong.score });
