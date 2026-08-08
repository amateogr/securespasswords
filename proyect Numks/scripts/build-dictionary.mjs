#!/usr/bin/env node
/**
 * Offline build of a Bloom filter of common passwords/words from a
 * plain-text wordlist (one entry per line).
 *
 * Usage:
 *   node scripts/build-dictionary.mjs <wordlist.txt> <outDir> [--fp=0.01]
 *
 * Emits two files in outDir:
 *   - dictionary.<hash8>.bf.json   (data; content-hashed filename)
 *   - manifest.json                (versioned pointer + metadata)
 *
 * Cache contract: the hashed file is served with long-lived immutable
 * Cache-Control (its content never changes under that name). manifest.json
 * is served with short/no-cache Cache-Control. Updating the corpus means
 * generating a new hashed file + publishing a new manifest.json — an
 * existing file is never rewritten, so there's no way to break the cache
 * of a client mid-update.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { BloomFilter } from '../bloom-filter.js';
import { normalizeL33t } from '../strength-engine.js';

const [, , wordlistPath, outDirArg, ...rest] = process.argv;
if (!wordlistPath || !outDirArg) {
  console.error('usage: node build-dictionary.mjs <wordlist.txt> <outDir> [--fp=0.01]');
  process.exit(1);
}
const fpFlag = rest.find((a) => a.startsWith('--fp='));
const falsePositiveRate = fpFlag ? Number(fpFlag.split('=')[1]) : 0.01;

const outDir = resolve(outDirArg);
mkdirSync(outDir, { recursive: true });

const words = readFileSync(wordlistPath, 'utf8')
  .split('\n')
  .map((w) => w.trim().toLowerCase())
  .filter(Boolean);

if (words.length === 0) {
  console.error('empty wordlist');
  process.exit(1);
}

const { sizeBits, hashCount } = BloomFilter.optimalParams(words.length, falsePositiveRate);
const bloom = new BloomFilter(sizeBits, hashCount);
// We normalise each entry with the SAME l33t function the runtime lookup
// uses (findDictionaryHits in strength-engine.js). Otherwise the two
// sides live in different spaces: a raw entry like "zaq12wsx" never
// matches itself, because the input IS normalised on lookup (1→l) but
// the stored entry isn't — a real, digit-bearing password would pass
// the dictionary check undetected.
for (const w of words) bloom.add(normalizeL33t(w).normalized);

const data = bloom.toBase64();
const contentHash = createHash('sha256').update(data).digest('hex').slice(0, 8);
const fileName = `dictionary.${contentHash}.bf.json`;

writeFileSync(resolve(outDir, fileName), JSON.stringify({ data }));
writeFileSync(
  resolve(outDir, 'manifest.json'),
  JSON.stringify(
    {
      file: fileName,
      sizeBits,
      hashCount,
      sourceCount: words.length,
      falsePositiveRate,
      version: contentHash,
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);

console.log(`OK — ${words.length} entries, m=${sizeBits} bits, k=${hashCount}`);
console.log(`  ${resolve(outDir, fileName)}`);
console.log(`  ${resolve(outDir, 'manifest.json')}`);
