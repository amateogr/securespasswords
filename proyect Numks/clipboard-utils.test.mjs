import assert from 'node:assert/strict';

function mockNavigator({ permissionState = null, permissionThrows = false, readTextThrows = false } = {}) {
  let store = '';
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      clipboard: {
        async writeText(t) { store = t; },
        async readText() {
          if (readTextThrows) throw new Error('permission denied');
          return store;
        },
      },
      permissions: {
        async query() {
          if (permissionThrows) throw new Error('unsupported permission name');
          return { state: permissionState };
        },
      },
    },
    configurable: true,
  });
  return { get store() { return store; }, set store(v) { store = v; } };
}

async function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

const { copyToClipboardWithExpiry } = await import('./clipboard-utils.js');

// --- 1: permission API unsupported -> 'blind' mode, clears anyway ---
{
  const state = mockNavigator({ permissionThrows: true });
  const h = await copyToClipboardWithExpiry('secretA', { ttlMs: 30 });
  assert.equal(h.mode, 'blind');
  await wait(80);
  assert.equal(state.store, '', 'blind mode should clear unconditionally after ttl');
  assert.equal(h.wasCleared(), true);
}

// --- 2: permission already granted -> 'verified' mode, clears if it still matches ---
{
  const state = mockNavigator({ permissionState: 'granted' });
  const h = await copyToClipboardWithExpiry('secretB', { ttlMs: 30 });
  assert.equal(h.mode, 'verified');
  await wait(80);
  assert.equal(state.store, '', 'verified mode should clear when content still matches');
  assert.equal(h.wasCleared(), true);
}

// --- 3: 'verified' mode but the user copied something else -> does NOT clear ---
{
  const state = mockNavigator({ permissionState: 'granted' });
  const h = await copyToClipboardWithExpiry('secretC', { ttlMs: 30 });
  state.store = 'something-different-the-user-copied';
  await wait(80);
  assert.equal(state.store, 'something-different-the-user-copied', 'verified mode must not clobber unrelated content');
  assert.equal(h.wasCleared(), false);
}

// --- 4: 'blind' mode CAN overwrite unrelated content (accepted, documented trade-off) ---
{
  const state = mockNavigator({ permissionState: 'prompt' }); // neither granted nor denied -> blind
  const h = await copyToClipboardWithExpiry('secretD', { ttlMs: 30 });
  assert.equal(h.mode, 'blind');
  state.store = 'something-different-copied-in-between';
  await wait(80);
  assert.equal(state.store, '', 'blind mode clears unconditionally, even over unrelated content — known tradeoff');
}

// --- 5: cancel() stops the timer ---
{
  const state = mockNavigator({ permissionThrows: true });
  const h = await copyToClipboardWithExpiry('secretE', { ttlMs: 30 });
  h.cancel();
  await wait(80);
  assert.equal(state.store, 'secretE', 'cancel() must prevent the scheduled clear');
}

// --- 6: custom clearedPlaceholder ---
{
  const state = mockNavigator({ permissionThrows: true });
  await copyToClipboardWithExpiry('secretF', { ttlMs: 30, clearedPlaceholder: 'cleared for security' });
  await wait(80);
  assert.equal(state.store, 'cleared for security');
}

console.log('OK — clipboard-utils: all assertions passed (6 scenarios)');
