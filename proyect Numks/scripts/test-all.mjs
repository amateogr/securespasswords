#!/usr/bin/env node
/**
 * Discovers and runs every *.test.mjs in the project. No test-framework
 * dependency — the suites are already plain-`assert` scripts that exit
 * with a non-zero code on failure; this just aggregates them into a
 * single exit code CI can use as a gate.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();

function findTestFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...findTestFiles(full));
    else if (entry.endsWith('.test.mjs')) out.push(full);
  }
  return out;
}

const files = findTestFiles(ROOT).sort();
if (files.length === 0) {
  console.error('no *.test.mjs files found');
  process.exit(1);
}

let failures = 0;
for (const file of files) {
  const label = relative(ROOT, file);
  const result = spawnSync(process.execPath, [file], { encoding: 'utf8' });
  const ok = result.status === 0;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) {
    if (result.stdout) console.log(result.stdout);
    if (result.stderr) console.error(result.stderr);
  }
}

console.log(`\n${files.length - failures}/${files.length} suites passing`);
if (failures > 0) process.exit(1);
