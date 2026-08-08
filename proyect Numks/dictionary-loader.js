/**
 * Lazy loading of the dictionary Bloom filter from a versioned static
 * asset. Never blocks worker start-up if it fails — the engine keeps
 * working without the dictionary check until (or unless) it loads.
 *
 * Cache contract (see scripts/build-dictionary.mjs and scripts/dev-server.mjs):
 *  - manifest.json: short/no-cache Cache-Control — always points at the
 *    current data file.
 *  - dictionary.<hash8>.bf.json: content-hashed filename,
 *    long-lived immutable Cache-Control. Updating the corpus means
 *    publishing a new file plus a new manifest.json; an existing hashed
 *    file is never rewritten, so there's no way to break the cache of a
 *    client that already has it.
 */
import { BloomFilter } from './bloom-filter.js';
import { fetchJsonWithTimeout } from './fetch-timeout.js';

const DEFAULT_TIMEOUT_MS = 5000;

export async function loadDictionaryBloom({
  manifestUrl = '/dictionary/manifest.json',
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const manifest = await fetchJsonWithTimeout(manifestUrl, fetchImpl, timeoutMs);
  const dataUrl = new URL(manifest.file, manifestUrl).toString();
  const payload = await fetchJsonWithTimeout(dataUrl, fetchImpl, timeoutMs);
  const bloom = BloomFilter.fromBase64(payload.data, manifest.sizeBits, manifest.hashCount);
  return { bloom, version: manifest.version ?? null, sourceCount: manifest.sourceCount ?? null };
}
