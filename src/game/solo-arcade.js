// solo-arcade.js — every arcade game on your own, against computer players.
//
// It runs the very same game as a live one: the mode's own host (its rules
// and scoring) and its own player screen. Instead of the internet, a little
// message bus on this device carries everything between them, and this file
// marks the answers the way the referee does online. So it also works with
// no internet at all, in the Windows app.
//
// The computer players really play where the game allows it: they run and
// race (Robot Run, Sky Race), climb (Sky Climb), roam the arena and shoot
// (Laser Tag), build forts and throw (Snowball Fight), and answer questions
// for coal (Train Travel). In the games played on your own board (Treasure
// Hunt, Candy Factory, Pizza Party) they answer questions and keep pace with
// how well you did a few seconds ago, so beating them means getting better.

import { h, fill } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { blook } from '../ui/blooks.js';
import { check, points } from './questions.js';
import { createHarness } from './arcade/harness.js';
import { sfx, playMusic, stopMusic, setSoundTheme } from './sound.js';
import { celebrate } from '../ui/confetti.js';
import { modeOf } from './modes/index.js';

export const SOLO_MINUTES = 3;

// solo Laser Tag: how the computer players shoot at you. Gentle on purpose:
// no shots for the first seconds, a reaction time once they see you, a short
// range, long reloads, one shot at you at a time across all bots, poor aim.
export const LT_BOT = { grace: 8, range: 380, react: 0.9, reload: 3.2, reloadJitter: 2.8, gap: 1.4, aim: 0.32 };

// the computer players: [name, blook, how often they are right, seconds between answers, pace]
export const RIVALS = [
  ['Turbo Fox', 'fox', 0.8, 5.5, 0.97],
  ['Zippy Panda', 'panda', 0.7, 6.5, 0.88],
  ['Rocket Owl', 'owl', 0.62, 7.5, 0.78],
  ['Nitro Cat', 'cat', 0.5, 8.5, 0.66],
];

/** A tiny stand-in for the live database: the same calls, on this device. */
export function createBus() {
  const values = new Map();
  const subs = new Map();
  const childSubs = new Map();
  let n = 0;
  const TIMESTAMP = { '.sv': 'timestamp' };
  const stamp = (v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === TIMESTAMP ? Date.now() : x])) : v);
  const fire = (path, val) => { for (const cb of [...(subs.get(path) || [])]) cb(val); };
  const bus = {
    TIMESTAMP,
    now: () => Date.now(),
    on(path, cb) {
      if (!subs.has(path)) subs.set(path, new Set());
      subs.get(path).add(cb);
      if (values.has(path)) cb(values.get(path));
      return () => subs.get(path)?.delete(cb);
    },
    onChild(path, cb) {
      if (!childSubs.has(path)) childSubs.set(path, new Set());
      childSubs.get(path).add(cb);
      return () => childSubs.get(path)?.delete(cb);
    },
    async get(path) { return values.has(path) ? values.get(path) : null; },
    async set(path, val) {
      const v = stamp(val);
      values.set(path, v);
      fire(path, v);
      // a child of something watched: tell the parent's listeners too
      const cut = path.lastIndexOf('/');
      if (cut > 0) {
        const parent = path.slice(0, cut);
        const key = path.slice(cut + 1);
        for (const cb of [...(childSubs.get(parent) || [])]) cb(key, v);
        if (subs.has(parent)) {
          const whole = { ...(values.get(parent) || {}), [key]: v };
          values.set(parent, whole);
          fire(parent, whole);
        }
      }
    },
    async update(base, obj) { for (const [k, v] of Object.entries(obj)) await bus.set(base ? `${base}/${k}` : k, v); },
    async push(path, val) {
      const id = `k${(n += 1)}`;
      const v = stamp(val);
      queueMicrotask(() => { for (const cb of [...(childSubs.get(path) || [])]) cb(id, v); });
      return id;
    },
  };
  return bus;
}

/** How a computer player paces itself: a little behind or ahead of you, as you were a few seconds ago. */
export function paceTarget(history, now, pace, lag = 8000) {
  let past = 0;
  for (const [t, v] of history) { if (t <= now - lag) past = v; else break; }
  return past * pace;
}

/**
 * Play one arcade game alone. qs/key: the quiz's questions and answers.
 * Resolves { place, of, score, log, streak, table } when it ends, or null if quit.
 */
