// candy.js — Candy Factory (Pro): answer right for cash, buy machines,
// and your factory makes candy every second. Score = candy made.
//
// Keep it running: now and then a machine JAMS and makes nothing until you
// tap it a few times to fix it. And every so often a SUGAR RUSH pours golden
// candy down the screen: tap as many as you can in 6 seconds for cash.
// The host runs the factory (prices, output, jams, rushes), so nothing can be faked.

import { h, fill } from '../../ui/dom.js';
import { blook } from '../../ui/blooks.js';
import { sfx } from '../sound.js';
import { icon } from '../../ui/icons.js';

// [name, emoji colour, base cost, candy per second]
export const MACHINES = [
  ['Lollipop press', '#ff4772', 10, 1],
  ['Gummy mould', '#12c9a6', 45, 5],
  ['Chocolate river', '#8a5a2b', 160, 18],
  ['Cotton cloud', '#a560ff', 500, 55],
  ['Rainbow rocket', '#ffcd1f', 1500, 170],
];
// what each machine makes, shown on the belt and its card
const ART = ['candy', 'cube', 'gem', 'drop', 'rocket'];   // icon names
const CANDY = ['candy', 'gem', 'cube', 'drop', 'sparkle'];

export const costOf = (i, owned) => Math.round(MACHINES[i][2] * 1.18 ** owned);
export const cashFor = (rate) => 12 + Math.round(rate * 4);
export const FIX_TAPS = 4;              // taps to clear a jam
export const CALM_MS = 20000;           // no jams for this long after the first machine
export const JAM_EVERY = 40;            // seconds, on average, between jams
export const RUSH = { every: [28, 42], ms: 6000, max: 10 };
/** Cash for one golden candy caught in a rush. */
export const rushCash = (rate) => 3 + Math.round(rate * 0.8);
/** Candy a second right now: a jammed machine type makes nothing. */
export const rateNow = (e) => (e.jam >= 0 ? e.rate - e.m[e.jam] * MACHINES[e.jam][3] : e.rate);

/* ================================================================== host */

export function createHost({ players, dirty, rnd = Math.random }) {
  const send = (p) => {
    const e = p.extra;
    p.meExtra = { ...(p.meExtra || {}), f: { c: Math.floor(e.cash), r: rateNow(e), m: e.m.slice(), j: e.jam, jt: e.jamTaps, ru: e.rushUntil, rl: e.rushLeft } };
    dirty.add(p.uid);
  };
  let last = 0;
  let now = 0;
  const nextRush = (t) => t + (RUSH.every[0] + rnd() * (RUSH.every[1] - RUSH.every[0])) * 1000;
  return {
    join(p) { if (!p.extra.m) { Object.assign(p.extra, { cash: 0, rate: 0, m: MACHINES.map(() => 0), jam: -1, jamTaps: 0, rushAt: 0, rushUntil: 0, rushLeft: 0, summary: '0 candy' }); send(p); } },
    grant(p, ok) {
      if (!ok) return 0;
      const g = cashFor(p.extra.rate);
      p.extra.cash += g;
      send(p);
      return g;
    },
    act(p, a) {
      const e = p.extra;
      if (a.k === 'f') {                        // a tap on the jammed machine
        if (e.jam < 0) return;
        e.jamTaps -= 1;
        if (e.jamTaps <= 0) { e.jam = -1; e.jamTaps = 0; }
        send(p); return;
      }
      if (a.k === 'g') {                        // caught a golden candy
        if (now > e.rushUntil || e.rushLeft <= 0) return;
        e.rushLeft -= 1; e.cash += rushCash(e.rate);
        send(p); return;
      }
      const i = Number(a.a);
      if (a.k !== 'b' || !Number.isInteger(i) || !MACHINES[i]) return;
      const cost = costOf(i, e.m[i]);
      if (e.cash < cost) return;
      if (!e.rate) e.calmUntil = now + CALM_MS;   // a calm start: no jam straight away
      e.cash -= cost; e.m[i] += 1; e.rate += MACHINES[i][3];
      send(p);
    },
    tick(t) {
      now = t;
      const secs = last ? Math.min(3, (t - last) / 1000) : 1;
      last = t;
      for (const p of players.values()) {
        const e = p.extra;
        if (!e.rate) continue;
        if (e.jam === undefined) Object.assign(e, { jam: -1, jamTaps: 0, rushAt: 0, rushUntil: 0, rushLeft: 0 });
        // a machine jams now and then (one at a time)
        if (e.jam < 0 && t >= (e.calmUntil || 0) && rnd() < secs / JAM_EVERY) {
          const owned = e.m.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
          e.jam = owned[Math.floor(rnd() * owned.length)]; e.jamTaps = FIX_TAPS;
          send(p);
        }
        // a sugar rush every half minute or so
        if (!e.rushAt) e.rushAt = nextRush(t);
        if (t >= e.rushAt) { e.rushUntil = t + RUSH.ms; e.rushLeft = RUSH.max; e.rushAt = nextRush(t + RUSH.ms); send(p); }
        const r = rateNow(e);
        p.score += Math.round(r * secs);
        e.summary = `${p.score} candy, ${r}/s`;
        dirty.add(p.uid);
      }
    },
  };
}

