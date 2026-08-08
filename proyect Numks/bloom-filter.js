/**
 * Compact Bloom filter for approximate membership checks against a
 * common-password / common-word dictionary.
 *
 * False positives are acceptable here (worst case: a safe password gets
 * an extra "possibly common" penalty it didn't need). False negatives
 * are NOT acceptable (silently letting a genuinely common password
 * through) — with (m, k) sized via optimalParams(), the false-negative
 * rate is 0 by construction.
 *
 * Double hashing (Kirsch–Mitzenmacher): k indices are derived from just
 * 2 independent hashes instead of k full hash passes.
 */

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a 32-bit — fast and well-distributed for short ASCII strings. */
function fnv1a(str) {
  let h = FNV_OFFSET;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

/** djb2 32-bit — independent enough from FNV for double hashing. */
function djb2(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h, 33) ^ str.charCodeAt(i)) >>> 0;
  }
  return h >>> 0;
}

export class BloomFilter {
  /**
   * @param {number} sizeBits  Size of the bit array.
   * @param {number} hashCount Number of derived hash functions (k).
   */
  constructor(sizeBits, hashCount) {
    this.sizeBits = sizeBits;
    this.hashCount = hashCount;
    this.bits = new Uint8Array(Math.ceil(sizeBits / 8));
  }

  /** Optimal (m, k) for n items at false-positive rate p. */
  static optimalParams(n, p = 0.01) {
    const m = Math.ceil(-(n * Math.log(p)) / (Math.LN2 * Math.LN2));
    const k = Math.max(1, Math.round((m / n) * Math.LN2));
    return { sizeBits: m, hashCount: k };
  }

  _indices(str) {
    const h1 = fnv1a(str);
    // `| 1` operates as a signed Int32 — if djb2() returns a value with
    // bit 31 set, the OR result is negative and corrupts the index
    // downstream. The extra `>>> 0` reinterprets it as Uint32.
    const h2 = (djb2(str) | 1) >>> 0;
    const out = new Array(this.hashCount);
    for (let i = 0; i < this.hashCount; i++) {
      out[i] = ((h1 + i * h2) % this.sizeBits) >>> 0;
    }
    return out;
  }

  add(str) {
    for (const idx of this._indices(str)) {
      this.bits[idx >> 3] |= 1 << (idx & 7);
    }
  }

  has(str) {
    for (const idx of this._indices(str)) {
      if ((this.bits[idx >> 3] & (1 << (idx & 7))) === 0) return false;
    }
    return true;
  }

  /** Serialise to base64 for distribution as a static asset. */
  toBase64() {
    let bin = '';
    for (const byte of this.bits) bin += String.fromCharCode(byte);
    return btoa(bin);
  }

  static fromBase64(b64, sizeBits, hashCount) {
    const bin = atob(b64);
    const filter = new BloomFilter(sizeBits, hashCount);
    for (let i = 0; i < bin.length; i++) filter.bits[i] = bin.charCodeAt(i);
    return filter;
  }
}
