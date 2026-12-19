// languages.js — Languages of the World: 16 levels of mini activities
// (pick, match, memory, spell, sort and a speed round). Everything is on the
// device, so it plays with no internet; stars are kept in this browser.

import { h, fill } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageTitle } from './parts.js';
import { navigate } from '../router.js';
import { sfx } from '../game/sound.js';
import { confetti } from '../ui/confetti.js';
import { LEVELS, makeLevel, starsFor, flagSVG, shuffle } from '../game/lang-data.js';

const KEY = 'quickzy.lang';
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return Array.isArray(v.stars) ? v.stars : []; } catch { return []; } };
const save = (stars) => { try { localStorage.setItem(KEY, JSON.stringify({ stars })); } catch { /* private mode */ } };
/** Back to the offline app when played there, otherwise the home page. */
const home = () => (location.pathname.startsWith('/app') ? '/app' : '/');
export const unlocked = (stars, i) => i === 0 || (stars[i - 1] || 0) > 0;

const flagEl = (code, cls = '') => h('span', { class: `lg-flag ${cls}`, html: flagSVG(code) });
/** A word, a flag, or a few letters, shown big. */
const showEl = (show) => {
  if (!show) return null;
  if (show.flag) return flagEl(show.flag, 'is-big');
  return h('div', { class: 'lg-word' }, h('b', {}, show.word), show.latin ? h('small', {}, `(${show.latin.toLowerCase()})`) : null);
};
const cardFace = (x) => (typeof x === 'object' ? flagEl(x.flag) : h('span', {}, x));

/** Say a word out loud, when the device has a voice for that language. */
function speakBtn(say) {
  if (!say || typeof speechSynthesis === 'undefined') return null;
  const [text, lang] = say;
  return h('button', { class: 'lg-say', type: 'button', title: 'Listen', 'aria-label': 'Listen',
    onclick: () => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 0.85; speechSynthesis.speak(u); } catch { /* no voice */ } } }, icon('volume', { size: 20 }));
}

