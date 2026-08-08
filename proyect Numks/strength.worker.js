import { composeScore, MAX_PASSWORD_LENGTH } from './strength-engine.js';
import { loadDictionaryBloom } from './dictionary-loader.js';

// `bloom` starts null — the engine works from the very first message
// even though the real dictionary (potentially 1MB+) hasn't loaded yet.
// The UI learns about the transition via 'dictionary-status' messages.
let bloom = null;

self.onmessage = (event) => {
  const { id, password, personalInputs } = event.data || {};
  try {
    if (typeof password !== 'string') {
      throw new TypeError('password field must be a string');
    }
    if (password.length > MAX_PASSWORD_LENGTH * 4) {
      // Early rejection of abnormally large payloads — a cheap guard
      // against a pathological paste before touching the engine at all.
      throw new RangeError('input exceeds maximum accepted length');
    }
    const result = composeScore(password, { bloom, personalInputs });
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    // The error never echoes the raw input — nothing derived from the
    // password should end up in a console/log sink.
    self.postMessage({ id, ok: false, error: err.message || 'scoring failed' });
  }
};

self.postMessage({ type: 'dictionary-status', status: 'loading' });
loadDictionaryBloom()
  .then(({ bloom: loaded, version, sourceCount }) => {
    bloom = loaded;
    self.postMessage({ type: 'dictionary-status', status: 'ready', version, sourceCount });
  })
  .catch(() => {
    // Controlled degradation: without the dictionary, the engine still
    // evaluates entropy + structural patterns (repeats, sequences,
    // keyboard walks, dates) — only known-word detection is lost.
    self.postMessage({ type: 'dictionary-status', status: 'unavailable' });
  });