/* ================================================================ player */

export function mountPlayer(game) {
  const { stage, uid, live, P } = game;
  let f = { c: 0, r: 0, m: MACHINES.map(() => 0), j: -1, jt: 0, ru: 0, rl: 0 };
  let rushShown = 0;
  game.grantText = (g) => `+$${g}`;
  const cashEl = h('b', { class: 'cf-cash' });
  const rateEl = h('b', { class: 'cf-rate' });
  const hint = h('p', { class: 'cf-hint' });
  const shop = h('div', { class: 'cf-shop' });
  const belt = h('div', { class: 'cf-belt' });
  const answer = h('button', { class: 'cf-answer' }, h('span', {}, icon('coin', { size: 22 })), 'Answer for cash');
  const factory = h('div', { class: 'cf-factory' },
    h('div', { class: 'cf-roof' }, h('i'), h('i'), h('i')),
    h('div', { class: 'cf-sign' }, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), h('span', {}, icon('candy', { size: 22 })), 'Candy Factory'),
    h('div', { class: 'cf-stats' },
      h('div', {}, h('small', {}, 'Cash'), cashEl),
      h('div', {}, h('small', {}, 'Candy a second'), rateEl)),
    belt);
  stage.append(h('div', { class: 'cf-root' }, factory, answer, hint, shop));
  let shown = -1;
  const draw = () => {
    cashEl.textContent = `$${f.c.toLocaleString()}`;
    rateEl.textContent = `${f.r.toLocaleString()}`;
    fill(shop, ...MACHINES.map(([name, col, , per], i) => {
      const cost = costOf(i, f.m[i] || 0);
      const own = f.m[i] || 0;
      const can = f.c >= cost;
      if (f.j === i) {
        // jammed: tap it to fix
        const jb = h('button', { class: 'cf-machine is-jammed', style: { '--c': col } },
          h('span', { class: 'cf-icon' }, icon(ART[i], { size: 26 })), h('span', { class: 'cf-owned' }, `×${own}`),
          h('b', {}, 'JAMMED!'), h('small', {}, `Tap ${f.jt} more time${f.jt === 1 ? '' : 's'} to fix`),
          h('span', { class: 'cf-cost' }, 'Fix it'));
        jb.addEventListener('click', () => { game.sendAct({ k: 'f' }); sfx('bump'); f.jt = Math.max(0, f.jt - 1); jb.classList.remove('is-hit'); void jb.offsetWidth; jb.classList.add('is-hit'); jb.querySelector('small').textContent = f.jt ? `Tap ${f.jt} more time${f.jt === 1 ? '' : 's'} to fix` : 'Fixed!'; });
        return jb;
      }
      const b = h('button', { class: `cf-machine${can ? ' is-ready' : ''}${own ? ' is-owned' : ''}`, disabled: !can, style: { '--c': col } },
        h('span', { class: 'cf-icon' }, icon(ART[i], { size: 26 })),
        own ? h('span', { class: 'cf-owned' }, `×${own}`) : null,
        h('b', {}, name), h('small', {}, `+${per} candy a second`),
        h('span', { class: 'cf-cost' }, can ? 'Buy ' : '', `$${cost.toLocaleString()}`),
        h('span', { class: 'cf-bar' }, h('i', { style: { width: `${Math.min(100, (f.c / cost) * 100)}%` } })));
      b.addEventListener('click', () => { game.sendAct({ k: 'b', a: i }); sfx('coin'); b.classList.add('is-bought'); });
      return b;
    }));
    // what to save up for next
    const next = MACHINES.map((m, i) => [i, costOf(i, f.m[i] || 0)]).filter(([, c]) => c > f.c).sort((a, b) => a[1] - b[1])[0];
    hint.textContent = f.j >= 0 ? `Your ${MACHINES[f.j][0]} is jammed! Tap it to fix it.`
      : !f.r && !f.m.some(Boolean) ? 'Answer right for cash, then buy your first machine!'
      : next ? `Next: ${MACHINES[next[0]][0]} in $${(next[1] - f.c).toLocaleString()} more` : 'You can buy something now!';
    // candy on the belt: more machines, more candy (up to 10)
    const kinds = f.m.flatMap((n, i) => Array.from({ length: Math.min(n, 4) }, () => i));
    const n = Math.min(10, kinds.length);
    if (n !== shown) {
      shown = n;
      fill(belt, ...Array.from({ length: n }, (_, k) => h('i', { style: { animationDelay: `${-(k * 4.2) / Math.max(1, n)}s` } }, icon(CANDY[kinds[(k * 7) % kinds.length]], { size: 22 }))));
    }
    belt.classList.toggle('is-on', n > 0);
  };
  draw();
  answer.addEventListener('click', async () => {
    answer.disabled = true;
    await game.ask({ title: 'Answer right to earn cash' });
    answer.disabled = false;
  });
  // the sugar rush: golden candy falls; tap it before it lands
  const rushEl = h('div', { class: 'cf-rush', hidden: true });
  stage.append(rushEl);
  let rushTimer = 0;
  const startRush = (until) => {
    rushShown = until;
    const end = performance.now() + Math.max(0, until - live.now());
    let caught = 0;
    rushEl.hidden = false;
    fill(rushEl, h('div', { class: 'cf-rush-head' }, h('b', {}, 'SUGAR RUSH!'), h('small', {}, 'Tap the golden candy!')));
    sfx('win');
    clearInterval(rushTimer);
    rushTimer = setInterval(() => {
      if (performance.now() > end) { clearInterval(rushTimer); setTimeout(() => { rushEl.hidden = true; fill(rushEl); }, 900); if (caught) game.flash(`Caught ${caught} golden candy!`, 'is-ok'); return; }
      const c = h('button', { class: 'cf-gold', style: { left: `${6 + Math.random() * 82}%`, animationDuration: `${1.6 + Math.random() * 0.8}s` }, 'aria-label': 'Golden candy' }, icon('candy', { size: 40 }));
      c.addEventListener('pointerdown', () => { if (c.classList.contains('is-got')) return; c.classList.add('is-got'); caught += 1; game.sendAct({ k: 'g' }); sfx('coin'); setTimeout(() => c.remove(), 300); });
      c.addEventListener('animationend', () => c.remove());
      rushEl.append(c);
    }, 420);
  };
  const off = live.on(P(`me/${uid}`), (m) => {
    if (!m || !m.f) return;
    f = { c: m.f.c || 0, r: m.f.r || 0, m: m.f.m || [], j: m.f.j === undefined ? -1 : m.f.j, jt: m.f.jt || 0, ru: m.f.ru || 0, rl: m.f.rl || 0 };
    if (f.ru && f.ru !== rushShown && f.ru > live.now()) startRush(f.ru);
    draw();
  });
  if (navigator.webdriver) window.__quickzyCandy = { state: () => ({ ...f }) };
  return () => { off(); clearInterval(rushTimer); delete window.__quickzyCandy; };
}

/* =========================================================== big screen */

export function mountScreen(el, { ref }) {
  const list = h('div', { class: 'th-board' });
  el.append(h('div', { class: 'th-screen cf-screen' }, h('h2', {}, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), 'Candy Factory'), list));
  const timer = setInterval(() => {
    const top = ref.ranked().slice(0, 8);
    const max = Math.max(1, ...top.map((p) => p.score));
    fill(list, ...top.map((p, i) => h('div', { class: 'th-bar' },
      h('b', {}, String(i + 1)), blook(p.blook, 40), h('span', { class: 'grow' }, p.name),
      h('div', { class: 'th-bar-track' }, h('i', { style: { width: `${(p.score / max) * 100}%` } })),
      h('b', { class: 'th-gold' }, `${p.score} candy`))));
  }, 500);
  return () => clearInterval(timer);
}
