// snowball.js — Snowball Fight: answer right for snowballs, build a snow
// fort, and throw at your rivals. A snowball knocks a wall off their fort;
// with no walls left it's a SPLAT. Every fourth right answer in a row gives
// a golden snowball that flies straight over any fort.
//
// Throwing takes aim: tap a rival and a marker swings across the aim bar;
// tap again to let go. Outside the green it MISSES (the snowball is gone),
// in the green it hits, and dead centre is a BULLSEYE: it knocks two walls
// off at once, or splats for extra points. Golden snowballs never miss.
// The host keeps every fort and snowball, so nothing can be faked.

import { h, fill } from '../../ui/dom.js';
import { blook, preloadBlooks } from '../../ui/blooks.js';
import { sfx } from '../sound.js';
import { icon } from '../../ui/icons.js';

export const MAX_WALLS = 5;
export const WALL_COST = 2;
export const PTS = { wall: 3, knock: 6, splat: 25, bull: 10 };
/** How long the aim marker takes to swing across and back (ms). */
export const SWING = 1100;
/** Where the marker is (0..1) after t ms of swinging: back and forth. */
export const swingAt = (t) => { const k = (t % SWING) / SWING; return k < 0.5 ? k * 2 : 2 - k * 2; };
/** How good a throw is from where the marker stopped: 0 miss, 1 hit, 2 bullseye. */
export const aimOf = (x) => { const d = Math.abs(x - 0.5); return d <= 0.06 ? 2 : d <= 0.2 ? 1 : 0; };

/* ================================================================== host */

export function createHost({ live, P, players, dirty }) {
  const feed = [];
  const log = (t) => { feed.unshift(t); feed.length = Math.min(feed.length, 6); };
  let seq = 0;
  const send = (p, ev) => {
    const e = p.extra;
    if (ev) seq += 1;
    p.meExtra = { ...(p.meExtra || {}), sb: { b: e.snow, g: e.gold, w: e.walls, x: e.splats }, ...(ev ? { ev: { ...ev, n: seq } } : {}) };
    e.summary = `${e.splats} splats, ${e.walls} walls`;
    dirty.add(p.uid);
  };
  return {
    join(p) {
      if (p.extra.snow === undefined) Object.assign(p.extra, { snow: 0, gold: 0, walls: 0, splats: 0, run: 0 });
      send(p);
    },
    grant(p, ok) {
      const e = p.extra;
      if (!ok) { e.run = 0; return 0; }
      e.run += 1;
      e.snow += 3;
      let g = 3;
      if (e.run % 4 === 0) { e.gold += 1; g = 'gold'; }
      send(p);
      return g;
    },
    act(p, a) {
      const e = p.extra;
      if (a.k === 'w') {                        // build a wall
        if (e.snow < WALL_COST || e.walls >= MAX_WALLS) return;
        e.snow -= WALL_COST; e.walls += 1; p.score += PTS.wall;
        send(p);
      } else if (a.k === 't' || a.k === 'tg') {  // throw at someone ('tg': golden)
        const o = typeof a.h === 'string' && players.get(a.h);
        if (!o || o === p) return;
        const golden = a.k === 'tg' && e.gold > 0;
        if (!golden && e.snow < 1) return;
        if (golden) e.gold -= 1; else e.snow -= 1;
        // how well it was aimed (golden snowballs always fly true)
        const q = golden ? 1 : [0, 1, 2].includes(a.q) ? a.q : 1;
        if (!q) { send(p, { k: 'miss', who: o.name, u: o.uid }); return; }
        if (!golden && o.extra.walls > 0) {
          const n = Math.min(o.extra.walls, q === 2 ? 2 : 1);
          o.extra.walls -= n;
          p.score += PTS.knock * n;
          send(p, { k: 'knock', who: o.name, u: o.uid, b: q === 2, w: n });
          send(o, { k: 'knocked', who: p.name, w: n });
        } else {
          p.score += PTS.splat + (q === 2 ? PTS.bull : 0); e.splats += 1;
          send(p, { k: 'splat', who: o.name, u: o.uid, g: golden, b: q === 2 });
          send(o, { k: 'splatted', who: p.name, g: golden });
          log(`${golden ? 'Golden: ' : ''}${p.name} splatted ${o.name}!`);
        }
      }
    },
    tick() {
      // everyone sees every fort, so they can pick who to throw at
      const forts = [...players.values()].sort((x, y) => y.score - x.score).slice(0, 16)
        .map((o) => [o.uid, o.name, o.blook || '', o.extra.walls || 0, o.score]);
      live.set(P('snap'), { feed, forts }).catch(() => {});
    },
  };
}

