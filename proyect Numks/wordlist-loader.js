/**
 * Lazy loading of the full wordlist for passphrase mode. Unlike Module
 * 1's dictionary (membership check → a Bloom filter is enough), this
 * needs indexed access by random number (wordlist[i]), so it's shipped
 * as a plain array — same cache contract (short manifest + immutable
 * hashed file) as dictionary-loader.js, see scripts/build-wordlist.mjs.
 */
import { fetchJsonWithTimeout } from './fetch-timeout.js';

const DEFAULT_TIMEOUT_MS = 5000;

export async function loadWordlist({
  manifestUrl = '/wordlist/manifest.json',
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const manifest = await fetchJsonWithTimeout(manifestUrl, fetchImpl, timeoutMs);
  const dataUrl = new URL(manifest.file, manifestUrl).toString();
  const payload = await fetchJsonWithTimeout(dataUrl, fetchImpl, timeoutMs);
  if (!Array.isArray(payload.words) || payload.words.length < 2) {
    throw new Error('wordlist payload malformed');
  }
  return { words: payload.words, version: manifest.version ?? null, wordCount: payload.words.length };
}