export default function Languages() {
  pageTitle('Languages of the World');
  const root = h('div', { class: 'lg' });
  let timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  /* ------------------------------------------------------------ the map */
  function map() {
    clear();
    const stars = load();
    const total = stars.reduce((a, b) => a + (b || 0), 0);
    fill(root,
      h('header', { class: 'lg-bar' },
        h('a', { class: 'lg-back', href: home(), onclick: (e) => { e.preventDefault(); navigate(home()); } }, icon('arrowLeft', { size: 18 }), 'Quickzy'),
        h('span', { class: 'lg-total' }, icon('star', { size: 16 }), ' ', h('b', {}, String(total)), ` / ${LEVELS.length * 3}`)),
      h('section', { class: 'lg-hero' },
        h('div', { class: 'lg-hero-flags', 'aria-hidden': 'true' }, ...['fr', 'jp', 'kg', 'br', 'in', 'kr', 'de', 'es'].map((c) => flagEl(c))),
        h('h1', {}, 'Languages of the World'),
        h('p', {}, 'Say hello in 14 languages. 16 levels of quick games: match, flip, spell, sort and race the clock.')),
      h('ol', { class: 'lg-path' }, ...LEVELS.map((lv, i) => {
        const open = unlocked(stars, i); const got = stars[i] || 0;
        return h('li', { class: `lg-node${open ? '' : ' is-locked'}${got ? ' is-done' : ''}${open && !got ? ' is-next' : ''}`, style: { '--i': i } },
          h('button', { type: 'button', disabled: !open, onclick: () => { sfx('pick'); play(i); }, 'aria-label': `Level ${i + 1}: ${lv.title}${open ? '' : ' (locked)'}` },
            h('span', { class: 'lg-num' }, open ? String(i + 1) : icon('lock', { size: 18 })),
            h('span', { class: 'lg-node-text' }, h('b', {}, lv.title), h('small', {}, kindName(lv.kind))),
            h('span', { class: 'lg-stars', 'aria-label': `${got} stars` }, ...[1, 2, 3].map((k) => h('i', { class: k <= got ? 'is-on' : '' }, icon('star', { size: 22, cls: k <= got ? 'is-fill' : '' }))))));
      })));
  }

  /* ---------------------------------------------------------- one level */
  function play(i) {
    clear();
    const lv = LEVELS[i];
    const rounds = makeLevel(i);
    let r = 0; let mistakes = 0;
    const dots = h('div', { class: 'lg-dots' });
    const stage = h('div', { class: 'lg-stage' });
    const drawDots = () => fill(dots, ...rounds.map((_, k) => h('i', { class: k < r ? 'is-done' : k === r ? 'is-on' : '' })));
    fill(root,
      h('header', { class: 'lg-bar' },
        h('button', { class: 'lg-back', type: 'button', onclick: map }, icon('close', { size: 18 }), 'Levels'),
        h('div', { class: 'lg-bar-mid' }, h('small', {}, `Level ${i + 1}`), h('b', {}, lv.title)),
        rounds.length > 1 ? dots : h('span')),
      h('p', { class: 'lg-how' }, lv.how),
      stage);
    const miss = () => { mistakes += 1; sfx('wrong'); };
    const next = () => { r += 1; drawDots(); if (r >= rounds.length) done(i, { mistakes }); else round(); };
    const round = () => {
      const q = rounds[r];
      const run = { pick, match, memory, build, sort, speed }[q.kind];
      run(stage, q, { miss, next, later, finish: (res) => done(i, res) });
    };
    drawDots();
    round();
  }

  /* ------------------------------------------------------------ the end */
  function done(i, res) {
    clear();
    const stars = load();
    const got = starsFor(i, res);
    const best = Math.max(stars[i] || 0, got);
    stars[i] = best; save(stars);
    sfx(got ? 'win' : 'reveal');
    if (got === 3) confetti({ y: 0.4, count: 120, power: 900 });
    const last = i === LEVELS.length - 1;
    fill(root, h('div', { class: 'lg-end' },
      h('div', { class: 'lg-end-stars' }, ...[1, 2, 3].map((k) => h('i', { class: k <= got ? 'is-on' : '', style: { '--k': k } }, icon('star', { size: 22, cls: k <= got ? 'is-fill' : '' })))),
      h('h1', {}, got === 3 ? 'Perfect score' : got ? 'Level complete' : 'Not passed yet'),
      h('p', {}, res.score !== undefined ? `You got ${res.score} right. ${got < 3 ? `${LEVELS[i].target[Math.min(2, got)]} for ${got + 1} star${got ? 's' : ''}.` : ''}` : res.mistakes ? `${res.mistakes} mistake${res.mistakes === 1 ? '' : 's'}. ${got < 3 ? 'No mistakes for three stars.' : ''}` : 'No mistakes at all!'),
      h('div', { class: 'lg-end-btns' },
        h('button', { class: 'btn btn-lg', onclick: () => play(i) }, icon('shuffle', { size: 18 }), 'Play again'),
        got && !last ? h('button', { class: 'btn btn-main btn-lg', onclick: () => play(i + 1) }, 'Next level', icon('arrowRight', { size: 18 })) : null,
        h('button', { class: 'btn btn-ghost btn-lg', onclick: map }, 'All levels'))));
  }

  map();
  return { el: root, destroy: clear };
}

const kindName = (k) => ({ pick: 'Quick choice', match: 'Match pairs', memory: 'Memory cards', build: 'Spell it', sort: 'Sort it', speed: 'Speed round' }[k]);

/* ============================================================ activities */