export async function soloArcade({ root, mode, qs, key, name = 'You', blookId = 'dog', minutes = SOLO_MINUTES, rnd = Math.random }) {
  const mod = await import(`./modes/${mode}.js`);
  const info = modeOf(mode);
  return new Promise((resolve) => {
    const live = createBus();
    const P = (x) => x;
    const players = new Map();
    const dirty = new Set();
    const startAt = Date.now() + 3200;
    const meta = { mode, status: 'play', startAt, endsAt: startAt + minutes * 60000, settings: { minutes, showText: true, speed: true } };
    const host = mod.createHost({ live, P, players, pub: qs, meta, dirty, emit: () => {} });
    const add = (uid, nm, bl) => {
      const p = { uid, name: nm, blook: bl, at: players.size, score: 0, correct: 0, answered: 0, streak: 0, best: 0, extra: {} };
      players.set(uid, p);
      if (host.join) host.join(p);
      return p;
    };
    const me = add('me', name, blookId);
    const bots = RIVALS.map(([nm, bl, skill, every, pace], i) => ({ p: add(`bot${i}`, nm, bl), skill, every, pace, next: 2 + rnd() * every, x: 0, y: 0, tx: 0, ty: 0 }));
    live.set('players', Object.fromEntries([...players.values()].map((p) => [p.uid, { name: p.name, blook: p.blook, at: p.at }])));

    /* ---------------------------------------------- the referee's job */

    const ranked = () => [...players.values()].sort((a, b) => b.score - a.score || b.correct - a.correct || a.at - b.at);
    function writeScores() {
      const list = ranked();
      const r = list.indexOf(me) + 1;
      live.set('me/me', { s: me.score, r, of: list.length, c: me.correct, n: me.answered, st: me.streak, b: me.best, ...(me.meExtra || {}) });
      dirty.clear();
    }
    const log = [];
    function mark(p, qi, choice, elapsedMs) {
      const q = qs[qi];
      const res = check(q, key[qi], choice);
      p.answered += 1;
      let pts = 0;
      if (res.poll) { /* neither */ } else if (res.correct) {
        p.streak += 1; p.best = Math.max(p.best, p.streak); p.correct += 1;
        pts = host.answerPoints === false ? 0 : Math.round(points({ correct: true, elapsedMs, limitS: q.time, streak: p.streak }) * 0.1);
      } else p.streak = 0;
      p.score += pts;
      return { ...res, pts };
    }
    let lastAns = 0;
    const offAns = live.onChild('ans', (id, a) => {
      if (ended || !a || a.u !== 'me' || !qs[a.q]) return;
      const now = Date.now();
      if (now - lastAns < 600) { live.set(`res/me/${id}`, { ok: false, skip: true }); return; }
      lastAns = now;
      const elapsed = Math.max(0, Math.min((a.t || now) - (a.s || now), qs[a.q].time * 1000));
      const res = mark(me, a.q, a.c, elapsed);
      const g = host.grant ? host.grant(me, res.correct || res.poll) : 0;
      log.push({ q: qs[a.q], choice: a.c, ok: res.correct, poll: res.poll, display: res.display, pts: res.pts });
      live.set(`res/me/${id}`, { ok: res.correct, poll: Boolean(res.poll), pts: res.pts, st: me.streak, d: res.correct ? '' : res.display, g });
      writeScores();
    });
    const offAct = live.onChild('act', (_, a) => { if (!ended && a && host.act) { host.act(me, a); writeScores(); } });
    // what players report about themselves (distance, position, ledge…)
    const prog = {};
    const watch = host.watch || [];
    const offProg = watch.includes('prog') ? live.on('prog', (v) => { Object.assign(prog, v || {}); }) : () => {};
    const feed = () => { if (watch.includes('prog') && host.data) host.data('prog', { ...prog }); };

    /* --------------------------------------------- the computer players */

    const t0 = startAt;
    const history = [];                // [time, my score]
    const meProg = () => prog.me || {};
    const progHist = [];               // [time, my distance / ledge]
    function botAnswer(b) {
      const ok = rnd() < b.skill;
      const p = b.p;
      p.answered += 1;
      if (ok) { p.correct += 1; p.streak += 1; p.best = Math.max(p.best, p.streak); if (host.answerPoints !== false) p.score += Math.round((60 + rnd() * 40) * (1 + Math.min(p.streak, 5) * 0.1)); } else p.streak = 0;
      if (host.grant) host.grant(p, ok);
      return ok;
    }
    // Laser Tag: wander between open spots, and shoot at you when they can see you
    const LT = mode === 'lasertag' ? mod : null;
    const open = (x, y) => LT && x > 30 && y > 30 && x < LT.W - 30 && y < LT.H - 30
      && !LT.WALLS.some(([wx, wy, ww, wh]) => x > wx - 26 && x < wx + ww + 26 && y > wy - 26 && y < wy + wh + 26);
    const pickSpot = (b) => { for (let i = 0; i < 30; i++) { const x = 60 + rnd() * (LT.W - 120); const y = 60 + rnd() * (LT.H - 120); if (open(x, y)) { b.tx = x; b.ty = y; return; } } };
    let ltCalm = 0;
    if (LT) bots.forEach((b, i) => { do { b.x = 80 + rnd() * (LT.W - 160); b.y = 80 + rnd() * (LT.H - 160); } while (!open(b.x, b.y)); pickSpot(b); b.shot = 2 + i; b.react = LT_BOT.react + rnd() * LT_BOT.react; });

    function driveBots(now, dt) {
      const secs = Math.max(1, (now - t0) / 1000);
      for (const b of bots) {
        const p = b.p;
        b.next -= dt;
        if (b.next <= 0) {
          b.next = b.every * (0.7 + rnd() * 0.6);
          const ok = botAnswer(b);
          if (mode === 'snowball' && p.extra) {
            const e = p.extra;
            if (e.snow >= 6 && (e.walls || 0) < 2 && rnd() < 0.5) host.act(p, { k: 'w' });
            else if (e.snow > 0 || e.gold > 0) {
              const others = [...players.values()].filter((o) => o !== p);
              const target = rnd() < 0.45 ? me : others[Math.floor(rnd() * others.length)];
              const roll = rnd();
              host.act(p, { k: e.gold > 0 && rnd() < 0.5 ? 'tg' : 't', h: target.uid, q: roll < 0.25 ? 0 : roll < 0.85 ? 1 : 2 });
            }
          }
          void ok;
        }
        // racing and climbing: keep pace with you as you were a few seconds ago
        if (mode === 'robotrun' || mode === 'skyrace') {
          const mine = Number(meProg().d) || 0;
          const base = mode === 'robotrun' ? 7 : 20;
          const target = Math.max(paceTarget(progHist, now, b.pace * 1.04, 6000), secs * base * b.pace * 0.6);
          const cur = Number(prog[p.uid]?.d) || 0;
          const top = mode === 'robotrun' ? 15.5 : 48;
          const step = Math.max(base * 0.35, Math.min(top, (target - cur) * 0.6 + base * b.pace)) * dt;
          const next = { d: cur + step };
          if (mode === 'skyrace') { next.b = Math.min(10, Math.floor(p.correct / 3)); next.g = 0; }
          prog[p.uid] = next;
          void mine;
        } else if (mode === 'obby') {
          const target = Math.max(paceTarget(progHist, now, b.pace * 1.05, 6000), secs * 0.12 * b.pace);
          const cur = Number(prog[p.uid]?.f) || 0;
          const f = Math.min(90, cur + Math.max(0, Math.min(2.5, (target - cur) * 0.5 + 0.08 * b.pace)) * dt);
          prog[p.uid] = { f, h: f * 118 };
        } else if (LT) {
          const e = p.extra;
          const dead = e.deadUntil > now;
          if (!dead) {
            const dx = b.tx - b.x; const dy = b.ty - b.y; const d = Math.hypot(dx, dy);
            const sp = 150 * dt;
            if (d < 12) pickSpot(b);
            else {
              const nx = b.x + (dx / d) * sp; const ny = b.y + (dy / d) * sp;
              if (open(nx, ny)) { b.x = nx; b.y = ny; } else pickSpot(b);
            }
            // a shot at you: only when you are fairly close and have been in
            // sight for a moment (they need time to react), they have charge,
            // and no other bot fired at you just now. They miss a lot.
            b.shot -= dt;
            const mp = host.pos && host.pos.get('me');
            const ang = mp ? Math.atan2(mp.y - b.y, mp.x - b.x) : 0;
            const dist = mp ? Math.hypot(mp.x - b.x, mp.y - b.y) : 1e9;
            const seen = mp && dist < LT_BOT.range && LT.rayLength(b.x, b.y, ang) >= dist - 10;
            b.seen = seen ? (b.seen || 0) + dt : 0;
            if (seen && b.shot <= 0 && (e.ch || 0) > 0 && b.seen >= b.react && now >= ltCalm && secs >= LT_BOT.grace) {
              b.shot = LT_BOT.reload + rnd() * LT_BOT.reloadJitter;
              b.react = LT_BOT.react + rnd() * LT_BOT.react;
              ltCalm = now + LT_BOT.gap * 1000;
              const hit = rnd() < b.skill * LT_BOT.aim;
              const miss = hit ? 0 : (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.35);
              host.act(p, { k: 's', a: ang + miss, h: hit ? 'me' : '' });
            }
          }
          prog[p.uid] = { x: b.x, y: b.y, a: Math.atan2(b.ty - b.y, b.tx - b.x), s: 0 };
        } else if (['treasure', 'candy', 'pizza'].includes(mode)) {
          // games on your own board: keep pace with how you were doing
          const target = Math.max(paceTarget(history, now, b.pace), secs * 2.2 * b.pace);
          if (target > p.score) p.score += Math.max(1, Math.round((target - p.score) * 0.06 + rnd() * 2));
        }
      }
    }

    /* ---------------------------------------------------------- screen */

    const body = h('div', { class: 'play-body' });
    const quit = h('button', { class: 'solo-quit', type: 'button', 'aria-label': 'Quit the game', title: 'Quit' }, icon('close', { size: 18 }));
    const shell = h('div', { class: 'play is-arcade solo-arcade' }, body);
    fill(root, shell);
    const count = h('div', { class: 'big-rank' }, '3');
    fill(body, h('div', { class: 'play-screen is-intro' }, h('p', { class: 'muted-light' }, `${info.name}, solo`), count,
      h('p', {}, info.tagline),
      h('div', { class: 'solo-rivals' }, ...bots.map((b) => h('span', {}, blook(b.p.blook, 30), b.p.name)))));
    playMusic('arcade');
    let harness = null; let stopGame = null; let ended = false; let pump = 0; let last = 0;
    const countdown = setInterval(() => {
      const left = startAt - Date.now();
      if (left > 0) { const s = String(Math.ceil(left / 1000)); if (count.textContent !== s) { count.textContent = s; sfx('countdown'); } return; }
      clearInterval(countdown);
      sfx('go');
      fill(body);
      harness = createHarness(body, { live, P, uid: 'me', meta, qs, name, blook: blookId });
      stopGame = mod.mountPlayer(harness);
      body.querySelector('.hud')?.prepend(quit);
      writeScores();
      last = Date.now();
      pump = setInterval(() => {
        if (ended) return;
        const now = Date.now();
        const dt = Math.min(0.5, (now - last) / 1000); last = now;
        history.push([now, me.score]);
        const mp = meProg(); progHist.push([now, Number(mode === 'obby' ? mp.f : mp.d) || 0]);
        if (history.length > 400) { history.splice(0, 100); progHist.splice(0, 100); }
        driveBots(now, dt);
        feed();
        if (host.tick) host.tick(now);
        writeScores();
        if (now >= meta.endsAt || (host.done && host.done())) end();
      }, 250);
    }, 100);

    function cleanup() {
      ended = true;
      clearInterval(countdown); clearInterval(pump);
      offAns(); offAct(); offProg();
      if (stopGame) { try { stopGame(); } catch { /* already gone */ } }
      if (harness) harness.destroy();
      if (host.stop) host.stop();
      stopMusic();
    }
    function end() {
      if (ended) return;
      const table = ranked();
      const place = table.indexOf(me) + 1;
      cleanup();
      setSoundTheme(mode); sfx(place === 1 ? 'win' : 'reveal'); setSoundTheme(null);
      if (place <= 3) celebrate();
      const res = { place, of: table.length, score: me.score, log, streak: me.best, table: table.map((p) => ({ name: p.name, blook: p.blook, score: p.score, me: p === me, summary: p.extra.summary || '' })) };
      fill(root, h('div', { class: 'page narrow' }, h('div', { class: 'card center stack solo-podium', style: { justifyItems: 'center' } },
        h('p', { class: 'muted', style: { margin: 0 } }, `${info.name}, solo`),
        h('h1', {}, place === 1 ? '\u{1F3C6} You won!' : `You came ${['', '1st', '2nd', '3rd', '4th', '5th'][place] || `#${place}`}`),
        h('ol', { class: 'gp-results' }, ...res.table.map((r, i) => h('li', { class: r.me ? 'is-me' : '' },
          h('b', {}, `#${i + 1}`), blook(r.blook, 30), h('span', { class: 'grow' }, r.me ? (r.name === 'You' ? 'You' : `${r.name} (you)`) : r.name),
          h('small', {}, `${Math.round(r.score).toLocaleString()} pts${r.summary ? `, ${r.summary}` : ''}`)))),
        h('button', { class: 'btn btn-main btn-lg', onclick: () => resolve(res) }, 'See my results', icon('arrowRight')))));
      window.scrollTo(0, 0);
    }
    quit.addEventListener('click', () => { cleanup(); resolve(null); });
    // for the browser tests: end the game now
    window.__quickzySoloEnd = () => end();
    window.__quickzySoloOuts = () => (me.extra && me.extra.outs) || 0;
  });
}
