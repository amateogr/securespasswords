import { generateCharacterPassword, generatePassphrase } from './generator-engine.js';
import { DEMO_WORDLIST } from './wordlist-demo.js';
import { loadWordlist } from './wordlist-loader.js';
import { copyToClipboardWithExpiry } from './clipboard-utils.js';
import { checkStrength } from './strength-client.js';
import { PATTERN_LABEL } from './strength-engine.js';

const tabChars = document.getElementById('tab-chars');
const tabPhrase = document.getElementById('tab-phrase');
const panelChars = document.getElementById('panel-chars');
const panelPhrase = document.getElementById('panel-phrase');
const outputEl = document.getElementById('output');
const scoreEl = document.getElementById('score');
const bandEl = document.getElementById('band');
const statsEl = document.getElementById('stats');
const bitgridEl = document.getElementById('bitgrid');
const btnGenerate = document.getElementById('btn-generate');
const btnCopy = document.getElementById('btn-copy');
const copyNoteEl = document.getElementById('copy-note');
const patternWarningEl = document.getElementById('pattern-warning');
const wordlistNoteEl = document.getElementById('wordlist-note');

const BAND_COLOR = {
  'very weak': 'var(--band-0)', weak: 'var(--band-1)', fair: 'var(--band-2)',
  strong: 'var(--band-3)', 'very strong': 'var(--band-4)',
};

const TOTAL_CELLS = 32;
for (let i = 0; i < TOTAL_CELLS; i++) {
  const cell = document.createElement('div');
  cell.className = 'bit-cell';
  cell.textContent = '0';
  bitgridEl.appendChild(cell);
}
const cells = [...bitgridEl.children];

let mode = 'chars';
let currentValue = '';
let activeCopyHandle = null;
let countdownTimer = null;
let generationToken = 0; // stops a late worker reply from clobbering a newer generation

// --- Lazy wordlist: starts with the embedded placeholder, only tries to
// swap it for the real asset once the user first switches to passphrase
// mode — not before, so we don't pay for that fetch if it's never used.
let activeWordlist = DEMO_WORDLIST;
let wordlistStatus = 'not-loaded'; // 'not-loaded' | 'loading' | 'ready' | 'fallback'

async function ensureWordlistLoaded() {
  if (wordlistStatus !== 'not-loaded') return;
  wordlistStatus = 'loading';
  wordlistNoteEl.textContent = 'loading wordlist…';
  try {
    const { words, wordCount } = await loadWordlist();
    activeWordlist = words;
    wordlistStatus = 'ready';
    wordlistNoteEl.textContent = `real wordlist loaded (${wordCount} words)`;
  } catch {
    wordlistStatus = 'fallback';
    wordlistNoteEl.textContent = `real wordlist unavailable — using the ${DEMO_WORDLIST.length}-word placeholder`;
  }
  // If the user was already sitting in passphrase mode waiting, regenerate
  // with whatever ended up available (real or fallback).
  if (mode === 'phrase') generate();
}

function setMode(next) {
  mode = next;
  tabChars.classList.toggle('active', mode === 'chars');
  tabPhrase.classList.toggle('active', mode === 'phrase');
  tabChars.setAttribute('aria-selected', String(mode === 'chars'));
  tabPhrase.setAttribute('aria-selected', String(mode === 'phrase'));
  panelChars.classList.toggle('active', mode === 'chars');
  panelPhrase.classList.toggle('active', mode === 'phrase');
  if (mode === 'phrase') ensureWordlistLoaded();
  generate();
}
tabChars.addEventListener('click', () => setMode('chars'));
tabPhrase.addEventListener('click', () => setMode('phrase'));

function renderPreliminary(value) {
  // Immediate feedback with the generator's own analytical estimate,
  // while we wait for confirmation from the real engine (see renderVerified).
  currentValue = value;
  outputEl.textContent = value;
  copyNoteEl.textContent = '';
  patternWarningEl.textContent = '';
}

