import { checkStrength, checkBreach, onDictionaryStatus } from './strength-client.js';
import { PATTERN_LABEL } from './strength-engine.js';

const input = document.getElementById('pw-input');
const toggleVis = document.getElementById('toggle-vis');
const scoreEl = document.getElementById('score');
const bandEl = document.getElementById('band');
const statsEl = document.getElementById('stats');
const bitgridEl = document.getElementById('bitgrid');
const charrowEl = document.getElementById('charrow');
const legendEl = document.getElementById('legend');
const breachBtn = document.getElementById('breach-btn');
const breachResultEl = document.getElementById('breach-result');
const truncatedNoteEl = document.getElementById('truncated-note');
const engineStatusEl = document.getElementById('engine-status');
const piFields = ['pi-name', 'pi-surname', 'pi-email', 'pi-company'].map((id) => document.getElementById(id));

const BAND_COLOR = {
  empty: 'var(--text-dim)',
  'very weak': 'var(--band-0)',
  weak: 'var(--band-1)',
  fair: 'var(--band-2)',
  strong: 'var(--band-3)',
  'very strong': 'var(--band-4)',
};

// 32 cells of 4 bits each (up to 128 bits shown). Each renders the
// actual digit — a dim "0" when that quantum of entropy isn't reached
// yet, a bright "1" once it is — rather than standing in for the number
// with an abstract colour block.
const TOTAL_CELLS = 32;
for (let i = 0; i < TOTAL_CELLS; i++) {
  const cell = document.createElement('div');
  cell.className = 'bit-cell';
  cell.textContent = '0';
  bitgridEl.appendChild(cell);
}
const cells = [...bitgridEl.children];

// Dictionary engine status — subscribe BEFORE the warm-up call below, or
// we'd miss the worker's initial 'loading' message.
onDictionaryStatus(({ status, sourceCount }) => {
  engineStatusEl.classList.remove('warn');
  if (status === 'loading') {
    engineStatusEl.textContent = 'loading security engine…';
  } else if (status === 'ready') {
    engineStatusEl.textContent = `engine ready · dictionary with ${sourceCount ?? '—'} entries`;
  } else {
    engineStatusEl.textContent = 'dictionary unavailable — falling back to structural pattern checks only';
    engineStatusEl.classList.add('warn');
  }
});

function collectPersonalInputs() {
  return piFields.map((el) => el.value).filter((v) => v.trim().length > 0);
}

function render(result, password) {
  scoreEl.textContent = result.score;
  bandEl.textContent = result.band;
  const color = BAND_COLOR[result.band] || 'var(--text-dim)';
  scoreEl.style.color = color;
  bandEl.style.color = color;
  statsEl.textContent =
    `${result.bits} effective bits · ${result.baselineBits} baseline bits · charset ${result.charsetSize}`;

  const filled = Math.max(0, Math.min(TOTAL_CELLS, Math.floor(result.bits / 4)));
  cells.forEach((cell, i) => {
    const isFilled = i < filled;
    const wasFilled = cell.classList.contains('filled');
    cell.textContent = isFilled ? '1' : '0';
    cell.style.color = isFilled ? color : '';
    if (isFilled && !wasFilled) cell.classList.add('filled');
    else if (!isFilled) cell.classList.remove('filled');
  });

  charrowEl.innerHTML = '';
  const passwordChars = [...password];
  const flagAt = new Array(passwordChars.length).fill(null);
  for (const p of result.patterns) {
    for (let i = p.start; i < p.end; i++) flagAt[i] = p.type;
  }
  for (let i = 0; i < passwordChars.length; i++) {
    const span = document.createElement('span');
    span.textContent = passwordChars[i];
    if (flagAt[i]) {
      span.className = 'flag';
      span.style.background = `color-mix(in srgb, var(--pat-${flagAt[i]}) 30%, transparent)`;
      span.title = PATTERN_LABEL[flagAt[i]];
    }
    charrowEl.appendChild(span);
  }

  const typesPresent = [...new Set(result.patterns.map((p) => p.type))];
  legendEl.innerHTML = typesPresent
    .map((t) => `<span><span class="dot" style="background:var(--pat-${t})"></span>${PATTERN_LABEL[t]}</span>`)
    .join('');

  truncatedNoteEl.textContent = result.truncated
    ? 'Input truncated to 128 characters for scoring.'
    : '';

  breachBtn.disabled = password.length === 0;
  breachResultEl.textContent = '';
  breachResultEl.className = 'breach-result';
}

let debounceHandle = null;
function scheduleCheck() {
  clearTimeout(debounceHandle);
  // Capture the value now; the local `password` variable has no other
  // live references once this closure finishes, so it's eligible for GC
  // as soon as possible. This isn't a real memory wipe (JS doesn't allow
  // that for strings) — see the note in strength-client.js.
  const password = input.value;
  const personalInputs = collectPersonalInputs();
  debounceHandle = setTimeout(async () => {
    try {
      const result = await checkStrength(password, { personalInputs });
      // Code-point slice, not a raw string slice — result.length now counts
      // characters (see the Unicode fix in strength-engine.js), and a raw
      // .slice() here would cut a surrogate-pair character in half again
      // right at this second boundary.
      render(result, [...password].slice(0, result.length).join(''));
    } catch (err) {
      statsEl.textContent = 'scoring error';
    }
  }, 250);
}

input.addEventListener('input', scheduleCheck);
piFields.forEach((el) => el.addEventListener('input', scheduleCheck));

toggleVis.addEventListener('click', () => {
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  toggleVis.textContent = show ? 'hide' : 'show';
});

breachBtn.addEventListener('click', async () => {
  breachBtn.disabled = true;
  breachResultEl.className = 'breach-result';
  breachResultEl.textContent = 'checking…';
  try {
    const { breached, count } = await checkBreach(input.value);
    breachResultEl.className = `breach-result ${breached ? 'hit' : 'clear'}`;
    breachResultEl.textContent = breached
      ? `breached — seen ${count.toLocaleString('en-GB')} times`
      : 'no matches in the corpus';
  } catch (err) {
    breachResultEl.className = 'breach-result';
    breachResultEl.textContent = 'proxy unavailable (Module 3 not deployed yet)';
  } finally {
    breachBtn.disabled = input.value.length === 0;
  }
});

// Initial state + worker warm-up (triggers the lazy load of the real
// dictionary from the first render, not just on the first keystroke).
render(
  { score: 0, bits: 0, baselineBits: 0, length: 0, truncated: false, charsetSize: 0, patterns: [], band: 'empty' },
  '',
);
checkStrength('', { personalInputs: [] }).catch(() => {});