/* ================================================================ player */

const snowflakes = (n) => h('div', { class: 'sb-snow', 'aria-hidden': 'true' },
  ...Array.from({ length: n }, (_, i) => h('i', { style: { left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 1.7) % 9)}s`, animationDuration: `${6 + (i % 5)}s`, fontSize: `${8 + (i % 4) * 4}px` } }, '•')));

const fortBlocks = (w, cls = '') => h('span', { class: `sb-fort ${cls}` },
  ...Array.from({ length: MAX_WALLS }, (_, i) => h('i', { class: i < w ? 'is-on' : '' })));

export function mountPlayer(game) {
  const { stage, uid, live, P } = game;
  let s = { b: 0, g: 0, w: 0, x: 0 };
  let forts = [];
  let lastEv = 0;
  let useGold = false;
  game.grantText = (g) => (g === 'gold' ? '+3 snowballs and a golden snowball' : `+${g} snowballs`);

  const ballsEl = h('b');
  const goldEl = h('b');
  const myFort = h('div', { class: 'sb-me' });
  const hint = h('p', { class: 'sb-hint' });
  const targets = h('div', { class: 'sb-targets' });
  const answer = h('button', { class: 'cf-answer sb-answer' }, h('span', {}, icon('snow', { size: 22 })), 'Answer for snowballs');
  const build = h('button', { class: 'sb-build' }, 'Build a wall', h('small', {}, `${WALL_COST} snowballs`));
  const goldBtn = h('button', { class: 'sb-gold', hidden: true });
  const splatEl = h('div', { class: 'sb-splat', 'aria-hidden': 'true' });
  const root = h('div', { class: 'sb-root' }, snowflakes(26),
    h('h2', { class: 'sb-title' }, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), 'Snowball Fight'),
    h('div', { class: 'sb-stats' }, h('div', {}, h('small', {}, 'Snowballs'), ballsEl), h('div', {}, h('small', {}, 'Golden'), goldEl), myFort),
    hint, targets, h('div', { class: 'sb-actions' }, answer, build, goldBtn), splatEl);
  stage.append(root);

  const draw = () => {
    ballsEl.textContent = `Snowballs ${s.b}`;
    goldEl.textContent = `Golden ${s.g}`;
    fill(myFort, h('small', {}, 'Your fort'), fortBlocks(s.w, 'is-mine'));
    build.disabled = s.b < WALL_COST || s.w >= MAX_WALLS;
    build.firstChild.textContent = s.w >= MAX_WALLS ? 'Fort is full' : 'Build a wall';
    if (!s.g) useGold = false;
    goldBtn.hidden = !s.g;
    goldBtn.classList.toggle('is-on', useGold);
    goldBtn.textContent = useGold ? 'Golden snowball ready. Pick a target' : 'Use a golden snowball';
    const canThrow = s.b > 0 || (useGold && s.g > 0);
    hint.textContent = !s.b && !s.g ? 'Answer right to make snowballs!'
      : useGold ? 'A golden snowball flies over any fort. Who gets it?'
        : 'Tap a rival to aim, tap again to throw. Hit the middle for a bullseye.';
    if (aim) return;                                  // keep the swing steady while aiming
    const rivals = forts.filter((f) => f[0] !== uid);
    if (!rivals.length) { fill(targets, h('p', { class: 'sb-empty' }, 'Waiting for rivals…')); return; }
    fill(targets, ...rivals.map(([u, name, bl, w]) => {
      const b = h('button', { class: `sb-target${w ? '' : ' is-open'}`, disabled: !canThrow, 'data-u': u },
        blook(bl, 44), h('span', { class: 'sb-name' }, name), fortBlocks(w));
      b.addEventListener('click', () => (aim ? letGo() : startAim(b, u)));
      return b;
    }));
  };

  // aiming: the first tap on a rival starts the swing, the second lets go
  let aim = null;
  const aimBar = h('div', { class: 'sb-aim', hidden: true },
    h('small', {}, 'Tap to throw!'),
    h('div', { class: 'sb-aim-bar' }, h('span', { class: 'sb-aim-ok' }), h('span', { class: 'sb-aim-bull' }), h('i', { class: 'sb-aim-mark' })));
  const mark = aimBar.querySelector('.sb-aim-mark');
  const swing = () => {
    if (!aim) return;
    mark.style.left = `${swingAt(performance.now() - aim.t0) * 100}%`;
    aim.raf = requestAnimationFrame(swing);
  };
  const startAim = (el, u) => {
    const gold = useGold && s.g > 0;
    if (!gold && s.b < 1) return;
    if (gold) { throwAt(el, u, 1); return; }           // golden ones never miss
    aim = { el, u, t0: performance.now() };
    el.classList.add('is-aiming'); el.append(aimBar); aimBar.hidden = false;
    sfx('pick'); swing();
  };
  const letGo = () => {
    if (!aim) return;
    const { el, u, t0, raf } = aim; aim = null;
    cancelAnimationFrame(raf);
    const q = aimOf(swingAt(performance.now() - t0));
    aimBar.classList.remove('is-0', 'is-1', 'is-2'); aimBar.classList.add(`is-${q}`);
    setTimeout(() => { aimBar.hidden = true; aimBar.classList.remove('is-0', 'is-1', 'is-2'); el.classList.remove('is-aiming'); }, 450);
    throwAt(el, u, q);
  };

  const throwAt = (el, u, q = 1) => {
    const gold = useGold && s.g > 0;
    if (!gold && s.b < 1) return;
    if (gold) { s.g -= 1; useGold = false; } else s.b -= 1;
    game.sendAct({ k: gold ? 'tg' : 't', h: u, q: gold ? 1 : q });
    sfx('shoot');
    // the snowball flies from the bottom of the screen to the target
    const r = el.getBoundingClientRect(); const box = root.getBoundingClientRect();
    const ball = h('i', { class: `sb-ball${gold ? ' is-gold' : ''}` });
    root.append(ball);
    const x0 = box.width / 2; const y0 = box.height - 40;
    // a miss sails past, high and wide
    const x1 = r.left - box.left + r.width / 2 + (q ? 0 : (Math.random() < 0.5 ? -1 : 1) * r.width * 0.9); const y1 = r.top - box.top + r.height / 2 - (q ? 0 : 50);
    const mid = Math.min(y0, y1) - 90;
    const anim = ball.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(1.4)` },
      { transform: `translate(${(x0 + x1) / 2}px, ${mid}px) scale(1.1)`, offset: 0.5 },
      { transform: `translate(${x1}px, ${y1}px) scale(.8)` },
    ], { duration: 420, easing: 'ease-in' });
    anim.onfinish = () => { ball.remove(); if (!q) return; el.classList.remove('is-hit'); void el.offsetWidth; el.classList.add('is-hit'); };
    draw();
  };

  build.addEventListener('click', () => {
    if (s.b < WALL_COST || s.w >= MAX_WALLS) return;
    s.b -= WALL_COST; s.w += 1;
    game.sendAct({ k: 'w' }); sfx('land');
    draw();
  });
  goldBtn.addEventListener('click', () => { useGold = !useGold; sfx('pick'); draw(); });
  answer.addEventListener('click', async () => {
    answer.disabled = true;
    await game.ask({ title: 'Answer right for snowballs' });
    answer.disabled = false;
  });

  const offMe = live.on(P(`me/${uid}`), (m) => {
    if (m && m.sb) { s = { b: m.sb.b || 0, g: m.sb.g || 0, w: m.sb.w || 0, x: m.sb.x || 0 }; }
    const ev = m && m.ev;
    if (ev && ev.n !== lastEv) {
      lastEv = ev.n;
      if (ev.k === 'splat') { game.flash(`${ev.b ? 'Bullseye! ' : ev.g ? 'Golden! ' : ''}Splat! You got ${ev.who}! +${PTS.splat + (ev.b ? PTS.bull : 0)}`, 'is-ok'); sfx('boom'); }
      if (ev.k === 'knock') { game.flash(ev.w > 1 ? `Bullseye! Two walls off ${ev.who}'s fort! +${PTS.knock * ev.w}` : `Knocked a wall off ${ev.who}'s fort! +${PTS.knock}`, 'is-ok'); sfx('bump'); }
      if (ev.k === 'miss') { game.flash(`Missed ${ev.who}! Stop the marker in the green.`, 'is-bad'); sfx('wrong'); }
      if (ev.k === 'knocked') { game.flash(ev.w > 1 ? `${ev.who} knocked TWO walls off your fort!` : `${ev.who} hit your fort!`, 'is-bad'); sfx('bump'); }
      if (ev.k === 'splatted') {
        game.flash(`${ev.who} SPLATTED you! Build a wall!`, 'is-bad'); sfx('tagged');
        splatEl.classList.remove('is-on'); void splatEl.offsetWidth; splatEl.classList.add('is-on');
      }
    }
    draw();
  });
  const offSnap = live.on(P('snap'), (v) => {
    const next = (v && v.forts) || [];
    if (next.length !== forts.length) preloadBlooks(next.map((f) => f[2]));
    forts = next;
    draw();
  });
  draw();
  if (navigator.webdriver) window.__quickzySnow = { state: () => ({ ...s }), aiming: () => Boolean(aim) };
  return () => { if (aim) cancelAnimationFrame(aim.raf); offMe(); offSnap(); delete window.__quickzySnow; };
}

