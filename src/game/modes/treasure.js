// treasure.js — Treasure Hunt (Pro): dig your island for buried treasure.
//
// Every right answer gives 2 digs. Each hole you dig shows a number: how many
// steps away the big treasure is (left, right, up, down). Work it out from
// the numbers and dig it up for a JACKPOT; then a new one is buried.
// Some holes also turn up a chest: gold, a multiplier, a chance to steal
// from a rival, a swap with someone richer, or a trap.
// The host buries the treasure and rolls every chest, so nobody can peek or
// cheat their luck. Score = gold.

import { h, fill } from '../../ui/dom.js';
import { blook, preloadBlooks } from '../../ui/blooks.js';
import { sfx } from '../sound.js';
import { icon } from '../../ui/icons.js';

const STEAL_SHARE = [0.1, 0.25];
export const SIZE = 6;                 // the island is SIZE × SIZE
export const DIGS = 2;                 // digs per right answer
export const LOOT = 0.3;               // chance a hole turns up a chest
/** Steps from one square to another (no diagonals). */
export const steps = (a, b) => Math.abs((a % SIZE) - (b % SIZE)) + Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));
/** The jackpot for the n-th treasure found: bigger each time. */
export const jackpotFor = (found, level) => 120 + found * 60 + level * 5;
/** Bury a treasure somewhere new. */
export const bury = (rnd = Math.random, not = -1) => { let t; do t = Math.floor(rnd() * SIZE * SIZE); while (t === not); return t; };

/** One chest, rolled by the host. `level` grows with right answers. */
export function rollChest(gold, level, rnd = Math.random) {
  const r = rnd();
  const base = 10 + level * 10;
  if (r < 0.40) return { k: 'gold', amt: Math.round(base * (0.6 + rnd() * 1.4)) };
  if (r < 0.52) return { k: 'x2', amt: Math.max(25, gold) };
  if (r < 0.57) return { k: 'x3', amt: Math.max(50, gold * 2) };
  if (r < 0.72) return { k: 'steal', amt: 0 };
  if (r < 0.77) return { k: 'swap', amt: 0 };
  if (r < 0.90) return { k: 'lose', amt: -Math.round(gold * 0.25) };
  return { k: 'none', amt: 0 };
}

export const CHEST_TEXT = {
  gold: ['coin', 'Gold!'], x2: ['star', 'DOUBLE!'], x3: ['star', 'TRIPLE!'], steal: ['bolt', 'Steal from a rival!'],
  swap: ['users', 'Swap with someone richer!'], lose: ['x', 'Trap! You lost gold'], none: ['x', 'Empty chest'],
};

/* ================================================================== host */

export function createHost({ live, P, players, dirty }) {
  const feed = [];
  const log = (t) => { feed.unshift(t); feed.length = Math.min(feed.length, 6); };
  let seq = 0;
  // what a player sees of their island: the holes dug (square, steps), digs left, treasures found
  const mapOf = (e) => ({ d: Object.entries(e.dug).map(([i, n]) => [Number(i), n]), c: e.ch, f: e.found });
  const tell = (p, ev) => { seq += 1; p.meExtra = { ...(p.meExtra || {}), tm: mapOf(p.extra), ...(ev ? { ev: { ...ev, n: seq } } : {}) }; dirty.add(p.uid); };
  return {
    join(p) {
      if (p.extra.ch === undefined) Object.assign(p.extra, { ch: 0, lv: 0, steal: 0, t: bury(), dug: {}, found: 0, summary: '0 gold' });
      tell(p);
    },
    grant(p, ok) { if (!ok) return 0; p.extra.ch += DIGS; p.extra.lv += 1; tell(p); return DIGS; },
    act(p, a) {
      const e = p.extra;
      if (a.k === 'd' || a.k === 'c') {        // dig a square
        const i = Number(a.a);
        if (e.ch <= 0 || e.steal || !Number.isInteger(i) || i < 0 || i >= SIZE * SIZE || e.dug[i] !== undefined) return;
        e.ch -= 1;
        if (i === e.t) {                       // the big one!
          const amt = jackpotFor(e.found, e.lv);
          p.score += amt; e.found += 1;
          e.t = bury(Math.random, i); e.dug = {};
          e.summary = `${p.score} gold`;
          log(`${p.name} dug up treasure #${e.found}!`);
          tell(p, { k: 'jackpot', amt, i });
          return;
        }
        e.dug[i] = steps(i, e.t);
        if (Math.random() >= LOOT) { tell(p, { k: 'clue', i, d: e.dug[i] }); return; }
        const c = rollChest(p.score, e.lv);
        if (c.k === 'steal' || c.k === 'swap') {
          const others = [...players.values()].filter((o) => o !== p && (c.k === 'steal' ? o.score > 0 : o.score > p.score));
          if (!others.length) { p.score += 20; tell(p, { k: 'gold', amt: 20, i }); return; }
          e.steal = c.k;
          tell(p, { k: c.k, i, pick: others.slice(0, 8).map((o) => [o.uid, o.name, o.blook, o.score]) });
          return;
        }
        p.score = Math.max(0, p.score + c.amt);
        e.summary = `${p.score} gold`;
        if (c.k === 'x3' || c.k === 'x2') log(`${p.name} got ${c.k === 'x3' ? 'TRIPLE' : 'DOUBLE'} gold!`);
        tell(p, { k: c.k, amt: c.amt, i });
      } else if (a.k === 't') {                // pick who to steal from / swap with
        const kind = e.steal;
        const o = typeof a.h === 'string' && players.get(a.h);
        if (!kind || !o || o === p) return;
        e.steal = 0;
        if (kind === 'steal') {
          const share = STEAL_SHARE[0] + Math.random() * (STEAL_SHARE[1] - STEAL_SHARE[0]);
          const amt = Math.max(1, Math.round(o.score * share));
          o.score = Math.max(0, o.score - amt); p.score += amt;
          tell(p, { k: 'stole', amt, who: o.name });
          tell(o, { k: 'robbed', amt, who: p.name });
          log(`${p.name} stole ${amt} gold from ${o.name}!`);
        } else {
          if (o.score <= p.score) { tell(p, { k: 'none', amt: 0 }); return; }
          [p.score, o.score] = [o.score, p.score];
          tell(p, { k: 'swapped', amt: p.score, who: o.name });
          tell(o, { k: 'swappedBy', amt: o.score, who: p.name });
          log(`${p.name} swapped gold with ${o.name}!`);
        }
        for (const x of [p, o]) { x.extra.summary = `${x.score} gold`; dirty.add(x.uid); }
      }
    },
    tick() {
      for (const p of players.values()) p.extra.summary = `${p.score} gold`;
      live.set(P('snap'), { feed }).catch(() => {});
    },
  };
}

