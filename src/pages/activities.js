// activities.js — Activities: eight quick games that need no quiz and no
// internet (Math Blitz, Memory Match, Word Scramble, Tap Rush, Echo, Colour
// Clash, Higher or Lower, Word Rain), with medals, best scores and a daily
// challenge streak. Everything is kept in this browser.

import { h, fill } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageTitle } from './parts.js';
import { navigate } from '../router.js';
import { sfx } from '../game/sound.js';
import { prefs } from '../services/session.js';
import { confetti, celebrate } from '../ui/confetti.js';
import {
  ACTIVITIES, MEDALS, medalFor, dailyFor, bumpStreak, liveStreak, dayKey,
  mathProblem, mathPoints, memoryDeck, memoryScore, scrambleWord, scramblePoints,
  ECHO_PADS, echoPoints, clashCard, nextCard, CARD_NAMES, higherPoints, rainWord, rainPoints,
} from '../game/activities.js';

/** Three hearts: full ones for the lives left. */
const heartRow = (lives) => h('span', { class: 'solo-hearts' }, ...[0, 1, 2].map((k) => icon('heart', { size: 18, cls: k < Math.max(0, lives) ? 'is-fill' : 'is-empty' })));

const KEY = 'quickzy.acts';
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return { best: v.best || {}, daily: v.daily || {}, plays: v.plays || 0 }; } catch { return { best: {}, daily: {}, plays: 0 }; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const home = () => (location.pathname.startsWith('/app') ? '/app' : '/');
const fmt = (n) => Math.round(n || 0).toLocaleString();
const PAD_COLS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c'];

export default function Activities() {
  pageTitle('Activities');
  const root = h('div', { class: 'act' });
  let timers = []; let raf = 0; let offs = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const every = (fn, ms) => { const t = setInterval(fn, ms); timers.push(t); return t; };
  const listen = (el, ev, fn) => { el.addEventListener(ev, fn); offs.push(() => el.removeEventListener(ev, fn)); };
  const clear = () => { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers = []; cancelAnimationFrame(raf); offs.forEach((f) => f()); offs = []; window.__quickzyActEnd = null; };

  /* --------------------------------------------------------------- hub */
  function hub() {
    clear();
    const st = load();
    const daily = dailyFor();
    const dA = ACTIVITIES.find((a) => a.id === daily.id);
    const doneToday = st.daily.last === dayKey();
    const streak = liveStreak(st.daily);
    const medals = ACTIVITIES.reduce((n, a) => n + medalFor(a.id, st.best[a.id] || 0), 0);
    fill(root,
      h('header', { class: 'act-bar' },
        h('a', { class: 'lg-back', href: home(), onclick: (e) => { e.preventDefault(); navigate(home()); } }, icon('arrowLeft', { size: 18 }), 'Quickzy'),
        h('span', { class: 'act-tally', title: 'Medals won' }, icon('medal', { size: 16 }), ' ', h('b', {}, String(medals)), ` / ${ACTIVITIES.length * 3}`)),
      h('section', { class: 'act-hero' },
        h('h1', {}, 'Activities'),
        h('p', {}, 'Eight quick games for your brain and your fingers. No quiz needed, and they all work with no internet.')),
      h('button', { class: `act-daily${doneToday ? ' is-done' : ''}`, type: 'button', style: { '--c': dA.col }, onclick: () => start(dA.id, true) },
        h('span', { class: 'act-daily-ic' }, icon(dA.emoji, { size: 28 })),
        h('span', { class: 'grow' },
          h('small', {}, doneToday ? 'Daily challenge: done for today' : 'Daily challenge'),
          h('b', {}, `${dA.name}: score ${fmt(daily.target)}`),
          h('span', {}, streak ? `${streak}-day streak${doneToday ? '' : '. Play today to keep it.'}` : 'Beat it every day to build a streak.')),
        h('span', { class: 'act-go' }, doneToday ? 'Again' : 'Play', icon('arrowRight', { size: 16 }))),
      h('div', { class: 'act-grid' }, ...ACTIVITIES.map((a) => {
        const best = st.best[a.id] || 0; const m = medalFor(a.id, best);
        return h('button', { class: 'act-card', type: 'button', 'data-act': a.id, style: { '--c': a.col }, onclick: () => start(a.id) },
          h('span', { class: 'act-card-ic' }, icon(a.emoji, { size: 30 })),
          h('b', {}, a.name), h('small', {}, a.how),
          h('span', { class: 'act-card-foot' },
            h('span', { class: 'act-medals' }, ...[1, 2, 3].map((k) => h('i', { class: `is-${MEDALS[k]}${k <= m ? ' is-on' : ''}` }, icon('medal', { size: 16 })))),
            best ? h('span', { class: 'act-best' }, icon('trophy', { size: 12 }), fmt(best)) : h('span', { class: 'act-best is-new' }, 'New')));
      })));
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------ play a game */
  function start(id, daily = false) {
    clear();
    sfx('pick');
    const a = ACTIVITIES.find((x) => x.id === id);
    const num = h('div', { class: 'act-count' }, '3');
    fill(root, h('div', { class: 'act-ready', style: { '--c': a.col } },
      h('span', { class: 'act-ready-ic' }, icon(a.emoji, { size: 56 })), h('h1', {}, a.name), h('p', {}, a.how), num));
    let n = 3;
    sfx('countdown');
    const t = every(() => {
      n -= 1;
      if (n > 0) { num.textContent = String(n); sfx('countdown'); return; }
      clearInterval(t); sfx('go');
      run(a, daily);
    }, 700);
  }

  function run(a, daily) {
    clear();
    const score = h('b', {}, '0');
    const side = h('span', { class: 'act-side' });
    const stage = h('div', { class: 'act-stage' });
    fill(root, h('div', { class: 'act-play', style: { '--c': a.col } },
      h('div', { class: 'act-hud' },
        h('button', { class: 'btn btn-sm act-quit', type: 'button', onclick: hub }, icon('close', { size: 14 }), 'Quit'),
        h('span', { class: 'act-hud-name' }, icon(a.emoji, { size: 16 }), ' ', a.name),
        side,
        h('span', { class: 'act-score' }, icon('star', { size: 16 }), score)),
      stage));
    let pts = 0; let ended = false;
    const api = {
      stage, side,
      add(n) { pts = Math.max(0, pts + n); score.textContent = fmt(pts); score.classList.remove('is-pop'); void score.offsetWidth; score.classList.add('is-pop'); },
      get score() { return pts; },
      clock(seconds, onEnd) {
        const until = performance.now() + seconds * 1000;
        const el = h('span', { class: 'act-clock' }, String(seconds));
        fill(side, el);
        const t = every(() => {
          const left = Math.max(0, Math.ceil((until - performance.now()) / 1000));
          el.textContent = String(left); el.classList.toggle('is-low', left <= 5);
          if (left <= 0) { clearInterval(t); (onEnd || api.end)(); }
        }, 200);
        return { left: () => Math.max(0, until - performance.now()) };
      },
      end() { if (ended) return; ended = true; clear(); result(a, pts, daily); },
    };
    window.__quickzyActEnd = () => api.end();
    GAMES[a.id](api);
  }

  /* ------------------------------------------------------------ result */
  function result(a, pts, daily) {
    const st = load();
    const before = st.best[a.id] || 0;
    const record = pts > before;
    const oldMedal = medalFor(a.id, before);
    const medal = medalFor(a.id, pts);
    if (record) st.best[a.id] = Math.round(pts);
    st.plays += 1;
    const d = dailyFor();
    let dailyWon = false;
    if (daily || a.id === d.id) {
      if (pts >= d.target && st.daily.last !== d.day) { st.daily = bumpStreak(st.daily, d.day); dailyWon = true; }
    }
    save(st);
    sfx(medal ? 'win' : 'reveal');
    if (record || dailyWon) celebrate(); else if (medal) confetti({ y: 0.5, count: 80 });
    const next = a.medals.find((m) => pts < m);
    fill(root, h('div', { class: 'act-result', style: { '--c': a.col } },
      h('span', { class: 'act-ready-ic' }, icon(a.emoji, { size: 56 })),
      h('p', { class: 'muted', style: { margin: 0 } }, a.name),
      h('div', { class: 'big-score' }, fmt(pts)),
      h('div', { class: `act-medal-big is-${MEDALS[medal] || 'none'}` }, icon(medal ? 'medal' : 'target', { size: 72 })),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        record ? h('span', { class: 'pill pill-zing' }, icon('trophy', { size: 14 }), before ? 'New personal best' : 'First score') : h('span', { class: 'pill' }, `Best: ${fmt(before)}`),
        medal > oldMedal ? h('span', { class: 'pill pill-ok' }, `New ${['', 'bronze', 'silver', 'gold'][medal]} medal`) : null,
        dailyWon ? h('span', { class: 'pill pill-zing' }, `Daily challenge done. ${st.daily.streak}-day streak`) : null),
      next ? h('p', { class: 'muted' }, `${fmt(next - pts)} more for ${['bronze', 'silver', 'gold'][a.medals.indexOf(next)]}.`) : h('p', { class: 'muted' }, 'Gold! You mastered this one.'),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn btn-main btn-lg act-again', type: 'button', onclick: () => start(a.id, daily) }, icon('shuffle', { size: 18 }), 'Play again'),
        h('button', { class: 'btn btn-lg', type: 'button', onclick: hub }, icon('list', { size: 18 }), 'All activities'))));
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------- games */
  const shake = (el) => { el.classList.remove('is-shake'); void el.offsetWidth; el.classList.add('is-shake'); };
  const flash = (api, text, good) => {
    const f = h('span', { class: `act-float ${good ? 'is-good' : 'is-bad'}` }, text);
    api.stage.append(f); later(() => f.remove(), 800);
  };

  const GAMES = {
    // sums against the clock; a combo of right answers scores more
    math(api) {
      let right = 0; let combo = 0;
      const q = h('div', { class: 'act-big' });
      const comboEl = h('div', { class: 'act-combo' });
      const opts = h('div', { class: 'act-opts' });
      api.stage.append(comboEl, q, opts);
      const next = () => {
        const p = mathProblem(Math.floor(right / 4));
        q.textContent = `${p.text} = ?`;
        fill(comboEl, combo > 1 ? `Combo ×${combo}` : '');
        fill(opts, ...p.options.map((v, i) => h('button', { class: 'act-opt', type: 'button', style: { '--c': PAD_COLS[i] }, 'data-right': String(v === p.answer), onclick: (e) => {
          if (v === p.answer) { right += 1; combo += 1; api.add(mathPoints(combo)); sfx('coin'); flash(api, `+${mathPoints(combo)}`, true); }
          else { combo = 0; sfx('wrong'); shake(e.currentTarget); }
          next();
        } }, String(v))));
      };
      api.clock(60);
      next();
    },

    // find the 8 pairs
    memory(api) {
      const deck = memoryDeck();
      const t0 = performance.now();
      let open = []; let moves = 0; let found = 0; let busy = false;
      const movesEl = h('span', { class: 'act-clock' }, '0 moves');
      fill(api.side, movesEl);
      const grid = h('div', { class: 'act-mem' });
      api.stage.append(grid);
      const cards = deck.map((face, i) => {
        const c = h('button', { class: 'act-mem-card', type: 'button', 'data-face': face, 'aria-label': 'Card' },
          h('span', { class: 'act-mem-back' }, '?'), h('span', { class: 'act-mem-front' }, icon(face, { size: 34 })));
        c.addEventListener('click', () => {
          if (busy || c.classList.contains('is-up')) return;
          c.classList.add('is-up'); sfx('tap'); open.push(i);
          if (open.length < 2) return;
          moves += 1; movesEl.textContent = `${moves} moves`;
          const [x, y] = open; open = [];
          if (deck[x] === deck[y]) {
            found += 1; sfx('coin'); cards[x].classList.add('is-done'); cards[y].classList.add('is-done');
            api.add(0);
            if (found === 8) { const s = memoryScore(moves, (performance.now() - t0) / 1000); api.add(s); later(() => api.end(), 600); }
          } else { busy = true; later(() => { cards[x].classList.remove('is-up'); cards[y].classList.remove('is-up'); busy = false; }, 750); }
        });
        return c;
      });
      fill(grid, ...cards);
    },

    // tap letters in order to spell the word
    scramble(api) {
      let level = 0; let cur; let built = []; let hinted = false;
      const topic = h('div', { class: 'act-topic' });
      const slots = h('div', { class: 'act-slots' });
      const tiles = h('div', { class: 'act-tiles' });
      const tools = h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { if (hinted) return; hinted = true; built = []; tileEls.forEach((t) => t.classList.remove('is-used')); const k = tileEls.findIndex((t) => t.textContent === cur.word[0]); use(k); } }, 'Hint'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { sfx('wrong'); fresh(); } }, icon('skip', { size: 14 }), 'Skip'));
      api.stage.append(topic, slots, tiles, tools);
      let tileEls = [];
      const draw = () => fill(slots, ...[...cur.word].map((_, i) => h('span', { class: `act-slot${built[i] !== undefined ? ' is-on' : ''}` }, built[i] !== undefined ? cur.letters[built[i]] : '')));
      const use = (k) => {
        if (k < 0 || tileEls[k].classList.contains('is-used')) return;
        tileEls[k].classList.add('is-used'); built.push(k); sfx('tap'); draw();
        if (built.length === cur.word.length) {
          const guess = built.map((b) => cur.letters[b]).join('');
          if (guess === cur.word) { const p = scramblePoints(cur.word, hinted); api.add(p); sfx('coin'); flash(api, `+${p}`, true); level += 1; later(fresh, 350); }
          else { sfx('wrong'); shake(slots); later(() => { built = []; tileEls.forEach((t) => t.classList.remove('is-used')); draw(); }, 400); }
        }
      };
      const fresh = () => {
        cur = scrambleWord(level); built = []; hinted = false;
        topic.textContent = cur.topic;
        tileEls = cur.letters.map((l, k) => h('button', { class: 'act-tile', type: 'button', onclick: () => use(k) }, l));
        fill(tiles, ...tileEls);
        slots.onclick = () => { const k = built.pop(); if (k !== undefined) { tileEls[k].classList.remove('is-used'); draw(); } };
        draw();
      };
      listen(document, 'keydown', (e) => {
        if (!cur) return;
        if (e.key === 'Backspace') { slots.onclick(); return; }
        const k = tileEls.findIndex((t) => !t.classList.contains('is-used') && t.textContent === e.key.toLowerCase());
        if (k >= 0) use(k);
      });
      api.clock(60);
      fresh();
    },

    // stars pop up in holes: tap them, never the bombs
    tap(api) {
      const holes = Array.from({ length: 12 }, (_, i) => h('button', { class: 'act-hole', type: 'button', 'data-hole': String(i) }));
      const grid = h('div', { class: 'act-holes' }, ...holes);
      api.stage.append(grid);
      const clock = api.clock(30);
      holes.forEach((el) => el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const kind = el.dataset.kind;
        if (!kind) return;
        el.dataset.kind = ''; el.textContent = '';
        if (kind === 'bomb') { api.add(-300); sfx('boom'); shake(grid); flash(api, '−300', false); }
        else { const p = kind === 'gold' ? 300 : 100; api.add(p); sfx('coin'); el.classList.add('is-hit'); later(() => el.classList.remove('is-hit'), 200); }
      }));
      const spawn = () => {
        const left = clock.left() / 30000; // 1 → 0
        const free = holes.filter((x) => !x.dataset.kind);
        if (free.length) {
          const el = free[Math.floor(Math.random() * free.length)];
          const r = Math.random();
          const kind = r < 0.22 ? 'bomb' : r < 0.3 ? 'gold' : 'star';
          el.dataset.kind = kind; el.replaceChildren(icon(kind === 'bomb' ? 'bomb' : kind === 'gold' ? 'sparkle' : 'star', { size: 34 }));
          later(() => { if (el.dataset.kind === kind) { el.dataset.kind = ''; el.textContent = ''; } }, 650 + left * 700);
        }
        later(spawn, 280 + left * 420);
      };
      spawn();
    },

    // repeat the growing pattern
    echo(api) {
      const seq = []; let pos = 0; let listening = false; let round = 0;
      const msg = h('div', { class: 'act-topic' }, 'Watch…');
      const pads = ECHO_PADS.map((p, i) => h('button', { class: `act-pad is-${p.shape}`, type: 'button', style: { '--c': p.col }, 'data-pad': String(i), 'aria-label': p.shape }));
      const board = h('div', { class: 'act-pads' }, ...pads);
      api.stage.append(msg, board);
      fill(api.side, h('span', { class: 'act-clock' }, 'Round 1'));
      const glow = (i, ms = 380) => { pads[i].classList.add('is-lit'); tone(ECHO_PADS[i].note); later(() => pads[i].classList.remove('is-lit'), ms); };
      const show = () => {
        listening = false; pos = 0; msg.textContent = 'Watch…';
        seq.push(Math.floor(Math.random() * 4));
        fill(api.side, h('span', { class: 'act-clock' }, `Round ${seq.length}`));
        const gap = Math.max(260, 600 - seq.length * 25);
        seq.forEach((v, k) => later(() => glow(v, gap * 0.7), 500 + k * gap));
        later(() => { listening = true; msg.textContent = 'Your turn!'; }, 500 + seq.length * gap);
      };
      pads.forEach((el, i) => el.addEventListener('click', () => {
        if (!listening) return;
        glow(i, 200);
        if (i !== seq[pos]) { listening = false; sfx('wrong'); shake(board); msg.textContent = `Oops! You reached round ${seq.length}.`; later(() => api.end(), 1100); return; }
        pos += 1;
        if (pos === seq.length) { round += 1; api.add(echoPoints(round) - echoPoints(round - 1)); sfx('coin'); listening = false; msg.textContent = 'Correct'; later(show, 700); }
      }));
      show();
    },

    // does the ink match the word?
    clash(api) {
      let card; let combo = 0;
      const word = h('div', { class: 'act-clash' });
      const ask = h('div', { class: 'act-topic' }, 'Does the INK colour match the WORD?');
      const answer = (yes) => {
        if (yes === card.match) { combo += 1; const p = 100 + Math.min(combo, 10) * 10; api.add(p); sfx('coin'); }
        else { combo = 0; api.add(-50); sfx('wrong'); shake(word); }
        next();
      };
      const btns = h('div', { class: 'act-yesno' },
        h('button', { class: 'act-opt act-no', type: 'button', style: { '--c': '#e21b3c' }, onclick: () => answer(false) }, 'No'),
        h('button', { class: 'act-opt act-yes', type: 'button', style: { '--c': '#26890c' }, onclick: () => answer(true) }, 'Yes'));
      api.stage.append(ask, word, btns, h('p', { class: 'muted small center' }, 'Keyboard: ← no, → yes'));
      const next = () => { card = clashCard(); word.textContent = card.word; word.style.color = card.ink; word.dataset.match = String(card.match); };
      listen(document, 'keydown', (e) => { if (e.key === 'ArrowLeft') answer(false); if (e.key === 'ArrowRight') answer(true); });
      api.clock(45);
      next();
    },

    // higher or lower, three lives
    higher(api) {
      let cur = nextCard(0); let lives = 3; let streak = 0;
      const hearts = h('span', { class: 'act-clock' });
      fill(api.side, hearts);
      const card = h('div', { class: 'act-card-big' });
      const msg = h('div', { class: 'act-topic' }, 'Higher or lower?');
      const draw = () => { hearts.replaceChildren(heartRow(lives)); card.textContent = CARD_NAMES[cur]; card.dataset.v = String(cur); };
      const guess = (up) => {
        const nxt = nextCard(cur);
        const ok = up ? nxt > cur : nxt < cur;
        if (ok) { streak += 1; const p = higherPoints(cur, up) + streak * 10; api.add(p); sfx('coin'); msg.textContent = `${CARD_NAMES[nxt]}! +${p}`; }
        else { streak = 0; lives -= 1; sfx('wrong'); shake(card); msg.textContent = `It was ${CARD_NAMES[nxt]}.`; }
        cur = nxt; card.classList.remove('is-flip'); void card.offsetWidth; card.classList.add('is-flip'); draw();
        if (lives <= 0) { btns.querySelectorAll('button').forEach((b) => { b.disabled = true; }); later(() => api.end(), 900); }
      };
      const btns = h('div', { class: 'act-yesno' },
        h('button', { class: 'act-opt act-lower', type: 'button', style: { '--c': '#1368ce' }, onclick: () => guess(false) }, '▼ Lower'),
        h('button', { class: 'act-opt act-higher', type: 'button', style: { '--c': '#ff4772' }, onclick: () => guess(true) }, '▲ Higher'));
      api.stage.append(msg, card, btns);
      listen(document, 'keydown', (e) => { if (e.key === 'ArrowUp') guess(true); if (e.key === 'ArrowDown') guess(false); });
      draw();
    },

    // type the falling words before they land
    rain(api) {
      let lives = 3; let caught = 0; let last = performance.now(); let gap = 0;
      const hearts = h('span', { class: 'act-clock' });
      fill(api.side, hearts);
      const sky = h('div', { class: 'act-sky' });
      const input = h('input', { class: 'act-type', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Type a word…', 'aria-label': 'Type the falling words' });
      api.stage.append(sky, input);
      const drops = [];
      const drawHearts = () => { hearts.replaceChildren(heartRow(lives)); };
      drawHearts();
      input.addEventListener('input', () => {
        const v = input.value.trim().toLowerCase();
        drops.forEach((d) => d.el.classList.toggle('is-typing', !!v && d.word.startsWith(v)));
        const k = drops.findIndex((d) => d.word === v);
        if (k < 0) return;
        const [d] = drops.splice(k, 1);
        d.el.classList.add('is-caught'); later(() => d.el.remove(), 300);
        caught += 1; const p = rainPoints(d.word, Math.floor(caught / 5)); api.add(p); sfx('coin');
        input.value = '';
      });
      const step = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        const level = Math.floor(caught / 5);
        gap -= dt;
        if (gap <= 0) {
          const word = rainWord(level);
          const el = h('span', { class: 'act-drop', style: { left: `${6 + Math.random() * 70}%` } }, word);
          sky.append(el); drops.push({ word, el, y: 0, v: 0.07 + level * 0.012 + Math.random() * 0.03 });
          gap = Math.max(0.9, 2.4 - level * 0.18);
        }
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i]; d.y += d.v * dt; d.el.style.top = `${d.y * 100}%`;
          if (d.y >= 0.92) { drops.splice(i, 1); d.el.classList.add('is-miss'); later(() => d.el.remove(), 300); lives -= 1; sfx('wrong'); drawHearts(); shake(sky); }
        }
        if (lives <= 0) { api.end(); return; }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      later(() => input.focus(), 50);
    },
  };

  // a short tone for Echo, when sound is on (falls back to a click)
  let ctx = null;
  function tone(freq) {
    try {
      if (!prefs().sound) return;
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(0.18, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.36);
    } catch { sfx('tap'); }
  }

  hub();
  return { el: root, destroy() { clear(); try { if (ctx) ctx.close(); } catch { /* closed */ } } };
}
