'use strict';

// ── Symbols ──────────────────────────────────────────────────────────────────
const SYMBOLS = [
  { id: 'cherry', display: '🍒' },
  { id: 'lemon',  display: '🍋' },
  { id: 'seven',  display: '7️⃣' },
  { id: 'bar',    display: '🎰' }, // BAR represented with slot emoji
];

// Weighted pool: sevens and bars are rarer
const POOL = [
  'cherry','cherry','cherry','cherry','cherry',
  'lemon', 'lemon', 'lemon', 'lemon',
  'bar',   'bar',   'bar',
  'seven', 'seven',
];

const PAYOUTS = { seven: 20, bar: 10, cherry: 5, lemon: 3 };
const STRIP_LEN = 24;
const SYMBOL_H  = 96; // must match CSS .reel-window height

// ── State ────────────────────────────────────────────────────────────────────
let credits  = 100;
let bet      = 5;
let spinning = false;

// ── Audio (Web Audio API — no files needed) ──────────────────────────────────
const ctx = new (window.AudioContext || window.webkitAudioContext)();

function beep(freq, type, duration, vol = 0.3) {
  const osc  = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  gain.gain.setValueAtTime(vol, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + duration);
}

function playSpinSound() {
  // Rapid ticking
  for (let i = 0; i < 12; i++) {
    setTimeout(() => beep(200 + Math.random() * 300, 'square', 0.05, 0.15), i * 80);
  }
}

function playWinSound(jackpot) {
  if (jackpot) {
    [523, 659, 784, 1047].forEach((f, i) =>
      setTimeout(() => beep(f, 'sine', 0.3, 0.4), i * 120)
    );
  } else {
    [440, 550].forEach((f, i) =>
      setTimeout(() => beep(f, 'sine', 0.2, 0.3), i * 100)
    );
  }
}

function playLoseSound() {
  beep(180, 'sawtooth', 0.25, 0.2);
}

// ── DOM helpers ──────────────────────────────────────────────────────────────
const reelEls   = [0, 1, 2].map(i => document.getElementById(`reel${i}`));
const msgEl     = document.getElementById('message');
const spinBtn   = document.getElementById('spinBtn');

function sym(id) { return SYMBOLS.find(s => s.id === id).display; }

function buildStrip() {
  return Array.from({ length: STRIP_LEN }, () => POOL[Math.floor(Math.random() * POOL.length)]);
}

function renderStrip(el, strip) {
  el.innerHTML = '';
  strip.forEach(id => {
    const div = document.createElement('div');
    div.className = 'symbol';
    div.textContent = sym(id);
    el.appendChild(div);
  });
}

function updateUI() {
  document.getElementById('credits').textContent = credits;
  document.getElementById('bet').textContent = bet;
}

function setMessage(text, type = '') {
  msgEl.textContent = text;
  msgEl.className = 'message-area ' + type;
}

function flashReels(jackpot) {
  document.querySelectorAll('.reel-window').forEach(w => {
    w.classList.add('flashing');
    setTimeout(() => w.classList.remove('flashing'), jackpot ? 1600 : 800);
  });
}

// ── Bet controls ─────────────────────────────────────────────────────────────
function changeBet(delta) {
  if (spinning) return;
  bet = Math.max(1, Math.min(credits, bet + delta));
  updateUI();
}

// ── Spin ─────────────────────────────────────────────────────────────────────
function spin() {
  if (spinning) return;
  if (ctx.state === 'suspended') ctx.resume();
  if (credits < bet) { setMessage('NOT ENOUGH CREDITS', 'lose'); return; }

  spinning = true;
  credits -= bet;
  document.getElementById('win-display').textContent = 0;
  updateUI();
  setMessage('');
  spinBtn.disabled = true;

  playSpinSound();

  // Build fresh strips and pick stop positions
  const strips    = reelEls.map(buildStrip);
  const stopIdxs  = strips.map(() => Math.floor(Math.random() * (STRIP_LEN - 1)));

  // Render strips, reset position
  reelEls.forEach((el, i) => {
    renderStrip(el, strips[i]);
    el.style.transition = 'none';
    el.style.transform  = 'translateY(0)';
  });

  // Animate — stagger each reel
  const promises = reelEls.map((el, i) =>
    new Promise(resolve => {
      const delay    = i * 200;
      const duration = 700 + i * 350;
      const targetY  = -(stopIdxs[i] * SYMBOL_H);

      setTimeout(() => {
        el.style.transition = `transform ${duration}ms cubic-bezier(0.15, 0.85, 0.3, 1.0)`;
        el.style.transform  = `translateY(${targetY}px)`;
        setTimeout(resolve, duration);
      }, delay);
    })
  );

  Promise.all(promises).then(() => {
    const results = stopIdxs.map((idx, i) => strips[i][idx]);
    evaluate(results);
    spinning = false;
    spinBtn.disabled = false;
  });
}

// ── Evaluate ─────────────────────────────────────────────────────────────────
function evaluate(results) {
  const [a, b, c] = results;
  let multiplier = 0;
  let msg = '';
  let jackpot = false;

  if (a === b && b === c) {
    multiplier = PAYOUTS[a] || 2;
    jackpot    = a === 'seven';
    msg = jackpot
      ? `🎉 JACKPOT! ×${multiplier}`
      : `🏆 THREE OF A KIND! ×${multiplier}`;
  } else if (a === b || b === c || a === c) {
    multiplier = 1;
    msg = '✨ TWO OF A KIND! ×1';
  } else {
    msg = '❌ NO MATCH — TRY AGAIN';
  }

  if (multiplier > 0) {
    const won = bet * multiplier;
    credits  += won;
    document.getElementById('win-display').textContent = won;
    flashReels(jackpot);
    playWinSound(jackpot);
  } else {
    playLoseSound();
  }

  updateUI();
  setMessage(msg, multiplier > 0 ? 'win' : 'lose');

  // Refill if broke
  if (credits <= 0) {
    setTimeout(() => {
      credits = 100;
      bet     = Math.min(bet, credits);
      updateUI();
      setMessage('CREDITS REFILLED — GOOD LUCK! 🍀');
    }, 2000);
  }
}

// ── Init ─────────────────────────────────────────────────────────────────────
reelEls.forEach((el, i) => {
  const strip = buildStrip();
  renderStrip(el, strip);
  el.style.transform = `translateY(-${Math.floor(STRIP_LEN / 2) * SYMBOL_H}px)`;
});
updateUI();
