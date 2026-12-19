// pizza.js — Pizza Party: answer right for ingredients, then make the pizzas
// your hungry customers ask for before they run out of patience. Serve fast
// for a tip, serve in a row for a combo. Score = money earned.
//
// Every pizza goes in the oven first, and there is one oven. Watch it bake
// and take it out at the right moment: PERFECT pays a bonus, too early or
// too late is soggy or burnt and pays less (and breaks your combo). Leave it
// in too long and it burns to a crisp on its own.
//
// The host keeps every kitchen (stock, orders, timers), so nothing can be
// faked from a player's phone: a player only says "serve customer 2".

import { h, fill } from '../../ui/dom.js';
import { blook, preloadBlooks } from '../../ui/blooks.js';
import { sfx } from '../sound.js';
import { icon } from '../../ui/icons.js';

// [name, picture]
export const INGREDIENTS = [
  ['Tomato sauce', '\u{1F345}'], ['Cheese', '\u{1F9C0}'], ['Mushroom', '\u{1F344}'], ['Pepper', '\u{1FAD1}'],
  ['Pineapple', '\u{1F34D}'], ['Chilli', '\u{1F336}️'], ['Olive', '\u{1FAD2}'],
];
const CUSTOMERS = ['fox', 'unicorn', 'panda', 'robot', 'owl', 'dragon', 'cupcake', 'astronaut', 'cat', 'dog'];
const SLOTS = 3;
const PER_ANSWER = 3;
export const BAKE = 5000;                // ms for a pizza to be just right
/** How a pizza came out, from how long it baked (k = time / BAKE). */
export const bakeOf = (k) => (k < 0.65 ? 'raw' : k < 0.85 ? 'good' : k <= 1.15 ? 'perfect' : k <= 1.4 ? 'good' : 'burnt');
export const BURN_AT = 1.6;              // left this long, it comes out burnt by itself
const BAKE_PAY = { perfect: 1.25, good: 1, raw: 0.5, burnt: 0.4 };

/** How long a customer waits: shorter as you get better (45 s down to 26 s). */
export const patienceFor = (served) => Math.max(26000, 45000 - served * 1500);

/** A new order: sauce and cheese, plus toppings (more as the game goes on). */
export function makeOrder(served, now, rnd = Math.random) {
  const extra = served < 2 ? 1 : served < 6 ? 1 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2);
  const tops = [2, 3, 4, 5, 6].sort(() => rnd() - 0.5).slice(0, extra);
  return { need: [0, 1, ...tops], at: now, until: now + patienceFor(served), who: CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)] };
}

/** Money for one pizza: bigger pizzas pay more, fast service tips, combos add up. */
export function payFor(order, now, combo, bake = 'good') {
  const base = Math.round((30 + order.need.length * 12) * (BAKE_PAY[bake] || 1));
  const left = (order.until - now) / (order.until - order.at);
  const tip = bake === 'raw' || bake === 'burnt' ? 0 : left > 0.6 ? 25 : left > 0.3 ? 10 : 0;
  const c = bake === 'raw' || bake === 'burnt' ? 0 : Math.min(50, combo * 10);
  return { base, tip, combo: c, bake, total: base + tip + c };
}

/* ================================================================== host */

