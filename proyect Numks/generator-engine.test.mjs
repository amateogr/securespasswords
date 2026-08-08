import assert from 'node:assert/strict';
import {
  randomInt,
  generateCharacterPassword,
  generatePassphrase,
} from './generator-engine.js';
import { DEMO_WORDLIST } from './wordlist-demo.js';
import { bitsToScore } from './strength-engine.js';

// --- randomInt: bounds and approximately uniform distribution ---
for (let i = 0; i < 5000; i++) {
  const x = randomInt(7);
  assert.ok(x >= 0 && x < 7, `out of range: ${x}`);
}
assert.throws(() => randomInt(0), RangeError);
assert.throws(() => randomInt(-1), RangeError);
assert.throws(() => randomInt(1.5), RangeError);

// The random-value pool refills every 256 draws (RANDOM_BUFFER_SIZE in
// generator-engine.js) — spanning several refills must not skip, repeat,
// or bias values at the boundary.
{
  const buckets = new Array(10).fill(0);
  const N = 2500; // crosses ~10 refills at the current buffer size
  for (let i = 0; i < N; i++) buckets[randomInt(10)]++;
  const expected = N / 10;
  for (const count of buckets) {
    assert.ok(Math.abs(count - expected) / expected < 0.25, `refill-boundary bucket skew: ${count} vs ${expected}`);
  }
}

{
  const buckets = new Array(6).fill(0);
  const N = 60000;
  for (let i = 0; i < N; i++) buckets[randomInt(6)]++;
  const expected = N / 6;
  for (const count of buckets) {
    const deviation = Math.abs(count - expected) / expected;
    assert.ok(deviation < 0.1, `bucket deviation too high: ${count} vs expected ${expected} (${(deviation * 100).toFixed(1)}%)`);
  }
}

// --- generateCharacterPassword ---
{
  const r = generateCharacterPassword({ length: 20, lower: true, upper: true, digits: true, symbols: true });
  assert.equal(r.password.length, 20);
  assert.equal(r.length, 20);
  assert.ok(r.bits > 100, `expected high entropy for 20 mixed chars, got ${r.bits}`);
}

{
  // No fixed length: it's derived from minEntropyBits.
  const r = generateCharacterPassword({ minEntropyBits: 60, symbols: false });
  assert.ok(r.bits >= 60, `derived length should meet the entropy target: ${r.bits} bits`);
}

{
  // excludeAmbiguous: no ambiguous character should ever appear.
  const AMBIGUOUS = new Set(['0', 'O', '1', 'l', 'I']);
  for (let i = 0; i < 200; i++) {
    const r = generateCharacterPassword({ length: 24, excludeAmbiguous: true });
    for (const ch of r.password) {
      assert.ok(!AMBIGUOUS.has(ch), `ambiguous char "${ch}" leaked despite excludeAmbiguous`);
    }
  }
}

{
  // guaranteeAllClasses: every enabled class must appear at least once.
  for (let i = 0; i < 100; i++) {
    const r = generateCharacterPassword({ length: 16, guaranteeAllClasses: true });
    assert.ok(/[a-z]/.test(r.password), 'missing lower');
    assert.ok(/[A-Z]/.test(r.password), 'missing upper');
    assert.ok(/[0-9]/.test(r.password), 'missing digit');
    assert.ok(/[^a-zA-Z0-9]/.test(r.password), 'missing symbol');
  }
}

assert.throws(
  () => generateCharacterPassword({ lower: false, upper: false, digits: false, symbols: false }),
  /at least one character class/,
);
assert.throws(
  () => generateCharacterPassword({ length: 2, guaranteeAllClasses: true }),
  /too short/,
);

// --- generatePassphrase ---
{
  const r = generatePassphrase({ wordCount: 6, wordlist: DEMO_WORDLIST, separator: '-' });
  const parts = r.passphrase.split('-');
  assert.equal(parts.length, 6);
  for (const w of parts) assert.ok(DEMO_WORDLIST.includes(w.toLowerCase()));
  const expectedBits = 6 * Math.log2(DEMO_WORDLIST.length);
  assert.ok(Math.abs(r.bits - expectedBits) < 0.2, `bits mismatch: ${r.bits} vs ${expectedBits}`);
  assert.equal(r.score, bitsToScore(expectedBits));
}

{
  const r = generatePassphrase({ wordCount: 4, wordlist: DEMO_WORDLIST, appendNumber: true, separator: '.' });
  const parts = r.passphrase.split('.');
  assert.equal(parts.length, 5); // 4 words + 1 digit
  assert.ok(/^\d$/.test(parts[4]));
}

{
  const r = generatePassphrase({ wordCount: 3, wordlist: DEMO_WORDLIST, capitalizeWords: true });
  for (const w of r.passphrase.split('-')) {
    assert.equal(w[0], w[0].toUpperCase());
  }
}

assert.throws(() => generatePassphrase({ wordCount: 3, wordlist: ['only-one'] }), /at least 2 entries/);
assert.throws(() => generatePassphrase({ wordCount: 0, wordlist: DEMO_WORDLIST }), /positive integer/);

console.log('OK — generator-engine: all assertions passed');
