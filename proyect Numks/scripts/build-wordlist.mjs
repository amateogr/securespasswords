#!/usr/bin/env node
/**
 * Offline build of the wordlist for passphrase mode, same cache contract
 * as scripts/build-dictionary.mjs (short manifest + content-hashed,
 * immutable file). Unlike the dictionary, this does NOT use a Bloom
 * filter — it needs indexing by random position, so the payload is the
 * full array.
 *
 * Usage: node scripts/build-wordlist.mjs <wordlist.txt> <outDir>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const [, , wordlistPath, outDirArg] = process.argv;
if (!wordlistPath || !outDirArg) {
  console.error('usage: node build-wordlist.mjs <wordlist.txt> <outDir>');
  process.exit(1);
}

const outDir = resolve(outDirArg);
mkdirSync(outDir, { recursive: true });

const words = readFileSync(wordlistPath, 'utf8')
  .split('\n')
  .map((w) => w.trim().toLowerCase())
  .filter(Boolean);

if (words.length < 2) {
  console.error('wordlist needs at least 2 entries');
  process.exit(1);
}

const payload = JSON.stringify({ words });
const contentHash = createHash('sha256').update(payload).digest('hex').slice(0, 8);
const fileName = `wordlist.${contentHash}.json`;

writeFileSync(resolve(outDir, fileName), payload);
writeFileSync(
  resolve(outDir, 'manifest.json'),
  JSON.stringify(
    { file: fileName, wordCount: words.length, version: contentHash, builtAt: new Date().toISOString() },
    null,
    2,
  ),
);

console.log(`OK — ${words.length} words`);
console.log(`  ${resolve(outDir, fileName)}`);
console.log(`  ${resolve(outDir, 'manifest.json')}`);