function renderVerified(bits, score, band, patterns) {
  scoreEl.textContent = score;
  bandEl.textContent = band;
  const color = BAND_COLOR[band] || 'var(--text-dim)';
  scoreEl.style.color = color;
  bandEl.style.color = color;
  statsEl.textContent = `${bits} bits (verified by the strength engine)`;
  const filled = Math.max(0, Math.min(TOTAL_CELLS, Math.floor(bits / 4)));
  cells.forEach((cell, i) => {
    const isFilled = i < filled;
    const wasFilled = cell.classList.contains('filled');
    cell.textContent = isFilled ? '1' : '0';
    cell.style.color = isFilled ? color : '';
    if (isFilled && !wasFilled) cell.classList.add('filled');
    else if (!isFilled) cell.classList.remove('filled');
  });

  // Rare but real: on short generations, chance alone can form a
  // sequence/repeat/dictionary word. The scoring engine flags it exactly
  // as it would for any other input — no free pass just for coming from
  // a CSPRNG.
  if (patterns.length > 0) {
    const types = [...new Set(patterns.map((p) => PATTERN_LABEL[p.type] || p.type))].join(', ');
    patternWarningEl.textContent = `⚠ pattern detected despite random generation (${types}) — consider regenerating`;
  } else {
    patternWarningEl.textContent = '';
  }
}

async function generate() {
  let value;
  try {
    if (mode === 'chars') {
      const r = generateCharacterPassword({
        length: Number(document.getElementById('c-length').value) || 20,
        lower: document.getElementById('c-lower').checked,
        upper: document.getElementById('c-upper').checked,
        digits: document.getElementById('c-digits').checked,
        symbols: document.getElementById('c-symbols').checked,
        excludeAmbiguous: document.getElementById('c-ambiguous').checked,
        guaranteeAllClasses: document.getElementById('c-guarantee').checked,
      });
      value = r.password;
    } else {
      const r = generatePassphrase({
        wordCount: Number(document.getElementById('p-words').value) || 6,
        wordlist: activeWordlist,
        separator: document.getElementById('p-sep').value || '-',
        capitalizeWords: document.getElementById('p-capitalize').checked,
        appendNumber: document.getElementById('p-number').checked,
      });
      value = r.passphrase;
    }
  } catch (err) {
    outputEl.textContent = err.message;
    return;
  }

  renderPreliminary(value);

  // Route the output through the SAME scoring engine the checker
  // (Module 1) uses — genuine "live real score" feedback, not a parallel
  // analytical formula that could drift out of sync with it.
  const token = ++generationToken;
  try {
    const result = await checkStrength(value);
    if (token !== generationToken) return; // stale reply, a newer generation is already showing
    renderVerified(result.bits, result.score, result.band, result.patterns);
  } catch {
    if (token !== generationToken) return;
    statsEl.textContent = 'could not verify with the strength engine';
  }
}

[
  'c-length', 'c-lower', 'c-upper', 'c-digits', 'c-symbols', 'c-ambiguous', 'c-guarantee',
  'p-words', 'p-sep', 'p-capitalize', 'p-number',
].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => { generate(); });
});

btnGenerate.addEventListener('click', () => { generate(); });

btnCopy.addEventListener('click', async () => {
  if (!currentValue) return;
  if (activeCopyHandle) activeCopyHandle.cancel();
  clearInterval(countdownTimer);
  try {
    activeCopyHandle = await copyToClipboardWithExpiry(currentValue, {
      ttlMs: 60000,
      clearedPlaceholder: 'Password cleared for security',
    });
    let remaining = Math.round(activeCopyHandle.ttlMs / 1000);
    const tick = () => {
      copyNoteEl.textContent = activeCopyHandle.mode === 'verified'
        ? `copied — will clear in ${remaining}s if it's still this password`
        : `copied — will clear in ${remaining}s regardless of what you copy meanwhile`;
    };
    tick();
    countdownTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownTimer);
        copyNoteEl.textContent = activeCopyHandle.wasCleared()
          ? 'clipboard cleared'
          : 'clear could not be confirmed (did you copy something else meanwhile?)';
      } else {
        tick();
      }
    }, 1000);
  } catch {
    copyNoteEl.textContent = 'could not copy automatically — select and copy manually';
  }
});

generate();