/** Four answers; a wrong tap shows the right one. */
function pick(stage, q, { miss, next, later }, onAnswer) {
  let locked = false;
  const btns = q.choices.map((c, k) => h('button', { type: 'button', class: 'lg-choice', onclick: () => {
    if (locked) return;
    locked = true;
    const ok = k === q.answer;
    btns[q.answer].classList.add('is-right');
    if (ok) sfx('right'); else { btns[k].classList.add('is-wrong'); miss(); }
    if (onAnswer) onAnswer(ok);
    later(next, ok ? 650 : 1500);
  } }, c));
  fill(stage, h('div', { class: 'lg-card lg-pick' },
    h('p', { class: 'lg-prompt' }, q.prompt),
    h('div', { class: 'lg-show' }, showEl(q.show), speakBtn(q.say)),
    h('div', { class: 'lg-choices' }, ...btns)));
}

/** Two columns: tap one on the left, then its partner on the right. */
function match(stage, q, { miss, next, later }) {
  const left = q.pairs.map((p, k) => ({ k, face: p[0] }));
  const right = shuffle(q.pairs.map((p, k) => ({ k, face: p[1] })));
  let sel = null; let left2 = q.pairs.length;
  const mk = (side, item) => h('button', { type: 'button', class: 'lg-tile', 'data-k': item.k, onclick: (e) => tap(side, item, e.currentTarget) }, cardFace(item.face));
  const L = h('div', { class: 'lg-col' }, ...left.map((x) => mk('l', x)));
  const R = h('div', { class: 'lg-col' }, ...right.map((x) => mk('r', x)));
  function tap(side, item, el) {
    if (el.classList.contains('is-done')) return;
    if (!sel || sel.side === side) {
      if (sel) sel.el.classList.remove('is-sel');
      sel = { side, item, el }; el.classList.add('is-sel'); sfx('tap');
      return;
    }
    const a = sel; sel = null; a.el.classList.remove('is-sel');
    if (a.item.k === item.k) {
      a.el.classList.add('is-done'); el.classList.add('is-done'); sfx('right');
      left2 -= 1; if (!left2) later(next, 600);
    } else {
      a.el.classList.add('is-wrong'); el.classList.add('is-wrong'); miss();
      later(() => { a.el.classList.remove('is-wrong'); el.classList.remove('is-wrong'); }, 500);
    }
  }
  fill(stage, h('div', { class: 'lg-card' }, h('div', { class: 'lg-match' }, L, R)));
}

/** Cards face down: find the pairs. A few misses are free (you have to look first). */
function memory(stage, q, { miss, next, later }) {
  const cards = shuffle(q.pairs.flatMap((p, k) => [{ k, face: p[0] }, { k, face: p[1] }]));
  let open = []; let found = 0; let misses = 0; let busy = false;
  const grid = h('div', { class: 'lg-memory' }, ...cards.map((c) => {
    const el = h('button', { type: 'button', class: 'lg-mcard', 'aria-label': 'Card' },
      h('span', { class: 'lg-mback' }, '?'), h('span', { class: 'lg-mfront' }, cardFace(c.face)));
    el.addEventListener('click', () => {
      if (busy || el.classList.contains('is-up')) return;
      el.classList.add('is-up'); sfx('tap');
      open.push({ c, el });
      if (open.length < 2) return;
      const [a, b] = open; open = [];
      if (a.c.k === b.c.k) {
        a.el.classList.add('is-done'); b.el.classList.add('is-done'); sfx('right'); found += 1;
        if (found === q.pairs.length) later(next, 700);
      } else {
        busy = true; misses += 1;
        // the first misses are part of the game; after as many as there are pairs, they count
        if (misses > q.pairs.length) miss(); else sfx('bump');
        later(() => { a.el.classList.remove('is-up'); b.el.classList.remove('is-up'); busy = false; }, 850);
      }
    });
    return el;
  }));
  fill(stage, h('div', { class: 'lg-card' }, grid));
}

