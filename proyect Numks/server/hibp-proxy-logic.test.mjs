import assert from 'node:assert/strict';
import { isValidPrefix, checkRateLimit } from './hibp-proxy-logic.js';

// --- isValidPrefix ---
assert.equal(isValidPrefix('ABCDE'), true);
assert.equal(isValidPrefix('abcde'), true);
assert.equal(isValidPrefix('0123f'), true);
assert.equal(isValidPrefix('ABCD'), false); // 4 chars
assert.equal(isValidPrefix('ABCDEF'), false); // 6 chars
assert.equal(isValidPrefix('ZZZZZ'), false); // not hex
assert.equal(isValidPrefix(''), false);
assert.equal(isValidPrefix(null), false);
assert.equal(isValidPrefix(undefined), false);
assert.equal(isValidPrefix('ABCDE; DROP TABLE x'), false); // no injection attempt passes the regex

// --- checkRateLimit with an in-memory store ---
function makeFakeStore() {
  const map = new Map();
  return {
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, value); },
  };
}

{
  const store = makeFakeStore();
  let allowedCount = 0;
  for (let i = 0; i < 35; i++) {
    const allowed = await checkRateLimit(store, '1.2.3.4', { maxRequests: 30, windowSeconds: 60 });
    if (allowed) allowedCount++;
  }
  assert.equal(allowedCount, 30, `expected exactly 30 allowed, got ${allowedCount}`);
}

{
  // Different IPs don't share a quota.
  const store = makeFakeStore();
  for (let i = 0; i < 30; i++) await checkRateLimit(store, '1.1.1.1', { maxRequests: 30 });
  const otherIp = await checkRateLimit(store, '2.2.2.2', { maxRequests: 30 });
  assert.equal(otherIp, true, 'a different IP must have its own quota');
  const sameIpAgain = await checkRateLimit(store, '1.1.1.1', { maxRequests: 30 });
  assert.equal(sameIpAgain, false, 'the exhausted IP must stay blocked');
}

console.log('OK — hibp-proxy-logic: all assertions passed');
