// engine.js — Wild Rails: the world, the train, the zombies and the drawing.
//
// A side view. The train runs left to right along one line of track. You can
// ride it, hop off to loot the houses and churches beside the line, and fight
// off the zombies that come out of them (and out of the dark, at night).
// The page around it draws the buttons and the shop; this file only tells it
// what to show through onHud.

import {
  SEG, GOAL, BASES, LANDS, WEAPONS, WEAPON_ORDER, ZOMBIES, ITEMS,
  makeStretch, zombieKind, segOf, topSpeed, burnRate, lightAt, isNight, DAY_LEN, DUSK,
} from './data.js';
import { wildSfx } from '../sound.js';

// the train, measured in metres from its back end
const FLAT = [0, 11];
const TENDER = [11.6, 17.2];
const LOCO = [17.8, 31];
const LEN = 31;
const PLACE = { house: 'house', church: 'church', store: 'general store', sheriff: "sheriff's office", bank: 'bank', barn: 'barn', mine: 'old mine', wagon: 'wagon', coalpile: 'coal pile', coalcar: 'lost coal wagon', saloon: 'saloon', graveyard: 'graveyard' };
const DECK = 1.35;
const G = 16;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function mix(c1, c2, t) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const a = p(c1); const b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

export function createWildRails(canvas, opts) {
  const { run, admin = false, face = null, onHud = () => {}, onBase = () => {}, onDeath = () => {}, onToast = () => {}, onBossDown = () => {} } = opts;
  // the owner check is read live: sign-in can finish after the ride has started
  const canFly = () => Boolean(typeof admin === 'function' ? admin() : admin);
  const g = canvas.getContext('2d');
  const shade = document.createElement('canvas');
  const sg = shade.getContext('2d');

  const startAt = BASES[run.base].km * 1000;
  const train = { x: startAt - LEN + 6, v: 0, throttle: 0, dist: 0 };
  const me = {
    x: train.x + 14, y: DECK, vy: 0, onTrain: true, dir: 1, hp: run.hp, hurtT: 0, cd: 0,
    reloading: 0, swing: 0, flash: 0, walk: 0, fly: false, search: null,
  };
  const zs = [];
  const fx = [];      // puffs, sparks, numbers
  const shots = [];   // tracers
  const bombs = [];
  const sites = new Map();
  const reached = new Set(BASES.slice(0, run.base + 1).map((b) => b.km));
  const keys = new Set();
  let paused = false;
  let dead = false;
  let raf = 0;
  let last = 0;
  let spawnT = 4;
  let hudT = 0;
  let toldSlow = 0;
  let zid = 0;
  let flashT = 0;   // lightning
  let shake = 0;
  let boss = null;   // the Werewolf Baron, once you reach Haven
  let W = 0; let H = 0; let S = 16; let camX = me.x; let dpr = 1;

  function stretch(seg) {
    if (seg < 0 || seg > 5) return [];
    if (!sites.has(seg)) sites.set(seg, makeStretch(seg, 7).map((s) => ({ ...s, looted: (run.lootedIds || []).includes(s.id), spawned: false })));
    return sites.get(seg);
  }
  const nearSites = () => [...stretch(segOf(me.x) - 1), ...stretch(segOf(me.x)), ...stretch(segOf(me.x) + 1)];
  const nextBase = () => BASES.find((b) => !reached.has(b.km));

  /* ---------------------------------------------------------- sizing */
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    shade.width = Math.round(W / 2); shade.height = Math.round(H / 2);
    S = clamp(Math.min(W / 44, H / 15), 9, 30);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /* ---------------------------------------------------------- input */
  const down = (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (keys.has(k)) return;
    keys.add(k);
    if (k === 'e') use();
    if (k === 'j') attack();
    if (k === 'r') reload();
    if (k === 'c') feed();
    if (k === 'h') heal();
    if (k === 'g') dynamite();
    if (k === 'x') throttle(+1);
    if (k === 'z') throttle(-1);
    if (k === 'v' && canFly()) toggleFly();
    if (k === 'w' || k === 'arrowup' || k === ' ') jump();
    // number keys: the page's hotbar handles them
  };
  const up = (e) => keys.delete(e.key.toLowerCase());
  const click = (e) => {
    if (e.button !== 0) return;
    const r = canvas.getBoundingClientRect();
    const wx = camX + (e.clientX - r.left - W / 2) / S;
    me.dir = wx >= me.x ? 1 : -1;
    attack();
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('mousedown', click);
  const held = { left: false, right: false, up: false, down: false };

  /* ---------------------------------------------------------- actions */
  const toast = (text, tone = '') => onToast(text, tone);
  function puff(x, y, col, n = 6, sp = 2) {
    for (let i = 0; i < n; i++) fx.push({ x, y, vx: (Math.random() - 0.5) * sp, vy: Math.random() * sp, t: 0, life: 0.5 + Math.random() * 0.5, col, r: 0.15 + Math.random() * 0.25 });
  }
  function float(x, y, text, col = '#fff') { fx.push({ x, y, vx: 0, vy: 1.4, t: 0, life: 1.2, text, col }); }

  function jump() {
    if (dead || paused || me.fly) return;
    const floor = me.onTrain ? DECK : 0;
    if (me.y <= floor + 0.02) { me.vy = 6.2; me.search = null; }
  }
  function throttle(d) {
    if (!me.onTrain) { toast('Get on the train to drive it'); return; }
    const steps = [0, 0.34, 0.67, 1];
    const i = clamp(steps.indexOf(steps.reduce((a, b) => (Math.abs(b - train.throttle) < Math.abs(a - train.throttle) ? b : a))) + d, 0, 3);
    setThrottle(steps[i]);
  }
  function setThrottle(v) {
    if (!me.onTrain) { toast('Get on the train to drive it'); return; }
    if (v > 0 && run.fuel <= 0) { toast('No fuel! Throw coal in the firebox', 'bad'); return; }
    if (v > 0 && train.throttle === 0) wildSfx('whistle');
    train.throttle = v;
  }
  function feed() {
    if (!me.onTrain) { toast('Feed the firebox from the train'); return; }
    if (run.fuel >= 99) { toast('The firebox is full'); return; }
    const order = ['coal', 'oil', 'wood', 'chair', 'scrap'];
    const id = order.find((k) => (run.bag[k] || 0) > 0);
    if (!id) { toast('Nothing to burn. Loot houses for coal and wood', 'bad'); return; }
    run.bag[id]--;
    run.fuel = Math.min(100, run.fuel + ITEMS[id].fuel);
    wildSfx('coal');
    puff(train.x + LOCO[0] + 1, DECK + 1.5, '#ff9d3a', 8, 3);
    float(train.x + TENDER[0], DECK + 2.5, `+${ITEMS[id].fuel} fuel`, '#ffcd1f');
  }
  function heal() {
    if ((run.bag.bandage || 0) <= 0) { toast('No bandages', 'bad'); return; }
    if (me.hp >= 100) { toast('You are already fine'); return; }
    run.bag.bandage--;
    me.hp = Math.min(100, me.hp + ITEMS.bandage.heal);
    wildSfx('loot');
    float(me.x, me.y + 2.4, '+35', '#6dff9b');
  }
  function dynamite() {
    if ((run.bag.dynamite || 0) <= 0) { toast('No dynamite', 'bad'); return; }
    run.bag.dynamite--;
    bombs.push({ x: me.x, y: me.y + 1.4, vx: me.dir * 9 + (me.onTrain ? train.v : 0), vy: 5, t: 0 });
    wildSfx('swing');
  }
  function pickWeapon(id) {
    if (!run.weapons.includes(id)) return;
    run.weapon = id; me.reloading = 0;
    wildSfx('click');
  }
  function reload() {
    const w = WEAPONS[run.weapon];
    if (w.kind !== 'gun' || me.reloading > 0) return;
    const inMag = run.mag[run.weapon] || 0;
    if (inMag >= w.mag) return;
    if (run.ammo <= 0) { toast('Out of bullets', 'bad'); return; }
    me.reloading = w.reload;
    wildSfx('reload');
  }
  function toggleFly() {
    if (!canFly()) return;
    me.fly = !me.fly; me.onTrain = false; me.vy = 0;
    toast(me.fly ? 'Admin fly on (W/S to go up and down)' : 'Admin fly off');
  }

  function hurtZombie(z, dmg, push = 0) {
    if (z.state === 'dead') return;
    z.hp -= dmg; z.hit = 0.15; z.x += push;
    float(z.x, 2.6, String(Math.round(dmg)), '#ffe45c');
    puff(z.x, 1.4, '#9be36b', 4, 2);
    if (z.hp <= 0) {
      z.state = 'dead'; z.t = 0;
      if (z === boss) {
        wildSfx('howl'); shake = 1; run.kills++;
        for (const o of zs) if (o !== z && o.state !== 'dead') { o.state = 'dead'; o.t = 0; }
        setTimeout(() => onBossDown(), 1600);
        return;
      }
      const [a, b] = ZOMBIES[z.kind].cash;
      const cash = a + Math.floor(Math.random() * (b - a + 1));
      run.cash += cash; run.kills++;
      float(z.x, 3.2, `+$${cash}`, '#ffcd1f');
      if (Math.random() < 0.3) { run.bag.scrap = (run.bag.scrap || 0) + 1; float(z.x, 4.2, '+scrap wood', '#d9a86b'); }
      wildSfx('die');
    } else wildSfx('hit');
  }
  function inFront(range) {
    return zs.filter((z) => z.state !== 'dead' && z.state !== 'rise' && (z.x - me.x) * me.dir > -0.4 && Math.abs(z.x - me.x) <= range)
      .sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x));
  }
  function attack() {
    if (dead || paused || me.cd > 0 || me.reloading > 0) return;
    const w = WEAPONS[run.weapon];
    // turn round if nothing is in front but something is behind
    if (!inFront(w.range).length) {
      me.dir *= -1;
      if (!inFront(w.range).length) me.dir *= -1;
    }
    me.cd = w.rate;
    if (w.kind === 'melee') {
      me.swing = 0.25; wildSfx('swing');
      const t = inFront(w.range)[0];
      if (t) hurtZombie(t, w.dmg, me.dir * 0.8);
      return;
    }
    if ((run.mag[run.weapon] || 0) <= 0) { wildSfx('click'); reload(); return; }
    run.mag[run.weapon]--;
    me.flash = 0.07; shake = Math.max(shake, run.weapon === 'shotgun' ? 0.35 : 0.15);
    wildSfx(run.weapon);
    const targets = inFront(w.range);
    const gy = me.y + 1.25;
    if (w.pellets) {
      targets.slice(0, 3).forEach((z, k) => hurtZombie(z, w.dmg * w.pellets * (k === 0 ? 1 : 0.5) * (1 - Math.abs(z.x - me.x) / (w.range * 1.6)), me.dir * 1.2));
      for (let i = 0; i < 5; i++) shots.push({ x1: me.x + me.dir * 0.8, y1: gy, x2: me.x + me.dir * w.range * (0.6 + Math.random() * 0.4), y2: gy + (Math.random() - 0.5) * 2, t: 0 });
    } else {
      const hits = targets.slice(0, w.pierce || 1);
      hits.forEach((z) => hurtZombie(z, w.dmg, me.dir * 0.3));
      const end = hits.length ? hits[hits.length - 1].x : me.x + me.dir * w.range;
      shots.push({ x1: me.x + me.dir * 0.8, y1: gy, x2: end, y2: hits.length ? 1.5 : gy, t: 0 });
    }
    if ((run.mag[run.weapon] || 0) <= 0 && run.ammo > 0) setTimeout(reload, 250);
  }

  // E: whatever is closest at hand
  function prompt() {
    if (dead) return null;
    const base = BASES.find((b) => reached.has(b.km) && b.km > 0 && Math.abs(b.km * 1000 - (train.x + LEN)) < 90 && Math.abs(me.x - b.km * 1000) < 70);
    if (base && train.v < 0.5) return { what: 'shop', text: `Open the ${base.name} shop` };
    if (!me.onTrain && !me.fly) {
      const s = me.y < 0.1 ? nearSites().find((p) => !p.looted && Math.abs(p.x - me.x) < 2.6) : null;
      if (s) return { what: 'search', site: s, text: `Search the ${PLACE[s.kind] || s.kind}` };
      if (me.x > train.x - 0.5 && me.x < train.x + LEN + 0.5) {
        if (train.v < 7) return { what: 'board', text: 'Climb aboard' };
      }
    }
    if (me.onTrain && train.v < 4) return { what: 'hop', text: 'Hop off' };
    return null;
  }
  function use() {
    if (dead || paused) return;
    const p = prompt();
    if (!p) return;
    if (p.what === 'shop') { const b = BASES.find((x) => Math.abs(x.km * 1000 - (train.x + LEN)) < 90); onBase(BASES.indexOf(b), true); }
    if (p.what === 'search') { me.search = { site: p.site, t: 0, need: p.site.kind === 'church' || p.site.kind === 'graveyard' ? 2.2 : p.site.kind === 'coalpile' ? 0.6 : 1.3 }; wildSfx('door'); }
    if (p.what === 'board') { me.onTrain = true; me.y = DECK; me.vy = 0; wildSfx('door'); }
    if (p.what === 'hop') { me.onTrain = false; me.x = clamp(me.x, train.x - 1, train.x + LEN + 1); me.vy = 2; }
  }
  function finishSearch(s) {
    s.looted = true;
    run.lootedIds = [...(run.lootedIds || []), s.id].slice(-200);
    run.looted++;
    const got = [];
    for (const it of s.loot) {
      const item = ITEMS[it.id];
      if (it.id === 'cash') { run.cash += it.n; got.push(`$${it.n}`); continue; }
      if (item.value) { run.loot += item.value * it.n; got.push(`${item.name} ($${item.value})`); continue; }
      if (item.ammo) { run.ammo += item.ammo * it.n; got.push(`${item.ammo * it.n} bullets`); continue; }
      run.bag[it.id] = (run.bag[it.id] || 0) + it.n;
      got.push(it.n > 1 ? `${it.n}x ${item.name}` : item.name);
    }
    if (s.weapon && !run.weapons.includes(s.weapon)) {
      run.weapons.push(s.weapon); run.mag[s.weapon] = WEAPONS[s.weapon].mag || 0;
      got.unshift(`a ${WEAPONS[s.weapon].name}!`);
    }
    wildSfx(got.some((t) => t.startsWith('$')) ? 'cash' : 'loot');
    toast(`Found ${got.join(', ')}`, 'good');
    float(s.x, 4, 'Looted!', '#ffcd1f');
  }

  /* ---------------------------------------------------------- spawning */
  function spawn(kind, x, rising = true) {
    const z = ZOMBIES[kind];
    zs.push({ id: ++zid, kind, x, hp: z.hp, max: z.hp, state: rising ? 'rise' : 'walk', t: 0, atk: 0, hit: 0, wob: Math.random() * 6, groan: 2 + Math.random() * 6 });
  }

  /* ---------------------------------------------------------- the step */
  function step(dt) {
    run.time += dt;
    const seg = segOf(me.x);
    const night = isNight(run.time);

    // the train
    const nb = nextBase();
    let target = train.throttle * topSpeed(run.up);
    if (!me.onTrain && !me.fly) target = 0;
    if (run.fuel <= 0) target = 0;
    // Haven is the end of the line
    if (!nb) { target = 0; train.throttle = 0; }
    // stop at the next base by itself
    if (nb) {
      const gap = nb.km * 1000 - (train.x + LEN);
      const stopDist = (train.v * train.v) / (2 * 3.2) + 8;
      if (gap < stopDist + 40) target = Math.min(target, gap > 0.4 ? Math.sqrt(2 * 3.2 * gap) * 0.9 + 0.8 : 0);
      if (gap <= 0.4) { target = 0; train.v = 0; train.x = nb.km * 1000 - LEN; }
    }
    const acc = target > train.v ? 2.4 : 3.6;
    train.v = train.v < target ? Math.min(target, train.v + acc * dt) : Math.max(target, train.v - acc * dt);
    if (train.v > 0.3 || train.throttle > 0) run.fuel = Math.max(0, run.fuel - burnRate(run.up, train.throttle) * dt);
    if (run.fuel <= 0 && train.throttle > 0) { train.throttle = 0; toast('Out of fuel! Throw coal in the firebox', 'bad'); }
    train.x += train.v * dt;
    train.dist += train.v * dt;
    if (train.throttle > 0 && Math.random() < dt * (2 + train.throttle * 10)) puff(train.x + LOCO[1] - 4.2, 4.6, 'smoke', 1, 1);
    if (train.v > 3 && Math.floor(train.dist / 7) !== Math.floor((train.dist - train.v * dt) / 7)) wildSfx('chug');

    // arriving at a base
    if (nb && train.v === 0 && Math.abs(nb.km * 1000 - (train.x + LEN)) < 0.5) {
      reached.add(nb.km);
      train.throttle = 0;
      run.base = BASES.indexOf(nb);
      run.m = nb.km * 1000;
      wildSfx('bell');
      onBase(run.base, false);
    }

    // you
    const sp = me.fly ? 14 : 5.2;
    let mv = 0;
    if (keys.has('a') || keys.has('arrowleft') || held.left) mv -= 1;
    if (keys.has('d') || keys.has('arrowright') || held.right) mv += 1;
    if (me.search) {
      if (mv || me.y > 0.05) me.search = null;
      else {
        me.search.t += dt;
        if (me.search.t >= me.search.need) { finishSearch(me.search.site); me.search = null; }
      }
    }
    if (mv) me.dir = mv;
    me.walk += Math.abs(mv) * dt * 9;
    if (me.fly) {
      let vy = 0;
      if (keys.has('w') || keys.has('arrowup') || held.up) vy += 1;
      if (keys.has('s') || keys.has('arrowdown') || held.down) vy -= 1;
      me.x += mv * sp * dt; me.y = clamp(me.y + vy * 9 * dt, 0, 30);
    } else if (me.onTrain) {
      me.x += train.v * dt + mv * sp * dt;
      if (me.x < train.x + 0.3 || me.x > train.x + LEN - 0.3) {
        if (train.v < 4) { me.onTrain = false; me.vy = 1.5; }
        else {
          me.x = clamp(me.x, train.x + 0.3, train.x + LEN - 0.3);
          if (performance.now() - toldSlow > 2500) { toldSlow = performance.now(); toast('Slow down to jump off'); }
        }
      }
    } else {
      me.x += mv * sp * dt;
    }
    if (!me.fly) {
      const floor = me.onTrain ? DECK : 0;
      me.vy -= G * dt; me.y += me.vy * dt;
      if (me.y <= floor) { me.y = floor; me.vy = 0; }
    }
    me.x = Math.max(BASES[0].km * 1000 - 200, Math.min(GOAL + 300, me.x));
    me.cd = Math.max(0, me.cd - dt); me.swing = Math.max(0, me.swing - dt); me.flash = Math.max(0, me.flash - dt);
    me.hurtT = Math.max(0, me.hurtT - dt);
    if (me.reloading > 0) {
      me.reloading -= dt;
      if (me.reloading <= 0) {
        me.reloading = 0;
        const w = WEAPONS[run.weapon];
        const need = w.mag - (run.mag[run.weapon] || 0);
        const take = Math.min(need, run.ammo);
        run.mag[run.weapon] = (run.mag[run.weapon] || 0) + take; run.ammo -= take;
      }
    }
    // progress is how far the train has come
    run.m = Math.max(run.m, Math.min(GOAL, train.x + LEN));

    // zombies in houses wake when you come near
    for (const s of nearSites()) {
      if (!s.spawned && Math.abs(s.x - me.x) < 70) {
        s.spawned = true;
        for (let i = 0; i < s.zombies; i++) spawn(zombieKind(segOf(s.x)), s.x + (Math.random() - 0.5) * 26);
      }
    }
    // and come out of the dark
    const inBase = BASES.some((b) => Math.abs(b.km * 1000 - me.x) < 120);
    spawnT -= dt;
    const alive = zs.filter((z) => z.state !== 'dead').length;
    if (spawnT <= 0 && !inBase && !me.fly && !boss) {
      spawnT = night ? 2.4 + Math.random() * 2.5 : 9 + Math.random() * 8;
      const cap = night ? 14 + seg * 2 : 5 + seg;
      if (alive < cap) {
        const side = train.v > 8 ? 1 : (Math.random() < 0.5 ? -1 : 1);
        const n = night && Math.random() < 0.3 ? 3 : 1;
        for (let i = 0; i < n; i++) spawn(zombieKind(seg), me.x + side * (W / S / 2 + 4 + Math.random() * 10 + i * 2), Math.random() < 0.5);
      }
    }

    for (const z of zs) {
      const Z = ZOMBIES[z.kind];
      z.t += dt; z.hit = Math.max(0, z.hit - dt);
      if (z.state === 'dead') continue;
      if (z.state === 'rise') { if (z.t > 1.1) { z.state = 'walk'; z.t = 0; } continue; }
      const dx = me.x - z.x;
      if (z === boss) { bossStep(z, dx, dt); continue; }
      const aggro = night ? 60 : 38;
      const speed = Z.speed * (night ? 1.15 : 1);
      if (Math.abs(dx) < aggro) z.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      else z.x += Math.sin(z.t * 0.4 + z.wob) * 0.3 * dt;
      z.groan -= dt;
      if (z.groan <= 0) { z.groan = 5 + Math.random() * 9; if (Math.abs(dx) < 25) wildSfx('groan'); }
      // the train knocks them flying
      if (train.v > 7 && z.x > train.x + LEN - 1.5 && z.x < train.x + LEN + 1) {
        hurtZombie(z, train.v * 8, 6); shake = Math.max(shake, 0.25);
      }
      // reaching you
      z.atk = Math.max(0, z.atk - dt);
      const safeOnTrain = me.onTrain && (train.v > 3 || run.up.plating);
      if (Math.abs(dx) < 1.0 && me.y < 3.5 && !safeOnTrain && !me.fly && z.atk <= 0) {
        z.atk = 1.0;
        me.hp -= Z.dmg; me.hurtT = 0.35; shake = Math.max(shake, 0.3);
        wildSfx('hurt');
        me.search = null;
        if (me.hp <= 0 && !dead) { me.hp = 0; die(); }
      }
    }
    // tidy up
    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i];
      if ((z.state === 'dead' && z.t > (z === boss ? 6 : 1.2)) || (z !== boss && Math.abs(z.x - me.x) > 220)) zs.splice(i, 1);
    }

    // dynamite
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      b.t += dt; b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y <= 0.2 || b.t > 2.5) {
        bombs.splice(i, 1);
        wildSfx('shotgun'); wildSfx('thunder');
        shake = 0.7;
        for (let k = 0; k < 24; k++) fx.push({ x: b.x, y: 0.5, vx: (Math.random() - 0.5) * 12, vy: Math.random() * 9, t: 0, life: 0.6 + Math.random() * 0.6, col: k % 2 ? '#ffb21f' : '#ff5a2a', r: 0.25 });
        for (const z of zs) if (z.state !== 'dead' && Math.abs(z.x - b.x) < 4.8) hurtZombie(z, 160, Math.sign(z.x - b.x) * 3);
        if (Math.abs(me.x - b.x) < 3 && !me.fly && !me.onTrain) { me.hp -= 20; me.hurtT = 0.4; if (me.hp <= 0) { me.hp = 0; die(); } }
      }
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i]; p.t += dt;
      if (p.col === 'smoke') { p.x += (p.vx - train.v * 0.0) * dt; p.y += 1.6 * dt; p.r = 0.5 + p.t * 1.2; }
      else if (!p.text) { p.vy -= 9 * dt; p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); } else p.y += p.vy * dt;
      if (p.t > (p.col === 'smoke' ? 2.4 : p.life)) fx.splice(i, 1);
    }
    for (let i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t > 0.09) shots.splice(i, 1); }
    shake = Math.max(0, shake - dt * 1.6);
    if (lightAt(run.time) < 0.2 && (segOf(me.x) >= 4 || Math.random() < 0.3) && Math.random() < dt * 0.05) { flashT = 0.25; wildSfx('thunder', 0.4); }
    flashT = Math.max(0, flashT - dt);
    run.hp = me.hp;

    // the camera looks ahead of a moving train
    const ahead = me.onTrain ? clamp(train.v * 0.35, 0, W / S * 0.25) : 0;
    camX = lerp(camX, me.x + ahead, Math.min(1, dt * 4));
  }

  function bossStep(z, dx, dt) {
    z.leap -= dt; z.atk = Math.max(0, z.atk - dt);
    if (z.air) {
      z.vy -= G * dt; z.y += z.vy * dt; z.x += z.vx * dt;
      if (z.y <= 0) {
        z.y = 0; z.air = false; shake = 0.8; wildSfx('thunder');
        for (let k = 0; k < 14; k++) fx.push({ x: z.x, y: 0.3, vx: (Math.random() - 0.5) * 10, vy: Math.random() * 5, t: 0, life: 0.7, col: '#8a7a6a', r: 0.3 });
        if (Math.abs(me.x - z.x) < 3 && !me.fly) hitMe(26);
      }
      return;
    }
    if (z.leap <= 0 && Math.abs(dx) > 4 && Math.abs(dx) < 22) {
      z.leap = 3.5 + Math.random() * 2.5; z.air = true; z.vy = 9.5; z.vx = clamp(dx / 1.2, -18, 18);
      wildSfx('howl');
      return;
    }
    if (Math.abs(dx) > 1.8) z.x += Math.sign(dx) * ZOMBIES.werewolf.speed * (z.hp < z.max / 3 ? 1.4 : 1) * dt;
    else if (z.atk <= 0 && !me.fly) { z.atk = 1.1; z.claw = 0.3; hitMe(ZOMBIES.werewolf.dmg); }
    z.claw = Math.max(0, (z.claw || 0) - dt);
    // he calls the dead to him twice
    for (const mark of [0.66, 0.33]) {
      if (!z.called.includes(mark) && z.hp < z.max * mark) {
        z.called.push(mark); wildSfx('howl');
        toast('The Baron howls. The dead answer!', 'bad');
        for (let i = 0; i < 5; i++) spawn(['walker', 'runner', 'outlaw'][i % 3], me.x + (i % 2 ? 1 : -1) * (8 + i * 3));
      }
    }
  }
  function hitMe(dmg) {
    me.hp -= dmg; me.hurtT = 0.4; shake = Math.max(shake, 0.4); wildSfx('hurt'); me.search = null;
    if (me.hp <= 0 && !dead) { me.hp = 0; die(); }
  }

  function startBoss() {
    run.time = 255;   // the full moon is up
    const x = train.x + LEN + 20;
    zs.push({ id: ++zid, kind: 'werewolf', x, y: 0, vy: 0, vx: 0, hp: ZOMBIES.werewolf.hp, max: ZOMBIES.werewolf.hp, state: 'walk', t: 0, atk: 1, hit: 0, wob: 0, groan: 99, leap: 3, air: false, called: [], claw: 0 });
    boss = zs[zs.length - 1];
    for (let i = 0; i < 4; i++) spawn(i % 2 ? 'walker' : 'runner', x + 4 + i * 2.5);
    wildSfx('howl');
  }

  function die() {
    dead = true;
    wildSfx('sting');
    setTimeout(() => onDeath({ ...run }), 1400);
  }

  /* ---------------------------------------------------------- drawing */
  const gy = () => H * 0.8;
  const sx = (x) => (x - camX) * S + W / 2;
  const sy = (y) => gy() - y * S;

  function landAt(x) {
    const seg = segOf(x);
    const a = LANDS[BASES[seg].land];
    const b = LANDS[BASES[Math.min(6, seg + 1)].land];
    const into = x - seg * SEG;
    const t = clamp((into - (SEG - 900)) / 900, 0, 1);
    if (t <= 0) return a;
    const out = {};
    for (const k of Object.keys(a)) out[k] = typeof a[k] === 'string' && a[k].startsWith('#') ? mix(a[k], b[k], t) : (t > 0.5 ? b[k] : a[k]);
    out.sky = [mix(a.sky[0], b.sky[0], t), mix(a.sky[1], b.sky[1], t)];
    return out;
  }

  function sky(land, light) {
    const top = mix('#0a0f2c', land.sky[0].startsWith('#') ? land.sky[0] : '#7cc4ff', light);
    const bottom = mix('#2b2350', land.sky[1].startsWith('#') ? land.sky[1] : '#ffe3a8', light);
    const grd = g.createLinearGradient(0, 0, 0, gy());
    grd.addColorStop(0, land.sky[0].startsWith('rgb') ? land.sky[0] : top);
    grd.addColorStop(1, land.sky[1].startsWith('rgb') ? land.sky[1] : bottom);
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    if (land.sky[0].startsWith('rgb')) { g.fillStyle = `rgba(10,15,44,${1 - light})`; g.fillRect(0, 0, W, gy()); }
    // stars
    if (light < 0.7) {
      g.fillStyle = '#fff';
      for (let i = 0; i < 90; i++) {
        const x = ((hash(i) * W * 1.5 - camX * 0.5) % W + W) % W;
        const y = hash(i + 50) * gy() * 0.7;
        g.globalAlpha = (1 - light) * (0.4 + 0.6 * Math.abs(Math.sin(run.time * 0.8 + i)));
        g.fillRect(x, y, 1.6, 1.6);
      }
      g.globalAlpha = 1;
    }
    // sun or moon on its arc
    const t = ((run.time % DAY_LEN) + DAY_LEN) % DAY_LEN;
    const day = t < DUSK + 60 ? t / (DUSK + 60) : null;
    const p = day !== null ? day : (t - DUSK - 60) / (DAY_LEN - DUSK - 60);
    const cx = W * (0.1 + 0.8 * p); const cy = gy() * (0.75 - Math.sin(p * Math.PI) * 0.6);
    if (day !== null) {
      const sun = g.createRadialGradient(cx, cy, 4, cx, cy, 70);
      sun.addColorStop(0, '#fff7d0'); sun.addColorStop(0.25, 'rgba(255,220,120,0.9)'); sun.addColorStop(1, 'rgba(255,200,100,0)');
      g.fillStyle = sun; g.beginPath(); g.arc(cx, cy, 70, 0, 7); g.fill();
    } else {
      g.fillStyle = 'rgba(230,236,255,0.15)'; g.beginPath(); g.arc(cx, cy, 46, 0, 7); g.fill();
      g.fillStyle = '#eef2ff'; g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.fill();
      g.fillStyle = 'rgba(160,170,210,0.6)'; g.beginPath(); g.arc(cx - 6, cy - 4, 5, 0, 7); g.fill(); g.beginPath(); g.arc(cx + 7, cy + 6, 3.5, 0, 7); g.fill();
    }
  }

  function ridge(par, base, amp, col, seed, rough = 1) {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, gy());
    for (let px = 0; px <= W + 8; px += 8) {
      const wx = (px - W / 2) / S + camX * par;
      const y = base - amp * (0.55 * Math.sin(wx * 0.013 * rough + seed) + 0.3 * Math.sin(wx * 0.031 * rough + seed * 2) + 0.15 * Math.sin(wx * 0.11 * rough + seed * 3));
      g.lineTo(px, y);
    }
    g.lineTo(W, gy()); g.closePath(); g.fill();
  }

  function plant(kind, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = col; g.strokeStyle = col;
    if (kind === 'cactus') { g.fillRect(-3, -40, 6, 40); g.fillRect(-12, -26, 4, 12); g.fillRect(-12, -18, 10, 4); g.fillRect(8, -32, 4, 14); g.fillRect(2, -22, 10, 4); }
    else if (kind === 'pine') { g.beginPath(); g.moveTo(0, -56); g.lineTo(14, -16); g.lineTo(-14, -16); g.fill(); g.beginPath(); g.moveTo(0, -38); g.lineTo(18, 0); g.lineTo(-18, 0); g.fill(); }
    else if (kind === 'rock') { g.beginPath(); g.moveTo(-14, 0); g.lineTo(-8, -18); g.lineTo(6, -22); g.lineTo(14, 0); g.fill(); }
    else if (kind === 'bones') { g.lineWidth = 2.5; g.beginPath(); g.moveTo(-10, -2); g.quadraticCurveTo(0, -14, 10, -2); g.stroke(); g.fillRect(-12, -4, 4, 4); }
    else if (kind === 'deadtree') { g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -40); g.moveTo(0, -26); g.lineTo(-12, -38); g.moveTo(0, -20); g.lineTo(10, -34); g.moveTo(0, -34); g.lineTo(6, -46); g.stroke(); }
    else { g.fillRect(-2, -18, 4, 18); g.beginPath(); g.arc(0, -26, 14, 0, 7); g.fill(); }
    g.restore();
  }

  function building(s, light) {
    const x = sx(s.x); const y = gy();
    if (x < -260 || x > W + 260) return;
    const k = S / 18;
    g.save(); g.translate(x, y); g.scale(k, k);
    const dark = light < 0.5;
    const wall = { saloon: '#8f4a2a', house: '#b07a4a', church: '#e9e3d6', store: '#c98b4f', sheriff: '#a3683c', bank: '#9aa5b1', barn: '#b23b2e', mine: '#5a4a3a', wagon: '#d9c9a3' }[s.kind] || '#b07a4a';
    const win = dark && !s.looted ? '#ffd36b' : '#2c2433';
    const door = () => { g.fillStyle = s.looted ? '#140f18' : '#5b3a22'; g.fillRect(-14, -46, 28, 46); if (!s.looted) { g.fillStyle = '#ffcd1f'; g.fillRect(8, -24, 3, 3); } };
    if (s.kind === 'church') {
      g.fillStyle = wall; g.fillRect(-60, -110, 120, 110);
      g.fillStyle = '#5b4a6b'; g.beginPath(); g.moveTo(-70, -108); g.lineTo(0, -160); g.lineTo(70, -108); g.fill();
      g.fillStyle = wall; g.fillRect(-18, -230, 36, 80);
      g.fillStyle = '#5b4a6b'; g.beginPath(); g.moveTo(-24, -228); g.lineTo(0, -290); g.lineTo(24, -228); g.fill();
      g.fillStyle = '#3a2c1c'; g.beginPath(); g.arc(0, -200, 10, 0, 7); g.fill();
      g.fillStyle = '#ffd36b'; g.fillRect(-3, -312, 6, 24); g.fillRect(-10, -304, 20, 6);
      g.fillStyle = win; for (const wx of [-42, 30]) { g.beginPath(); g.moveTo(wx, -60); g.lineTo(wx, -86); g.arc(wx + 6, -86, 6, Math.PI, 0); g.lineTo(wx + 12, -60); g.fill(); }
      door();
    } else if (s.kind === 'barn') {
      g.fillStyle = wall; g.beginPath(); g.moveTo(-70, 0); g.lineTo(-70, -80); g.lineTo(-40, -120); g.lineTo(40, -120); g.lineTo(70, -80); g.lineTo(70, 0); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(-30, -70, 60, 70); g.beginPath(); g.moveTo(-30, -70); g.lineTo(30, 0); g.moveTo(30, -70); g.lineTo(-30, 0); g.stroke();
      g.fillStyle = s.looted ? '#140f18' : 'rgba(0,0,0,0)'; g.fillRect(-28, -68, 56, 68);
    } else if (s.kind === 'mine') {
      g.fillStyle = '#6e5a44'; g.beginPath(); g.moveTo(-90, 0); g.quadraticCurveTo(0, -170, 90, 0); g.fill();
      g.fillStyle = '#120d0a'; g.fillRect(-26, -70, 52, 70);
      g.fillStyle = '#8a6a3a'; g.fillRect(-32, -78, 64, 10); g.fillRect(-32, -78, 8, 78); g.fillRect(24, -78, 8, 78);
      g.fillStyle = '#2a2a30'; g.fillRect(36, -14, 30, 14); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(42, -16, 6, 0, 7); g.arc(54, -18, 7, 0, 7); g.fill();
    } else if (s.kind === 'coalpile') {
      g.fillStyle = s.looted ? '#3a3530' : '#16151a';
      g.beginPath(); g.moveTo(-40, 0); g.quadraticCurveTo(-10, s.looted ? -10 : -46, 40, 0); g.fill();
      if (!s.looted) { g.fillStyle = '#2c2a32'; for (let k = 0; k < 7; k++) g.fillRect(-28 + k * 8, -12 - (k % 3) * 8, 7, 6); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-6, -30, 3, 2); }
      g.fillStyle = '#6b4426'; g.fillRect(36, -34, 4, 34); g.fillStyle = '#f4ead2'; g.fillRect(28, -44, 26, 12);
      g.fillStyle = '#3b2a1e'; g.font = 'bold 9px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('COAL', 41, -35);
    } else if (s.kind === 'coalcar') {
      g.save(); g.rotate(-0.12);
      g.fillStyle = '#3a2c24'; g.fillRect(-46, -40, 92, 32);
      g.fillStyle = s.looted ? '#3a2c24' : '#16151a'; g.beginPath(); g.moveTo(-42, -40); g.quadraticCurveTo(0, -64, 42, -40); g.fill();
      g.fillStyle = '#1e1a1a'; for (const wx of [-30, 30]) { g.beginPath(); g.arc(wx, -6, 9, 0, 7); g.fill(); }
      g.restore();
    } else if (s.kind === 'graveyard') {
      g.fillStyle = '#4a4440'; g.fillRect(-80, -26, 160, 3);
      for (let k = 0; k < 6; k++) { const gx = -64 + k * 26; g.fillStyle = '#7a7470'; if (k % 2) { g.fillRect(gx - 3, -40, 6, 40); g.fillRect(gx - 10, -32, 20, 5); } else { g.beginPath(); g.moveTo(gx - 9, 0); g.lineTo(gx - 9, -26); g.arc(gx, -26, 9, Math.PI, 0); g.lineTo(gx + 9, 0); g.fill(); } }
      g.strokeStyle = '#2a2420'; g.lineWidth = 2; g.beginPath(); for (let k = -84; k <= 84; k += 8) { g.moveTo(k, 0); g.lineTo(k, -18); } g.moveTo(-84, -14); g.lineTo(84, -14); g.stroke();
    } else if (s.kind === 'wagon') {
      g.fillStyle = '#6b4426'; g.fillRect(-40, -34, 80, 16);
      g.fillStyle = wall; g.beginPath(); g.moveTo(-40, -34); g.quadraticCurveTo(-40, -86, 0, -86); g.quadraticCurveTo(40, -86, 40, -34); g.fill();
      g.strokeStyle = '#3b2a1e'; g.lineWidth = 4; for (const wx of [-26, 26]) { g.beginPath(); g.arc(wx, -14, 14, 0, 7); g.stroke(); }
    } else {
      // houses and the false-fronted shops of the old west
      const tall = s.kind === 'house' ? 0 : 30;
      g.fillStyle = wall; g.fillRect(-55, -90 - tall, 110, 90 + tall);
      g.fillStyle = 'rgba(0,0,0,0.12)'; for (let yy = -90 - tall; yy < 0; yy += 10) g.fillRect(-55, yy, 110, 2);
      if (s.kind === 'house') { g.fillStyle = '#6b3a2a'; g.beginPath(); g.moveTo(-64, -88); g.lineTo(0, -132); g.lineTo(64, -88); g.fill(); g.fillStyle = '#4a3a3a'; g.fillRect(26, -130, 12, 26); }
      else {
        g.fillStyle = '#f4ead2'; g.fillRect(-46, -112, 92, 20);
        g.fillStyle = '#3b2a1e'; g.font = 'bold 15px Rubik, sans-serif'; g.textAlign = 'center';
        g.fillText({ store: 'STORE', sheriff: 'SHERIFF', bank: 'BANK', saloon: 'SALOON' }[s.kind] || '', 0, -97);
        if (s.kind === 'sheriff') { g.fillStyle = '#ffcd1f'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2; const r = i % 2 ? 5 : 11; g.lineTo(Math.cos(a) * r - 40, Math.sin(a) * r - 70); } g.fill(); }
        g.fillStyle = '#6b4426'; g.fillRect(-60, -52, 120, 6);
      }
      g.fillStyle = win; g.fillRect(-44, -70, 20, 20); g.fillRect(24, -70, 20, 20);
      g.strokeStyle = '#3b2a1e'; g.lineWidth = 3; g.strokeRect(-44, -70, 20, 20); g.strokeRect(24, -70, 20, 20);
      door();
    }
    g.restore();
    // what's here
    if (!s.looted && Math.abs(s.x - me.x) < 14) {
      g.fillStyle = 'rgba(20,12,30,0.75)'; g.font = '600 13px Nunito, sans-serif'; g.textAlign = 'center';
      const label = { house: 'House', church: 'Church', store: 'General store', sheriff: 'Sheriff', bank: 'Bank', barn: 'Barn', mine: 'Old mine', wagon: 'Wagon', coalpile: 'Coal pile', coalcar: 'Lost coal wagon', saloon: 'Saloon', graveyard: 'Graveyard' }[s.kind];
      const tw = g.measureText(label).width + 16;
      g.fillRect(x - tw / 2, y - 150 * k - 22, tw, 20);
      g.fillStyle = '#fff'; g.fillText(label, x, y - 150 * k - 8);
    }
  }

  function station(b, light) {
    const bx = b.km * 1000;
    const x0 = sx(bx - 70); const x1 = sx(bx + 70);
    if (x1 < -50 || x0 > W + 50) return;
    const y = gy();
    const haven = b.land === 'haven';
    // platform and roof
    g.fillStyle = '#7a6a5a'; g.fillRect(x0, y - 0.9 * S, x1 - x0, 0.9 * S);
    g.fillStyle = '#5a4a3a'; g.fillRect(x0, y - 0.9 * S, x1 - x0, 0.15 * S);
    const rx0 = sx(bx - 40); const rx1 = sx(bx + 20);
    g.fillStyle = haven ? '#2f9e5a' : '#8f3a2a';
    g.beginPath(); g.moveTo(rx0 - S, y - 6.4 * S); g.lineTo(rx1 + S, y - 6.4 * S); g.lineTo(rx1, y - 7.6 * S); g.lineTo(rx0, y - 7.6 * S); g.fill();
    g.fillStyle = '#3b2a1e';
    for (let k = 0; k <= 4; k++) g.fillRect(lerp(rx0, rx1, k / 4) - 0.15 * S, y - 6.4 * S, 0.3 * S, 5.5 * S);
    // name board
    g.fillStyle = '#f4ead2'; const mx = sx(bx - 10); g.fillRect(mx - 5 * S, y - 9.6 * S, 10 * S, 1.8 * S);
    g.strokeStyle = '#3b2a1e'; g.lineWidth = 3; g.strokeRect(mx - 5 * S, y - 9.6 * S, 10 * S, 1.8 * S);
    g.fillStyle = '#3b2a1e'; g.font = `800 ${Math.round(S * 0.95)}px Rubik, sans-serif`; g.textAlign = 'center';
    g.fillText(b.name.toUpperCase(), mx, y - 8.35 * S);
    g.font = `700 ${Math.round(S * 0.6)}px Nunito, sans-serif`;
    g.fillStyle = '#f4ead2';
    g.fillText(b.km === 60 ? 'THE LAST STATION' : `BASE ${BASES.indexOf(b)} OF 6, ${b.km} KM`, mx, y - 10.1 * S);
    // lamps
    for (const lx of [bx - 60, bx - 20, bx + 30, bx + 60]) {
      const px = sx(lx);
      g.fillStyle = '#2a2420'; g.fillRect(px - 2, y - 5 * S, 4, 5 * S);
      g.fillStyle = light < 0.5 ? '#ffe28a' : '#d9d0b0'; g.beginPath(); g.arc(px, y - 5 * S, 0.35 * S, 0, 7); g.fill();
    }
    // a fence beyond the base, so the train knows where to stop
    if (!reached.has(b.km)) {
      const fx0 = sx(bx + 2);
      g.fillStyle = '#e2384d'; g.fillRect(fx0, y - 2.2 * S, 0.5 * S, 2.2 * S);
      g.fillStyle = '#fff'; g.fillRect(fx0 - 1.5 * S, y - 2 * S, 3.5 * S, 0.5 * S);
    }
    if (haven) {
      g.fillStyle = '#ffcd1f'; g.font = `900 ${Math.round(S * 1.5)}px Rubik, sans-serif`;
      g.fillText('HAVEN', sx(bx + 45), y - 11 * S);
    }
  }

  function trainDraw(light) {
    const x0 = sx(train.x); const y = gy();
    const wheelA = (train.dist / 0.45) % (Math.PI * 2);
    const wheel = (wx, r, col = '#2a2222') => {
      g.fillStyle = col; g.beginPath(); g.arc(wx, y - r, r, 0, 7); g.fill();
      g.strokeStyle = '#8a8a8a'; g.lineWidth = 2; g.beginPath(); g.moveTo(wx, y - r); g.lineTo(wx + Math.cos(wheelA) * r * 0.8, y - r + Math.sin(wheelA) * r * 0.8); g.stroke();
    };
    // flatcar
    g.fillStyle = '#6b4426'; g.fillRect(x0 + FLAT[0] * S, y - DECK * S, (FLAT[1] - FLAT[0]) * S, 0.45 * S);
    g.fillStyle = '#4a2f1c'; for (let k = 0; k < 11; k++) g.fillRect(x0 + (FLAT[0] + k) * S, y - DECK * S, 1, 0.45 * S);
    g.fillStyle = '#3b2a1e'; for (const px of [0.4, 10.2]) g.fillRect(x0 + px * S, y - (DECK + 0.9) * S, 0.25 * S, 0.9 * S);
    g.fillRect(x0 + 0.4 * S, y - (DECK + 0.9) * S, 10 * S, 0.12 * S);
    [1.6, 3, 8, 9.4].forEach((k) => wheel(x0 + k * S, 0.45 * S));
    // tender, piled with as much coal as there is fuel
    g.fillStyle = '#2c2c34'; g.fillRect(x0 + TENDER[0] * S, y - 2.9 * S, (TENDER[1] - TENDER[0]) * S, 2.2 * S);
    g.fillStyle = '#1a1a1f'; const pile = run.fuel / 100;
    g.beginPath(); g.moveTo(x0 + (TENDER[0] + 0.3) * S, y - 2.9 * S); g.quadraticCurveTo(x0 + (TENDER[0] + 2.8) * S, y - (2.9 + 1.6 * pile) * S, x0 + (TENDER[1] - 0.3) * S, y - 2.9 * S); g.fill();
    g.fillStyle = '#ffcd1f'; g.font = `800 ${Math.round(S * 0.55)}px Rubik, sans-serif`; g.textAlign = 'center';
    g.fillText('QZ', x0 + (TENDER[0] + 2.8) * S, y - 1.6 * S);
    [12.6, 13.8, 15.2, 16.4].forEach((k) => wheel(x0 + k * S, 0.45 * S));
    // the locomotive
    const L = x0 + LOCO[0] * S;
    g.fillStyle = '#3a1f1f'; g.fillRect(L, y - 4.4 * S, 4.2 * S, 3.7 * S);          // cab
    g.fillStyle = '#5a2a2a'; g.fillRect(L - 0.3 * S, y - 4.8 * S, 4.8 * S, 0.5 * S); // cab roof
    g.fillStyle = light < 0.5 ? '#ffd36b' : '#2c2433'; g.fillRect(L + 1 * S, y - 3.9 * S, 2 * S, 1.2 * S);
    const bx = L + 4.2 * S; const bl = 8.2 * S;
    const boil = g.createLinearGradient(0, y - 3.6 * S, 0, y - 1 * S);
    boil.addColorStop(0, '#4a4a55'); boil.addColorStop(0.5, '#23232a'); boil.addColorStop(1, '#14141a');
    g.fillStyle = boil; g.fillRect(bx, y - 3.5 * S, bl, 2.5 * S);
    g.fillStyle = '#c9a227'; for (const k of [0.25, 0.55, 0.85]) g.fillRect(bx + bl * k, y - 3.5 * S, 0.18 * S, 2.5 * S);
    g.fillStyle = '#1e1e24'; g.fillRect(bx + bl - 2.4 * S, y - 5.3 * S, 0.9 * S, 1.8 * S);   // chimney
    g.fillRect(bx + bl - 2.65 * S, y - 5.6 * S, 1.4 * S, 0.4 * S);
    g.fillStyle = '#c9a227'; g.beginPath(); g.arc(bx + bl * 0.45, y - 3.6 * S, 0.5 * S, Math.PI, 0); g.fill(); // dome
    g.fillStyle = '#e2384d'; g.beginPath(); g.moveTo(bx + bl, y - 1.0 * S); g.lineTo(bx + bl + 1.2 * S, y - 0.1 * S); g.lineTo(bx + bl, y - 0.1 * S); g.fill(); // cowcatcher
    g.fillStyle = '#ffe28a'; g.beginPath(); g.arc(bx + bl + 0.1 * S, y - 3.0 * S, 0.38 * S, 0, 7); g.fill();
    [[18.8, 0.45], [20.8, 0.95], [23.2, 0.95], [25.6, 0.95], [28.4, 0.45]].forEach(([k, r]) => wheel(x0 + k * S, r * S, k > 20 && k < 26 ? '#8f1d1d' : '#2a2222'));
    // the rods
    const rx = Math.cos(wheelA) * 0.6 * S; const ry = Math.sin(wheelA) * 0.6 * S;
    g.strokeStyle = '#b5b5b5'; g.lineWidth = Math.max(2, 0.14 * S);
    g.beginPath(); g.moveTo(x0 + 20.8 * S + rx, y - 0.95 * S + ry); g.lineTo(x0 + 25.6 * S + rx, y - 0.95 * S + ry); g.stroke();
    // a sign of who's driving
    if (train.throttle > 0) { g.fillStyle = 'rgba(255,140,40,0.8)'; g.fillRect(L + 0.2 * S, y - 1.4 * S, 0.8 * S, 0.5 * S); }
  }

  function personDraw() {
    const x = sx(me.x); const y = sy(me.y);
    const s = S / 18;
    g.save(); g.translate(x, y); g.scale(me.dir * s, s);
    if (me.hurtT > 0) g.globalAlpha = 0.6 + 0.4 * Math.sin(me.hurtT * 60);
    const step = Math.sin(me.walk) * 6;
    // legs and body
    g.fillStyle = '#3b2a5a'; g.fillRect(-6 + step * 0.3, -14, 5, 14); g.fillRect(1 - step * 0.3, -14, 5, 14);
    g.fillStyle = '#6b3a22'; g.fillRect(-8, -30, 16, 17);
    g.fillStyle = '#c9a227'; g.fillRect(-8, -16, 16, 3);
    // the gun or the swing
    const w = run.weapon;
    g.save(); g.translate(5, -24);
    if (me.swing > 0) g.rotate(-1.2 + (0.25 - me.swing) * 9);
    if (w === 'axe') { g.fillStyle = '#6b4426'; g.fillRect(0, -2, 18, 3); g.fillStyle = '#c9d1d9'; g.fillRect(14, -7, 6, 10); }
    else if (w === 'fists') { g.fillStyle = '#f2c9a0'; g.beginPath(); g.arc(me.swing > 0 ? 12 : 6, 0, 3.5, 0, 7); g.fill(); }
    else {
      const len = w === 'rifle' ? 22 : w === 'shotgun' ? 18 : 11;
      g.fillStyle = '#2a2a30'; g.fillRect(0, -2, len, 4);
      g.fillStyle = '#6b4426'; g.fillRect(-2, 0, 6, w === 'revolver' ? 6 : 4);
      if (me.flash > 0) { g.fillStyle = '#ffe45c'; g.beginPath(); g.moveTo(len, -6); g.lineTo(len + 12, 0); g.lineTo(len, 6); g.fill(); }
    }
    g.restore();
    // the head is your blook
    if (face && face.complete && face.naturalWidth) g.drawImage(face, -11, -52, 22, 22);
    else { g.fillStyle = '#f2c9a0'; g.fillRect(-9, -48, 18, 18); }
    // a cowboy hat on top
    g.fillStyle = '#8a5a2b'; g.fillRect(-14, -52, 28, 3); g.fillRect(-8, -60, 16, 9);
    g.restore();
    if (me.fly) { g.fillStyle = '#7cf'; g.font = `700 ${Math.round(S * 0.55)}px Nunito, sans-serif`; g.textAlign = 'center'; g.fillText('ADMIN FLY', x, y - S * 3.6); }
    if (me.search) {
      const f = me.search.t / me.search.need;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x - S * 1.5, y - S * 4, S * 3, S * 0.4);
      g.fillStyle = '#ffcd1f'; g.fillRect(x - S * 1.5, y - S * 4, S * 3 * f, S * 0.4);
    }
  }

  const ZCOL = { walker: ['#6f9a5b', '#4b6b3d'], runner: ['#8fb36b', '#5c7a40'], miner: ['#7a8f6a', '#4f5e45'], brute: ['#5d7a4f', '#3d5233'], outlaw: ['#7e8c6c', '#3b2a1e'] };
  function zombieDraw(z) {
    if (z.kind === 'werewolf') { wolfDraw(z); return; }
    const x = sx(z.x); if (x < -60 || x > W + 60) return;
    const big = z.kind === 'brute' ? 1.45 : 1;
    const s = S / 18 * big;
    const dir = me.x >= z.x ? 1 : -1;
    const [skin, cloth] = ZCOL[z.kind];
    let rise = 1; let alpha = 1;
    if (z.state === 'rise') rise = clamp(z.t / 1.1, 0, 1);
    if (z.state === 'dead') { alpha = 1 - z.t / 1.2; }
    g.save(); g.translate(x, gy()); g.globalAlpha = alpha;
    if (z.state === 'rise') { g.beginPath(); g.rect(-30 * s, -80 * s, 60 * s, 80 * s); g.clip(); g.translate(0, (1 - rise) * 60 * s); }
    if (z.state === 'dead') g.rotate(dir * -Math.min(1.4, z.t * 3));
    g.scale(dir * s, s);
    const t = z.t * (ZOMBIES[z.kind].speed * 2.2) + z.wob;
    const lean = z.kind === 'runner' ? 0.35 : 0.15;
    g.fillStyle = '#2b2b33'; g.fillRect(-6 + Math.sin(t) * 3, -14, 5, 14); g.fillRect(1 - Math.sin(t) * 3, -14, 5, 14);
    g.rotate(lean);
    g.fillStyle = z.hit > 0 ? '#ffffff' : cloth; g.fillRect(-8, -31, 16, 18);
    g.fillStyle = z.hit > 0 ? '#ffffff' : skin;
    g.fillRect(4, -29 + Math.sin(t * 0.7) * 2, 16, 4); g.fillRect(2, -24 + Math.cos(t * 0.7) * 2, 16, 4); // arms out
    g.fillRect(-8, -47, 17, 16);
    if (z.kind === 'miner') { g.fillStyle = '#ffb21f'; g.fillRect(-9, -51, 19, 5); g.fillStyle = '#fff6c4'; g.beginPath(); g.arc(5, -49, 2.5, 0, 7); g.fill(); }
    if (z.kind === 'outlaw') { g.fillStyle = '#3b2a1e'; g.fillRect(-13, -49, 26, 3); g.fillRect(-7, -56, 14, 8); g.fillStyle = '#e2384d'; g.fillRect(-8, -38, 17, 4); }
    g.fillStyle = '#ff3b3b'; g.fillRect(2, -42, 3, 3); g.fillRect(-3, -42, 3, 3);
    g.fillStyle = '#1d1a1a'; g.fillRect(-1, -35, 7, 2);
    g.restore();
    g.globalAlpha = 1;
    if (z.hp < z.max && z.state !== 'dead') {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - S, gy() - 62 * s, S * 2, 4);
      g.fillStyle = '#ff4772'; g.fillRect(x - S, gy() - 62 * s, S * 2 * Math.max(0, z.hp / z.max), 4);
    }
  }

  // the Werewolf Baron: a big blocky wolf in the rags of a rich man's suit
  function wolfDraw(z) {
    const x = sx(z.x); const s = S / 18 * 2;
    const dir = me.x >= z.x ? 1 : -1;
    g.save(); g.translate(x, sy(z.y || 0));
    if (z.state === 'dead') { g.globalAlpha = Math.max(0, 1 - z.t / 6); g.rotate(-dir * Math.min(1.5, z.t * 1.5)); }
    g.scale(dir * s, s);
    const t = z.t * 6; const hit = z.hit > 0;
    const fur = hit ? '#ffffff' : '#4a3a34'; const dark = hit ? '#ffffff' : '#2e2420';
    g.fillStyle = dark; g.fillRect(-11 + Math.sin(t) * 3, -18, 9, 18); g.fillRect(3 - Math.sin(t) * 3, -18, 9, 18);
    g.fillStyle = '#3b2a5a'; g.fillRect(-13, -22, 26, 6);                  // torn trousers
    g.save(); g.rotate(0.25);
    g.fillStyle = fur; g.fillRect(-14, -48, 28, 28);
    g.fillStyle = '#5a2a3a'; g.fillRect(-14, -48, 9, 24);                  // a scrap of red waistcoat
    g.fillStyle = '#ffcd1f'; g.fillRect(-8, -38, 3, 3);
    const reach = z.claw > 0 ? 10 : 0;
    g.fillStyle = fur; g.fillRect(8, -46, 18 + reach, 7); g.fillRect(6, -36, 16 + reach, 7);
    g.fillStyle = '#e9e3d6'; for (const yy of [-46, -36]) for (let k = 0; k < 3; k++) g.fillRect(24 + reach + k * 0, yy + k * 2.3, 5, 1.6);
    g.fillStyle = fur; g.fillRect(-11, -68, 22, 21);                        // head
    g.fillRect(6, -60, 14, 10);                                             // snout
    g.fillStyle = '#1a1414'; g.fillRect(18, -60, 3, 3);
    g.fillStyle = dark; g.beginPath(); g.moveTo(-10, -68); g.lineTo(-6, -80); g.lineTo(-2, -68); g.fill(); g.beginPath(); g.moveTo(2, -68); g.lineTo(6, -80); g.lineTo(10, -68); g.fill();
    g.fillStyle = '#ffe45c'; g.shadowColor = '#ffe45c'; g.shadowBlur = 10; g.fillRect(3, -64, 4, 3); g.shadowBlur = 0;
    g.fillStyle = '#fff'; g.fillRect(8, -51, 2, 3); g.fillRect(13, -51, 2, 3);
    // what is left of the top hat
    g.fillStyle = '#17131a'; g.fillRect(-12, -71, 20, 3); g.fillRect(-8, -80, 12, 10);
    g.restore(); g.restore(); g.globalAlpha = 1;
  }

  function night(light) {
    if (light >= 0.98) return;
    const w = shade.width; const h = shade.height; const k = w / W;
    sg.globalCompositeOperation = 'source-over';
    sg.clearRect(0, 0, w, h);
    sg.fillStyle = `rgba(6,8,28,${0.78 * (1 - light)})`;
    sg.fillRect(0, 0, w, h);
    sg.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a = 1) => {
      const grd = sg.createRadialGradient(x * k, y * k, 0, x * k, y * k, r * k);
      grd.addColorStop(0, `rgba(0,0,0,${a})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
      sg.fillStyle = grd; sg.beginPath(); sg.arc(x * k, y * k, r * k, 0, 7); sg.fill();
    };
    // the headlight throws a long beam ahead
    const hx = sx(train.x + LEN + 0.1); const hy = gy() - 3 * S;
    sg.save(); sg.beginPath(); sg.moveTo(hx * k, hy * k); sg.lineTo((hx + 30 * S) * k, (hy - 4 * S) * k); sg.lineTo((hx + 30 * S) * k, (gy() + 1 * S) * k); sg.closePath();
    const beam = sg.createLinearGradient(hx * k, 0, (hx + 30 * S) * k, 0);
    beam.addColorStop(0, 'rgba(0,0,0,0.95)'); beam.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = beam; sg.fill(); sg.restore();
    hole(hx, hy, 3 * S);
    hole(sx(me.x), sy(me.y + 1.2), 6.5 * S, 0.9);
    hole(sx(train.x + LOCO[0] + 1.5), gy() - 3.3 * S, 3 * S, 0.7);
    for (const b of BASES) for (const lx of [-60, -20, 30, 60]) hole(sx(b.km * 1000 + lx), gy() - 5 * S, 7 * S, 0.9);
    for (const s of nearSites()) if (!s.looted) hole(sx(s.x - 2), gy() - 3.5 * S, 3 * S, 0.5);
    for (const p of fx) if (p.col === '#ffb21f' || p.col === '#ff5a2a') hole(sx(p.x), sy(p.y), 2 * S, 0.6);
    if (me.flash > 0) hole(sx(me.x + me.dir), sy(me.y + 1.3), 8 * S, 1);
    g.drawImage(shade, 0, 0, W, H);
  }

  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const light = lightAt(run.time);
    const land = landAt(camX);
    if (shake > 0) g.translate((Math.random() - 0.5) * shake * 12, (Math.random() - 0.5) * shake * 12);
    sky(land, light);
    const dim = (c) => mix(c.startsWith('rgb') ? '#777777' : c, '#141830', (1 - light) * 0.6);
    const col = (c) => (c.startsWith('rgb') ? c : dim(c));
    ridge(0.08, gy() * 0.62, gy() * 0.22, col(land.far), 1.3, 0.6);
    ridge(0.22, gy() * 0.8, gy() * 0.14, col(land.mid), 4.1, 1);
    // plants in the middle distance
    const pcol = col(land.dirt);
    const step = 9; const first = Math.floor((camX * 0.55 - W / S) / step);
    for (let i = first; i < first + (W / S) * 2 / step + 4; i++) {
      if (hash(i) < 0.45) continue;
      const wx = i * step + hash(i + 9) * step;
      const px = (wx - camX * 0.55) * S + W / 2;
      plant(land.plant, px, gy() - S * 0.6, S / 22 * (0.7 + hash(i + 3) * 0.6), pcol);
    }
    // ground
    g.fillStyle = col(land.ground); g.fillRect(-20, gy() - S * 0.6, W + 40, H);
    g.fillStyle = col(land.dirt); g.fillRect(-20, gy() + S * 0.3, W + 40, H);
    for (const s of nearSites()) building(s, light);
    for (const b of BASES) station(b, light);
    // the track
    g.fillStyle = '#6b5a4a'; g.fillRect(-20, gy() - S * 0.12, W + 40, S * 0.45);
    g.fillStyle = '#4a3324';
    const t0 = Math.floor((camX - W / S / 2) / 1.2) - 1;
    for (let i = t0; i < t0 + W / S / 1.2 + 3; i++) g.fillRect(sx(i * 1.2), gy() - S * 0.05, S * 0.55, S * 0.22);
    g.fillStyle = '#9aa0a8'; g.fillRect(-20, gy() - S * 0.16, W + 40, S * 0.12);
    // distance posts every kilometre
    for (let km = Math.floor((camX - W / S) / 1000); km <= Math.ceil((camX + W / S) / 1000); km++) {
      const px = sx(km * 1000); if (px < -40 || px > W + 40 || km < 0 || km > 60) continue;
      g.fillStyle = '#f4ead2'; g.fillRect(px - 2, gy() - S * 1.6, 4, S * 1.6);
      g.fillStyle = '#3b2a1e'; g.fillRect(px - S * 0.8, gy() - S * 2.4, S * 1.6, S * 0.9);
      g.fillStyle = '#ffcd1f'; g.font = `800 ${Math.round(S * 0.55)}px Rubik, sans-serif`; g.textAlign = 'center'; g.fillText(`${km}`, px, gy() - S * 1.75);
    }
    // smoke behind, then the train, the walkers and you
    for (const p of fx) if (p.col === 'smoke') { g.fillStyle = `rgba(${light < 0.5 ? '90,90,110' : '235,235,240'},${0.55 * (1 - p.t / 2.4)})`; g.beginPath(); g.arc(sx(p.x), sy(p.y), p.r * S, 0, 7); g.fill(); }
    trainDraw(light);
    for (const z of zs) zombieDraw(z);
    for (const b of bombs) { g.fillStyle = '#e2384d'; g.fillRect(sx(b.x) - 3, sy(b.y) - 8, 6, 14); g.fillStyle = '#ffe45c'; g.fillRect(sx(b.x) - 1, sy(b.y) - 12, 2, 4); }
    personDraw();
    for (const s of shots) { g.strokeStyle = `rgba(255,230,140,${1 - s.t / 0.09})`; g.lineWidth = 2; g.beginPath(); g.moveTo(sx(s.x1), sy(s.y1)); g.lineTo(sx(s.x2), sy(s.y2)); g.stroke(); }
    night(light);
    for (const p of fx) {
      if (p.col === 'smoke') continue;
      const a = 1 - p.t / p.life;
      if (p.text) { g.globalAlpha = a; g.fillStyle = p.col; g.font = `900 ${Math.round(S * 0.8)}px Rubik, sans-serif`; g.textAlign = 'center'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3; g.strokeText(p.text, sx(p.x), sy(p.y)); g.fillText(p.text, sx(p.x), sy(p.y)); g.globalAlpha = 1; continue; }
      g.globalAlpha = a; g.fillStyle = p.col; g.beginPath(); g.arc(sx(p.x), sy(p.y), p.r * S, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    if (flashT > 0) { g.fillStyle = `rgba(220,230,255,${flashT * 2})`; g.fillRect(0, 0, W, H); }
    if (me.hurtT > 0) { const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.9); v.addColorStop(0, 'rgba(255,0,40,0)'); v.addColorStop(1, `rgba(255,0,40,${me.hurtT})`); g.fillStyle = v; g.fillRect(0, 0, W, H); }
  }

  function hud() {
    const w = WEAPONS[run.weapon];
    const nb = nextBase();
    onHud({
      m: run.m, km: run.m / 1000, hp: me.hp, fuel: run.fuel, cash: run.cash, loot: run.loot, ammo: run.ammo,
      mag: w.kind === 'gun' ? run.mag[run.weapon] || 0 : null, magMax: w.mag || 0, reloading: me.reloading > 0,
      weapon: run.weapon, weapons: run.weapons, bag: run.bag, speed: train.v, throttle: train.throttle,
      onTrain: me.onTrain, night: isNight(run.time), light: lightAt(run.time), prompt: prompt(), fly: me.fly,
      next: nb ? { name: nb.name, left: Math.max(0, nb.km * 1000 - (train.x + LEN)) } : null, kills: run.kills,
      boss: boss ? { hp: Math.max(0, boss.hp), max: boss.max } : null,
    });
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    if (!paused && !dead) step(dt);
    draw();
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; hud(); }
  }

  return {
    start() { raf = requestAnimationFrame(frame); },
    stop() {
      cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
      canvas.removeEventListener('mousedown', click);
    },
    pause(v) { paused = v; keys.clear(); held.left = held.right = held.up = held.down = false; },
    held, use, attack, jump, reload, feed, heal, dynamite, pickWeapon, setThrottle, throttle, toggleFly,
    // a base sends you on your way with a full heart
    healFull() { me.hp = 100; run.hp = 100; },
    startBoss,
    // rest at a base until the sun is up
    restUntilMorning() { const t = ((run.time % 360) + 360) % 360; run.time += (360 - t) + 5; zs.length = 0; },
    _hurtBoss(n) { if (boss) hurtZombie(boss, n); },
    get state() { return { run, train: { ...train }, me: { ...me }, zombies: zs.length }; },
    // for tests: jump the train to a distance
    _warp(m) { for (const b of BASES) if (b.km * 1000 < m) { reached.add(b.km); run.base = BASES.indexOf(b); } train.x = m - LEN; me.x = train.x + 14; me.onTrain = true; me.y = DECK; camX = me.x; run.m = Math.max(run.m, m); },
    _kill() { me.hp = 0; die(); },
  };
}