/* ================================================================ player */

const PRIZE_ART = { gold: 'coin', x2: 'star', x3: 'sparkle', steal: 'mask', swap: 'refresh', lose: 'bomb', none: 'web', jackpot: 'crown' };
/** Hot (close) to cold (far): the colour of a hole's number. */
export const heat = (d) => (d <= 1 ? '#ff2e4d' : d <= 2 ? '#ff7a1a' : d <= 3 ? '#ffb21f' : d <= 5 ? '#4fb3ff' : '#2f6bff');

export function mountPlayer(game) {
  const { stage, uid, live, P } = game;
  let map = { d: [], c: 0, f: 0 };
  let lastEv = 0;
  let busy = false;
  const loot = new Map();                       // square → what a chest there held
  game.grantText = (g) => `+${g} digs`;
  const status = h('p', { class: 'th-status' });
  const digsEl = h('b');
  const foundEl = h('b');
  const grid = h('div', { class: 'th-map', style: { '--n': SIZE } });
  const answer = h('button', { class: 'cf-answer th-answer' }, h('span', {}, icon('pick', { size: 22 })), 'Answer for digs');
  const pick = h('div', { class: 'th-pick', hidden: true });
  const scene = h('div', { class: 'th-scene', 'aria-hidden': 'true' },
    h('span', { class: 'th-sun' }), h('span', { class: 'th-sea' }), h('span', { class: 'th-sand' }),
    h('span', { class: 'th-palm is-l' }, icon('tree', { size: 56 })), h('span', { class: 'th-palm is-r' }, icon('tree', { size: 56 })), h('span', { class: 'th-ship' }, icon('ship', { size: 40 })));
  stage.append(h('div', { class: 'th-root th-dig' }, scene,
    h('h2', { class: 'th-title' }, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), 'Treasure Hunt'),
    h('div', { class: 'th-hud' }, h('div', {}, h('small', {}, 'Digs'), digsEl), h('div', {}, h('small', {}, 'Treasures'), foundEl)),
    status, grid, pick, answer));

  const draw = () => {
    const dug = new Map(map.d);
    digsEl.textContent = `Digs ${map.c}`;
    foundEl.textContent = `Found ${map.f}`;
    status.textContent = busy ? 'Digging…'
      : !map.c ? 'Answer right for 2 digs.'
        : !dug.size ? 'Dig anywhere! Each hole tells you how many steps away the treasure is.'
          : 'The numbers are steps to the treasure (no diagonals). Find it!';
    answer.disabled = busy || game.asking;
    fill(grid, ...Array.from({ length: SIZE * SIZE }, (_, i) => {
      const d = dug.get(i);
      if (d !== undefined) {
        const l = loot.get(i);
        return h('span', { class: 'th-tile is-dug', style: { '--h': heat(d) }, title: `${d} steps away` },
          h('b', {}, String(d)), l ? h('i', { class: 'th-loot' }, PRIZE_ART[l] ? icon(PRIZE_ART[l], { size: 16 }) : '') : null);
      }
      const b = h('button', { class: 'th-tile', disabled: !map.c || busy, 'aria-label': `Dig row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}` });
      b.addEventListener('click', () => {
        if (!map.c || busy) return;
        busy = true; map.c -= 1;
        b.classList.add('is-digging'); sfx('land');
        game.sendAct({ k: 'd', a: i });
        // never stuck: if no answer comes back, the island unlocks again
        setTimeout(() => { if (busy && pick.hidden) { busy = false; draw(); } }, 4000);
        draw();
      });
      return b;
    }));
  };
  draw();

  answer.addEventListener('click', async () => {
    if (busy) return;
    answer.disabled = true;
    await game.ask({ title: 'Answer right for 2 digs' });
    draw();
  });

  const showPick = (ev) => {
    pick.hidden = false;
    fill(pick, h('b', {}, ev.k === 'steal' ? 'Who do you rob?' : 'Who do you swap with?'),
      h('div', { class: 'th-pick-list' }, ...ev.pick.map(([u, name, bl, sc]) => {
        const btn = h('button', { class: 'th-target' }, blook(bl, 40), h('span', {}, name), h('small', {}, `${sc} gold`));
        btn.addEventListener('click', () => { game.sendAct({ k: 't', h: u }); pick.hidden = true; busy = true; status.textContent = 'Sneaking in…'; });
        return btn;
      })));
    preloadBlooks(ev.pick.map((x) => x[2]));
  };

  const off = live.on(P(`me/${uid}`), (m) => {
    if (m && m.tm) map = { d: m.tm.d || [], c: m.tm.c || 0, f: m.tm.f || 0 };
    const ev = m && m.ev;
    if (!ev || ev.n === lastEv) { if (!busy) draw(); return; }
    lastEv = ev.n;
    if (ev.k === 'robbed') { game.flash(`${ev.who} stole ${ev.amt} gold from you!`, 'is-bad'); sfx('wrong'); draw(); return; }
    if (ev.k === 'swappedBy') { game.flash(`${ev.who} swapped gold with you!`, 'is-bad'); sfx('wrong'); draw(); return; }
    if (ev.k === 'stole') { busy = false; game.flash(`You stole ${ev.amt} gold from ${ev.who}!`, 'is-ok'); sfx('win'); draw(); return; }
    if (ev.k === 'swapped') { busy = false; game.flash(`Swapped! You now have ${ev.amt} gold`, 'is-ok'); sfx('win'); draw(); return; }
    busy = false;
    if (ev.k === 'jackpot') {
      loot.clear();
      game.flash(`Treasure! +${ev.amt} gold. A new one is buried…`, 'is-ok'); sfx('win');
      const boom = h('div', { class: 'th-jackpot', 'aria-hidden': 'true' }, h('span', {}, icon('crown', { size: 64 })), h('b', {}, `+${ev.amt}`));
      stage.append(boom); setTimeout(() => boom.remove(), 1800);
      draw(); return;
    }
    if (ev.k === 'clue') {
      sfx(ev.d <= 1 ? 'reveal' : 'pick');
      if (ev.d <= 1) game.flash('Red hot! It is right next to this hole.', 'is-ok');
      draw(); return;
    }
    if (Number.isInteger(ev.i)) loot.set(ev.i, ev.k);
    const [, text] = CHEST_TEXT[ev.k] || ['', ''];
    const good = ['gold', 'x2', 'x3', 'steal', 'swap'].includes(ev.k);
    game.flash(ev.k === 'gold' ? `A chest! +${ev.amt} gold` : `A chest! ${text}`, good ? 'is-ok' : 'is-bad');
    sfx(good ? (ev.k.startsWith('x') ? 'win' : 'coin') : 'wrong');
    if (ev.k === 'steal' || ev.k === 'swap') { busy = true; showPick(ev); }
    draw();
  });
  if (navigator.webdriver) window.__quickzyTreasure = { give: () => { map.c += 1; draw(); }, map: () => ({ ...map }) };
  return () => { off(); delete window.__quickzyTreasure; };
}

/* =========================================================== big screen */

export function mountScreen(el, { ref, live, P }) {
  const list = h('div', { class: 'th-board' });
  const feedEl = h('div', { class: 'th-feed' });
  el.append(h('div', { class: 'th-screen' }, h('h2', {}, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), 'Treasure Hunt'), list, feedEl));
  const off = live && P ? live.on(P('snap'), (s) => fill(feedEl, ...((s && s.feed) || []).map((t) => h('p', {}, t)))) : () => {};
  const timer = setInterval(() => {
    const top = ref.ranked().slice(0, 8);
    const max = Math.max(1, ...top.map((p) => p.score));
    fill(list, ...top.map((p, i) => h('div', { class: 'th-bar' },
      h('b', {}, String(i + 1)), blook(p.blook, 40), h('span', { class: 'grow' }, p.name),
      h('div', { class: 'th-bar-track' }, h('i', { style: { width: `${(p.score / max) * 100}%` } })),
      h('b', { class: 'th-gold' }, `${p.score}`))));
  }, 500);
  return () => { clearInterval(timer); off(); };
}