export function createHost({ players, dirty }) {
  const send = (p, ev) => {
    const e = p.extra;
    p.meExtra = { ...(p.meExtra || {}), z: { s: e.stock.slice(), o: e.orders.map((o) => ({ n: o.need, a: o.at, u: o.until, w: o.who })), v: e.served, c: e.combo, ov: e.oven ? { s: e.oven.slot, t: e.oven.t } : null, ...(ev ? { ev: { ...ev, n: ++e.seq } } : { ev: e.lastEv || null }) } };
    if (ev) e.lastEv = p.meExtra.z.ev;
    dirty.add(p.uid);
  };
  const summary = (p) => { p.extra.summary = `${p.extra.served} pizza${p.extra.served === 1 ? '' : 's'} served`; };
  let now = Date.now();
  const takeOut = (p, t) => {
    const e = p.extra; const ov = e.oven;
    e.oven = null;
    const o = e.orders[ov.slot];
    o.until = t + ov.left;
    const bake = bakeOf((t - ov.t) / BAKE);
    const pay = payFor(o, t, e.combo, bake);
    e.combo = bake === 'raw' || bake === 'burnt' ? 0 : e.combo + 1;
    e.served += 1;
    p.score += pay.total;
    e.orders[ov.slot] = makeOrder(e.served, t + 1500);
    summary(p);
    send(p, { k: 'served', slot: ov.slot, ...pay });
  };
  return {
    join(p) {
      if (p.extra.stock) return;
      Object.assign(p.extra, { stock: INGREDIENTS.map(() => 0), orders: [], served: 0, combo: 0, seq: 0, lastEv: null, oven: null });
      for (let i = 0; i < SLOTS; i++) p.extra.orders.push(makeOrder(0, now + i * 4000));
      summary(p);
      send(p);
    },
    grant(p, ok) {
      if (!ok) return 0;
      const e = p.extra;
      // what is still missing for the easiest order comes first, then the rest
      const missing = [];
      for (const o of [...e.orders].sort((a, b) => a.need.length - b.need.length)) {
        const have = e.stock.slice();
        for (const i of o.need) { if (have[i] > 0) have[i] -= 1; else missing.push(i); }
      }
      for (let k = 0; k < PER_ANSWER; k++) {
        const i = missing.length && Math.random() < 0.8 ? missing.shift() : Math.floor(Math.random() * INGREDIENTS.length);
        e.stock[i] = Math.min(9, e.stock[i] + 1);
      }
      send(p);
      return PER_ANSWER;
    },
    act(p, a) {
      const e = p.extra;
      if (a.k === 'o') { if (e.oven) takeOut(p, now); return; }      // take it out of the oven
      const slot = Number(a.a);
      if (a.k !== 's' || !Number.isInteger(slot) || !e.orders[slot] || e.oven) return;
      const o = e.orders[slot];
      const need = INGREDIENTS.map(() => 0);
      for (const i of o.need) need[i] += 1;
      if (need.some((n, i) => e.stock[i] < n)) return;
      need.forEach((n, i) => { e.stock[i] -= n; });
      // into the oven; the customer waits for it without losing patience
      e.oven = { slot, t: now, left: o.until - now };
      o.until = Infinity;
      send(p, { k: 'oven', slot });
    },
    tick(t) {
      now = t;
      for (const p of players.values()) {
        const e = p.extra;
        if (!e.orders) continue;
        if (e.oven && (t - e.oven.t) / BAKE >= BURN_AT) takeOut(p, t);
        let left = false;
        e.orders.forEach((o, slot) => {
          if (t > o.until) { e.orders[slot] = makeOrder(e.served, t + 1500); e.combo = 0; left = slot; }
        });
        if (left !== false) send(p, { k: 'left', slot: left });
      }
    },
  };
}

/* ================================================================ player */

