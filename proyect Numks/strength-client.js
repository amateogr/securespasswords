/**
 * Main-thread API for the strength worker. Keeps a single worker
 * instance and correlates concurrent requests by id — the caller never
 * touches postMessage directly.
 */
let workerInstance = null;
let requestCounter = 0;
const pending = new Map();
const dictionaryStatusListeners = new Set();

function getWorker(workerUrl) {
  if (!workerInstance) {
    workerInstance = new Worker(workerUrl, { type: 'module' });
    workerInstance.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'dictionary-status') {
        dictionaryStatusListeners.forEach((cb) => cb(data));
        return;
      }
      const { id, ok, result, error } = data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      ok ? entry.resolve(result) : entry.reject(new Error(error));
    };
    workerInstance.onerror = () => {
      // Worker-level failure (e.g. a syntax error in the module) —
      // reject everything pending instead of leaving it hanging.
      for (const [, entry] of pending) entry.reject(new Error('worker crashed'));
      pending.clear();
    };
  }
  return workerInstance;
}

/**
 * Subscribes to the real dictionary's 'loading' | 'ready' | 'unavailable'
 * events. Returns an unsubscribe function. Call this before the first
 * checkStrength() invocation so you don't miss the initial 'loading'
 * message.
 */
export function onDictionaryStatus(callback) {
  dictionaryStatusListeners.add(callback);
  return () => dictionaryStatusListeners.delete(callback);
}

export function checkStrength(
  password,
  { workerUrl = new URL('./strength.worker.js', import.meta.url), personalInputs = null } = {},
) {
  const worker = getWorker(workerUrl);
  const id = ++requestCounter;
  const promise = new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, password, personalInputs });
  });
  // Documented residual risk: JS doesn't let you zero out a string's
  // memory (strings are immutable, and the garbage collector isn't
  // deterministic). This doesn't "wipe" the password from RAM — it only
  // drops the reference this module was holding, so it's eligible for GC
  // as soon as possible instead of being retained in a long-lived
  // closure. The copy living in the DOM (input.value) is outside this
  // module's reach.
  password = null;
  return promise;
}

export function terminateStrengthWorker() {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
    pending.clear();
  }
}

/**
 * Optional, explicit breach check (never automatic on every keystroke).
 * Only the first 5 hex chars of the SHA-1 ever leave the browser; the
 * password and the full hash, never. `proxyUrl` should point at our own
 * serverless function (Module 3), not directly at the HIBP API, so we
 * control caching/rate-limiting and don't expose user IPs to a third
 * party.
 */
export async function checkBreach(password, { proxyUrl = '/api/pwned-range' } = {}) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const prefix = hex.slice(0, 5);
  const suffix = hex.slice(5);

  const res = await fetch(`${proxyUrl}?prefix=${prefix}`);
  if (!res.ok) throw new Error(`breach check failed: ${res.status}`);
  const body = await res.text();

  for (const line of body.split('\n')) {
    const [lineSuffix, count] = line.trim().split(':');
    if (lineSuffix === suffix) return { breached: true, count: Number(count) || 0 };
  }
  return { breached: false, count: 0 };
}
