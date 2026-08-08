/**
 * Copies to the clipboard with an attempted auto-clear after `ttlMs`.
 *
 * Hybrid design, not a pure blind clear:
 *  - If the 'clipboard-read' permission is ALREADY granted (without us
 *    asking for it), verify before clearing — maximum safety, zero risk
 *    of overwriting something the user copied afterwards.
 *  - If it isn't granted (the normal case), we do NOT call readText()
 *    -- that would trigger the browser's permission pop-up, which in a
 *    security tool generates more distrust than it resolves. Instead we
 *    do a blind clear after the ttl, but flag it from the very first
 *    moment (`mode: 'blind'`) so the UI can tell the user upfront rather
 *    than surprise them.
 *
 * navigator.permissions.query() does not trigger the pop-up by itself —
 * it only reads the current state.
 */
export async function copyToClipboardWithExpiry(text, { ttlMs = 60000, clearedPlaceholder = '' } = {}) {
  await navigator.clipboard.writeText(text);

  let mode = 'blind';
  try {
    const status = await navigator.permissions.query({ name: 'clipboard-read' });
    if (status.state === 'granted') mode = 'verified';
  } catch {
    // API unsupported (Firefox/Safari) or the permission name isn't
    // queryable — we stay in 'blind', which doesn't depend on this.
  }

  let cleared = false;
  const timer = setTimeout(async () => {
    if (mode === 'verified') {
      try {
        const current = await navigator.clipboard.readText();
        if (current === text) {
          await navigator.clipboard.writeText(clearedPlaceholder);
          cleared = true;
        }
      } catch {
        // The permission may have been revoked between the query and
        // now. In 'verified' mode we don't fall back to a blind clear —
        // if we got to this mode it was precisely to have certainty.
      }
    } else {
      await navigator.clipboard.writeText(clearedPlaceholder);
      cleared = true;
    }
  }, ttlMs);

  return {
    ttlMs,
    mode, // 'verified' | 'blind' — so the UI can communicate the real guarantee
    cancel: () => clearTimeout(timer),
    wasCleared: () => cleared,
  };
}
