#!/usr/bin/env node
/**
 * Minimal static server for local development, no third-party
 * dependencies. Reproduces the real production CDN cache contract for
 * ANY versioned asset served under a prefix declared in ASSET_ROOTS:
 *   - <prefix>/manifest.json          -> Cache-Control: no-cache
 *   - <prefix>/<name>.<hash8>.<ext>   -> Cache-Control: immutable, 1y
 *
 * Usage:
 *   node scripts/dev-server.mjs [--port=8080] [--root=.] \
 *     [--dict=./dictionary-dist] [--wordlist=./wordlist-dist]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve as resolvePath, sep } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const port = Number(args.port) || 8080;
const root = stripTrailingSlash(args.root || '.');

const ASSET_ROOTS = {
  '/dictionary/': stripTrailingSlash(args.dict || './dictionary-dist'),
  '/wordlist/': stripTrailingSlash(args.wordlist || './wordlist-dist'),
};

function stripTrailingSlash(p) {
  return p.endsWith('/') ? p.slice(0, -1) : p;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

// name.<hash8>.ext(.ext2) — the pattern emitted by build-dictionary.mjs
// (double extension: dictionary.<hash8>.bf.json) and build-wordlist.mjs
// (single extension: wordlist.<hash8>.json). Don't anchor to \w+$ at the
// end: that requires no further dots after the hash and broke on .bf.json.
const HASHED_FILENAME = /\.[0-9a-f]{8}\./;

function cacheHeaderFor(basename) {
  if (basename === 'manifest.json') return 'no-cache';
  if (HASHED_FILENAME.test(basename)) return 'public, max-age=31536000, immutable';
  return 'no-cache';
}

function resolveAssetRoot(pathname) {
  for (const [prefix, dir] of Object.entries(ASSET_ROOTS)) {
    if (pathname.startsWith(prefix)) return { base: dir, relPath: `/${pathname.slice(prefix.length)}` };
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);
    const pathname = decodeURIComponent(url.pathname);

    const asset = resolveAssetRoot(pathname);
    const base = asset ? asset.base : root;
    const relPath = asset ? asset.relPath : pathname === '/' ? '/index.html' : pathname;
    const baseAbs = resolvePath(base);
    const filePath = resolvePath(baseAbs, `.${relPath}`);

    // Path-traversal guard: compare ABSOLUTE paths. Comparing normalised
    // relative strings (e.g. '.' vs 'demo.html') is exactly the kind of
    // inconsistency that produces false positives OR false negatives
    // depending on how the string ended up formatted.
    if (filePath !== baseAbs && !filePath.startsWith(baseAbs + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }

    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');

    const body = await readFile(filePath);
    const basename = filePath.split('/').pop();
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': asset ? cacheHeaderFor(basename) : 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(port, () => {
  console.log(`dev server -> http://localhost:${port}`);
  for (const [prefix, dir] of Object.entries(ASSET_ROOTS)) console.log(`  ${prefix} -> ${dir}`);
});