export function mountPlayer(game) {
  const { stage, uid, live, P } = game;
  let z = { s: INGREDIENTS.map(() => 0), o: [], v: 0, c: 0, ov: null };
  let lastEv = 0;
  game.grantText = (g) => `+${g} ingredients`;
  preloadBlooks(CUSTOMERS);

  const servedEl = h('b', {});
  const comboEl = h('span', { class: 'pz-combo' });
  const counter = h('div', { class: 'pz-orders' });
  const pantry = h('div', { class: 'pz-pantry' });
  const answer = h('button', { class: 'cf-answer pz-answer' }, h('span', {}, '\u{1F345}'), 'Answer for ingredients');
  const oven = h('div', { class: 'pz-oven', 'aria-hidden': 'true' });
  // the oven: one pizza at a time; take it out in the gold zone
  const ovenFill = h('i', { class: 'pz-bake-fill' });
  const ovenPie = h('span', { class: 'pz-bake-pie' }, '\u{1F355}');
  const ovenLabel = h('small', {}, 'The oven is empty');
  const takeBtn = h('button', { class: 'pz-take', disabled: true }, 'Take it out!');
  const ovenBox = h('div', { class: 'pz-bake' },
    h('div', { class: 'pz-bake-door' }, ovenPie, h('span', { class: 'pz-bake-fire' }, icon('flame', { size: 26 }))),
    h('div', { class: 'grow' },
      h('div', { class: 'pz-bake-bar' }, h('span', { class: 'pz-zone is-good' }), h('span', { class: 'pz-zone is-perfect' }), h('span', { class: 'pz-zone is-good2' }), ovenFill),
      ovenLabel),
    takeBtn);
  takeBtn.addEventListener('click', () => { takeBtn.disabled = true; game.sendAct({ k: 'o' }); sfx('pick'); });
  stage.append(h('div', { class: 'pz-root' },
    h('div', { class: 'pz-top' },
      h('div', { class: 'pz-sign' }, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), h('span', {}, '\u{1F355}'), 'Pizza Party'),
      h('div', { class: 'pz-stat' }, h('small', {}, 'Pizzas served'), servedEl, comboEl)),
    ovenBox, counter, answer,
    h('div', { class: 'pz-pantry-wrap' }, h('small', {}, 'Your kitchen'), pantry),
    oven));

  // one card per counter slot, rebuilt only when that customer changes; a
  // customer who is already there never plays the "arrive" bounce again
  const bars = new Map();
  const slotEls = [0, 1, 2].map(() => h('div', { class: 'pz-order is-empty' }));
  const slotKeys = ['', '', ''];
  const slotWho = ['', '', ''];
  fill(counter, ...slotEls);
  const slotCard = (slot) => {
    const o = z.o[slot];
    if (!o) return h('div', { class: 'pz-order is-empty' });
    const need = INGREDIENTS.map(() => 0);
    for (const i of o.n) need[i] += 1;
    const ready = need.every((n, i) => (z.s[i] || 0) >= n);
    const bar = h('i');
    bars.set(slot, [bar, o]);
    const inOven = z.ov && z.ov.s === slot;
    const busyOven = Boolean(z.ov);
    const serve = h('button', { class: `pz-serve${ready && !busyOven ? ' is-ready' : ''}${inOven ? ' is-baking' : ''}`, disabled: !ready || busyOven },
      inOven ? 'In the oven…' : ready ? (busyOven ? 'Oven busy' : 'Bake \u{1F355}') : 'Need more');
    serve.addEventListener('click', () => {
      serve.disabled = true;
      game.sendAct({ k: 's', a: slot });
      sfx('pick');
    });
    const who = `${o.w}:${o.a}`;
    const fresh = who !== slotWho[slot];
    slotWho[slot] = who;
    return h('div', { class: `pz-order${ready ? ' is-ready' : ''}${fresh ? '' : ' is-staying'}`, 'data-slot': slot },
      h('div', { class: 'pz-who' }, blook(o.w, 58)),
      h('div', { class: 'pz-bubble' }, ...o.n.map((i, k) => {
        const enough = (z.s[i] || 0) >= o.n.slice(0, k + 1).filter((x) => x === i).length;
        return h('span', { class: enough ? 'is-have' : '' }, INGREDIENTS[i][1]);
      })),
      h('div', { class: 'pz-patience' }, bar),
      serve);
  };
  const drawOrders = () => {
    for (const slot of [0, 1, 2]) {
      const o = z.o[slot];
      const key = JSON.stringify(o ? [o.w, o.n, o.a, Number.isFinite(o.u) ? o.u : 0, o.n.map((i) => z.s[i] || 0), z.ov ? z.ov.s : -1] : null);
      if (key === slotKeys[slot]) continue;
      slotKeys[slot] = key;
      if (!o) { bars.delete(slot); slotWho[slot] = ''; }
      const el = slotCard(slot);
      slotEls[slot].replaceWith(el);
      slotEls[slot] = el;
    }
    tickBars();
  };
  const drawPantry = () => fill(pantry, ...INGREDIENTS.map(([name, pic], i) => h('div', { class: `pz-ing${z.s[i] ? '' : ' is-out'}`, title: name },
    h('span', {}, pic), h('b', {}, String(z.s[i] || 0)))));
  // Updates arrive several times a second; rebuilding the customers each time
  // restarted their pictures and animations and made them stutter. Only redraw
  // what really changed.
  let lastPantry = '';
  const draw = () => {
    servedEl.textContent = String(z.v || 0);
    comboEl.textContent = z.c > 1 ? `Combo ×${z.c}` : '';
    drawOrders();
    const pantryKey = JSON.stringify(z.s);
    if (pantryKey !== lastPantry) { lastPantry = pantryKey; drawPantry(); }
  };
  // patience bars, smooth between the host's updates
  function tickBars() {
    const t = live.now();
    for (const [bar, o] of bars.values()) {
      const left = Math.max(0, Math.min(1, (o.u - t) / (o.u - o.a)));
      bar.style.width = `${left * 100}%`;
      if (!Number.isFinite(o.u)) { bar.style.width = '100%'; bar.style.background = '#12c9a6'; continue; }
      bar.style.background = left > 0.6 ? '#12c9a6' : left > 0.3 ? '#ffb21f' : '#ff4772';
      bar.parentElement.parentElement.classList.toggle('is-hurry', left < 0.3);
    }
  }
  const tickOven = () => {
    const ov = z.ov;
    ovenBox.classList.toggle('is-on', Boolean(ov));
    if (!ov) { ovenFill.style.width = '0%'; ovenLabel.textContent = 'The oven is empty: bake a pizza when an order is ready'; takeBtn.disabled = true; ovenBox.dataset.bake = ''; return; }
    const k = (live.now() - ov.t) / BAKE;
    const b = bakeOf(k);
    ovenFill.style.width = `${Math.min(100, (k / BURN_AT) * 100)}%`;
    ovenBox.dataset.bake = b;
    ovenLabel.textContent = b === 'raw' ? 'Baking… not yet!' : b === 'perfect' ? 'PERFECT! Take it out now!' : b === 'burnt' ? 'It is burning!' : k < 1 ? 'Nearly…' : 'Hurry, it is getting dark!';
    takeBtn.disabled = false;
  };
  const timer = setInterval(() => { tickBars(); tickOven(); }, 100);
  draw();

  answer.addEventListener('click', async () => {
    answer.disabled = true;
    await game.ask({ title: 'Answer right for 3 ingredients' });
    answer.disabled = false;
  });

  const bake = (pay) => {
    const pie = h('div', { class: `pz-pie is-${pay.bake || 'good'}` }, '\u{1F355}', h('b', {}, `+$${pay.total}`), pay.bake === 'perfect' ? h('small', {}, 'Perfect!') : pay.tip ? h('small', {}, `Tip $${pay.tip}!`) : null);
    oven.append(pie);
    setTimeout(() => pie.remove(), 1600);
  };
  const off = live.on(P(`me/${uid}`), (m) => {
    if (!m || !m.z) return;
    z = { s: m.z.s || [], o: (m.z.o || []).map((o) => ({ ...o, u: o.u === null || o.u === undefined ? Infinity : o.u })), v: m.z.v || 0, c: m.z.c || 0, ov: m.z.ov || null };
    const ev = m.z.ev;
    if (ev && ev.n !== lastEv) {
      lastEv = ev.n;
      if (ev.k === 'oven') sfx('land');
      if (ev.k === 'served') {
        const bad = ev.bake === 'raw' || ev.bake === 'burnt';
        sfx(bad ? 'wrong' : ev.bake === 'perfect' || ev.tip ? 'win' : 'coin');
        bake(ev);
        game.flash(ev.bake === 'perfect' ? `PERFECT bake! +$${ev.total}` : ev.bake === 'burnt' ? `Burnt! Only +$${ev.total}` : ev.bake === 'raw' ? `Soggy! Only +$${ev.total}` : ev.combo ? `Combo! +$${ev.total}` : ev.tip ? `Fast service! +$${ev.total}` : `+$${ev.total}`, bad ? 'is-bad' : 'is-ok');
      }
      if (ev.k === 'left') { sfx('wrong'); game.flash('A customer got tired of waiting!', 'is-bad'); }
    }
    draw();
  });
  return () => { off(); clearInterval(timer); };
}

/* =========================================================== big screen */

export function mountScreen(el, { ref }) {
  const list = h('div', { class: 'th-board' });
  el.append(h('div', { class: 'th-screen pz-screen' }, h('h2', {}, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), '\u{1F355} Pizza Party \u{1F355}'), list));
  const timer = setInterval(() => {
    const top = ref.ranked().slice(0, 8);
    const max = Math.max(1, ...top.map((p) => p.score));
    fill(list, ...top.map((p, i) => h('div', { class: 'th-bar' },
      h('b', {}, String(i + 1)), blook(p.blook, 40), h('span', { class: 'grow' }, p.name),
      h('div', { class: 'th-bar-track' }, h('i', { style: { width: `${(p.score / max) * 100}%` } })),
      h('b', { class: 'th-gold' }, `${(p.extra && p.extra.served) || 0} \u{1F355}, $${p.score}`))));
  }, 500);
  return () => clearInterval(timer);
}