/* =========================================================== big screen */

export function mountScreen(el, { ref, live, P }) {
  const list = h('div', { class: 'th-board' });
  const feedEl = h('div', { class: 'th-feed' });
  let forts = new Map();
  el.append(h('div', { class: 'th-screen sb-screen' }, snowflakes(40),
    h('h2', {}, h('img', { class: 'game-logo', src: '/assets/icon.svg', alt: '' }), 'Snowball Fight'), list, feedEl));
  const off = live && P ? live.on(P('snap'), (v) => {
    forts = new Map(((v && v.forts) || []).map((f) => [f[0], f[3]]));
    fill(feedEl, ...((v && v.feed) || []).map((t) => h('p', {}, t)));
  }) : () => {};
  const timer = setInterval(() => {
    const top = ref.ranked().slice(0, 8);
    const max = Math.max(1, ...top.map((p) => p.score));
    fill(list, ...top.map((p, i) => h('div', { class: 'th-bar' },
      h('b', {}, String(i + 1)), blook(p.blook, 40), h('span', { class: 'grow' }, p.name),
      fortBlocks(forts.get(p.uid) || 0),
      h('div', { class: 'th-bar-track' }, h('i', { style: { width: `${(p.score / max) * 100}%` } })),
      h('b', { class: 'th-gold' }, `${p.score}`))));
  }, 500);
  return () => { clearInterval(timer); off(); };
}