/** Tap letters in order to spell the word. */
function build(stage, q, { miss, next, later }) {
  let at = 0;
  const slots = q.word.split('').map(() => h('i', { class: 'lg-slot' }));
  const tiles = q.tiles.map((ch) => h('button', { type: 'button', class: 'lg-letter', onclick: (e) => {
    const el = e.currentTarget;
    if (el.disabled) return;
    if (ch === q.word[at]) {
      el.disabled = true; slots[at].textContent = ch; slots[at].classList.add('is-on'); at += 1; sfx('tap');
      if (at === q.word.length) { sfx('right'); wordEl.classList.add('is-done'); later(next, 900); }
    } else { el.classList.add('is-wrong'); miss(); later(() => el.classList.remove('is-wrong'), 400); }
  } }, ch));
  const wordEl = h('div', { class: 'lg-slots' }, ...slots);
  fill(stage, h('div', { class: 'lg-card lg-build' },
    h('div', { class: 'lg-show' }, flagEl(q.flag), h('div', { class: 'lg-word' }, h('b', {}, q.native), h('small', {}, q.prompt)), speakBtn(q.say)),
    wordEl,
    h('div', { class: 'lg-letters' }, ...tiles)));
}

/** One word at a time: tap the box it belongs in. */
function sort(stage, q, { miss, next, later }) {
  let k = 0;
  const word = h('div', { class: 'lg-sort-word' });
  const counts = q.boxes.map(() => 0);
  const boxes = q.boxes.map((name, b) => h('button', { type: 'button', class: 'lg-box', onclick: () => choose(b) }, h('b', {}, name), h('small', {}, '0')));
  const left = h('small', { class: 'lg-sort-left' });
  const show = () => { const it = q.items[k]; fill(word, h('b', {}, it.text)); word.className = 'lg-sort-word is-in'; fill(left, `${q.items.length - k} to go`); };
  let busy = false;
  function choose(b) {
    if (busy) return;
    const it = q.items[k];
    busy = true;
    if (b === it.box) { sfx('right'); word.className = 'lg-sort-word is-out'; counts[b] += 1; boxes[b].querySelector('small').textContent = String(counts[b]); boxes[b].classList.add('is-pop'); later(() => boxes[b].classList.remove('is-pop'), 300); }
    else { miss(); boxes[it.box].classList.add('is-right'); fill(word, h('b', {}, it.text), h('small', {}, `${it.lang}: ${q.boxes[it.box]}`)); word.className = 'lg-sort-word is-wrong'; }
    later(() => { boxes.forEach((x) => x.classList.remove('is-right')); busy = false; k += 1; if (k >= q.items.length) next(); else show(); }, b === it.box ? 380 : 1400);
  }
  fill(stage, h('div', { class: 'lg-card lg-sort' }, left, word, h('div', { class: `lg-boxes is-${q.boxes.length}` }, ...boxes)));
  show();
}

/** As many right as you can before the clock runs out. */
function speed(stage, q, { later, finish }) {
  let score = 0; let left = q.seconds;
  const scoreEl = h('b', {}, '0'); const clock = h('b', {}, String(left)); const bar = h('i');
  const box = h('div');
  const head = h('div', { class: 'lg-speed-head' },
    h('span', {}, icon('check', { size: 16 }), ' ', scoreEl), h('div', { class: 'lg-speed-bar' }, bar), h('span', {}, icon('clock', { size: 16 }), ' ', clock));
  fill(stage, h('div', { class: 'lg-speed' }, head, box));
  let over = false;
  const ask = () => {
    if (over) return;
    pick(box, q.next(), { miss: () => {}, next: ask, later: (fn, ms) => later(fn, Math.min(ms, 700)) },
      (ok) => { if (ok) { score += 1; scoreEl.textContent = String(score); } });
  };
  const tick = () => {
    left -= 1; clock.textContent = String(Math.max(0, left));
    bar.style.transform = `scaleX(${Math.max(0, left) / q.seconds})`;
    if (left <= 5 && left > 0) sfx('tick');
    if (left <= 0) { over = true; finish({ score }); return; }
    later(tick, 1000);
  };
  ask();
  later(tick, 1000);
}
