// films3d.js — the Wild Rails films in 3D, shot in the game's own world.
//
// The opening (38 s): Baron Ashford's gold is stolen by the dead; under the
// full moon he turns into a werewolf and takes Haven, the end of the line.
// Then your train at Dusty Junction, and the title.
// The face-off (8 s): you, then him, then FIGHT.
// The ending (31 s): he falls; you sell him for $1,000; the King of Haven
// thanks you; you ride on and find the first base again; the dead circle
// round you like guards and you rise into the sky; 1,000 Quickzy coins and
// the Wild Rails badge.
// Skip works at any moment (the button, Esc, Enter or Space). If 3D can't
// start, the 2D films in cutscene.js play instead.

import { h } from '../../ui/dom.js';
import { blookImage } from '../../ui/blooks.js';
import { wildBadge } from '../../ui/badges.js';
import { wildSfx } from '../sound.js';
import { loadThree } from '../arcade/three.js';
import { makeWorld, makeTrain, makeChar, DECK, TRAIN_LEN } from './world3d.js';
import { playWildIntro as intro2D, playBossIntro as boss2D, playWildEnding as ending2D } from './cutscene.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const lerp = (a, b, k) => a + (b - a) * k;

const HAVEN = 60000;
const JUNCTION = 0;

/* ------------------------------------------------------------ the runner */

function film(len, label, build, fallback) {
  return Promise.all([loadThree(), document.fonts?.load('64px Rye').catch(() => null)]).then(([T]) => new Promise((resolve) => {
    const canvas = h('canvas', { class: 'wrc-canvas' });
    const cap = h('div', { class: 'wrc-cap' });
    const over = h('div', { class: 'wrc3-over' });
    const skip = h('button', { class: 'wrc-skip', type: 'button' }, 'Skip ⏭');
    const bars = h('div', { class: 'wrc3-bars' });
    const flashEl = h('div', { class: 'wrc3-flash' });
    const el = h('div', { class: 'wrc is-3d', role: 'dialog', 'aria-label': label }, canvas, h('div', { class: 'wr-grade' }), bars, flashEl, over, cap, skip);
    document.body.append(el);
    let W;
    try { W = makeWorld(T, canvas, { shadows: true, far: 1100 }); } catch (e) { el.remove(); resolve(fallback()); return; }
    const k = { T, W, t: 0, dt: 0, fired: new Set(), over };
    // a light the films aim at whoever matters in a shot
    k.key = new T.PointLight(0xffd6a8, 0, 26, 1.4);
    W.scene.add(k.key);
    k.light = (x, y, z, power = 40, color = 0xffd6a8) => { k.key.position.set(x, y, z); k.key.intensity = power; k.key.color.set(color); };
    let lastCap = null; let raf = 0; let t0 = 0; let done = false;
    k.at = (time, id, fn) => { if (k.t >= time && !k.fired.has(id)) { k.fired.add(id); fn(); } };
    k.caption = (text, cls = '') => {
      if (text === lastCap) return;
      lastCap = text;
      cap.className = `wrc-cap ${cls}`;
      cap.replaceChildren(...(text ? [h('span', { class: 'wrc-line' }, text)] : []));
    };
    k.flash = (strength = 1) => { flashEl.style.transition = 'none'; flashEl.style.opacity = String(strength); requestAnimationFrame(() => { flashEl.style.transition = 'opacity .6s'; flashEl.style.opacity = '0'; }); };
    k.cut = () => k.flash(0.6);
    const render = build(k);
    const size = () => W.resize();
    window.addEventListener('resize', size);
    size();
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      window.removeEventListener('keydown', key);
      el.classList.add('is-out');
      setTimeout(() => { el.remove(); W.dispose(); resolve(); }, 450);
    };
    const key = (e) => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', key);
    skip.addEventListener('click', finish);
    window.__quickzyCutscene = { skip: finish, time: () => k.t, label, three: true };
    const rec = window.__quickzyCapture;   // a frame-by-frame recording steps the film itself
    function frame(now) {
      if (!rec) raf = requestAnimationFrame(frame);
      if (!t0) t0 = now;
      const prev = k.t;
      k.t = rec ? prev + 1 / rec.fps : (now - t0) / 1000;
      if (rec) rec.t += 1 / rec.fps;
      k.dt = Math.min(0.05, k.t - prev);
      try { render(k); } catch (e) { console.warn('film', e); }
      W.stepFx(k.dt);
      W.render();
      if (k.t > len) finish();
    }
    if (rec) rec.step = () => { if (!done) frame(0); }; else raf = requestAnimationFrame(frame);
  })).catch(() => fallback());
}

/* ------------------------------------------------------------ props */

function goldPile(T, W, x, z, n = 14) {
  const g = new T.Group();
  const geo = new T.BoxGeometry(0.5, 0.22, 0.26);
  for (let i = 0; i < n; i++) {
    const m = new T.Mesh(geo, W.M.gold);
    const row = Math.floor(i / 5);
    m.position.set((i % 5) * 0.52 - 1 + row * 0.26, 0.11 + row * 0.22, (row % 2) * 0.2);
    m.castShadow = true; g.add(m);
  }
  g.position.set(x, 0, z);
  W.scene.add(g);
  return g;
}
function mansion(T, W, x, z) {
  const g = new T.Group();
  const box = (w, hh, d, m, px, py, pz) => { const o = new T.Mesh(new T.BoxGeometry(w, hh, d), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  box(18, 9, 10, W.M.brick, 0, 4.5, 0);
  box(19, 0.6, 11, W.M.stone, 0, 9.2, 0);
  box(6, 13, 6, W.M.brick, -9, 6.5, 0);
  const roof = new T.Mesh(new T.ConeGeometry(4.8, 5, 4), W.M.roof); roof.position.set(-9, 15.5, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const wnd = new T.Mesh(new T.BoxGeometry(1.2, 1.8, 0.1), W.M.glassLit); wnd.position.set(-5 + i * 3.6, 2.6 + j * 4, 5.05); g.add(wnd); }
  for (let i = 0; i < 4; i++) box(0.7, 7, 0.7, W.M.whiteWood, -4.5 + i * 3, 3.5, 6.2);
  box(12, 0.5, 2.6, W.M.stone, 0, 0.25, 6.4);
  g.position.set(x, 0, z);
  W.scene.add(g);
  return g;
}
function moonDisc(T, W) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const halo = g.createRadialGradient(128, 128, 40, 128, 128, 128); halo.addColorStop(0, 'rgba(255,230,220,.8)'); halo.addColorStop(1, 'rgba(255,200,180,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff4ea'; g.beginPath(); g.arc(128, 128, 60, 0, 7); g.fill();
  g.fillStyle = 'rgba(170,150,160,.45)';
  for (const [x, y, r] of [[105, 110, 14], [150, 140, 9], [130, 92, 6], [118, 150, 8]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, fog: false, depthWrite: false }));
  W.scene.add(s);
  return s;
}
function beam(T, W) {
  const m = new T.Mesh(new T.CylinderGeometry(1.4, 2.4, 60, 24, 1, true), new T.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  W.scene.add(m);
  return m;
}
const place = (c, x, y, z, ry = 0) => { c.group.position.set(x, y, z); c.group.rotation.y = ry; return c; };
function shoot(k, from, to, look, lookTo, t) {
  const { T, W } = k;
  const e = ease(clamp(t, 0, 1));
  // a hand-held feel: slow drift on a few out-of-step waves, never a dead-still camera
  const q = k.t, hand = k.steady ? 0.3 : 1;
  const dx = (Math.sin(q * 0.9) * 0.05 + Math.sin(q * 2.3 + 1) * 0.02) * hand;
  const dy = (Math.sin(q * 1.3 + 2) * 0.04 + Math.sin(q * 3.1) * 0.012) * hand;
  W.camera.position.set(lerp(from[0], to[0], e) + dx, lerp(from[1], to[1], e) + dy, lerp(from[2], to[2], e) + dx * 0.5);
  W.camera.lookAt(new T.Vector3(lerp(look[0], lookTo[0], e) + dx * 0.4, lerp(look[1], lookTo[1], e) + dy * 0.5, lerp(look[2], lookTo[2], e)));
}
function title(k, big, sub, a) {
  if (!k.titleEl) { k.titleEl = h('div', { class: 'wrc3-title' }, h('b', {}, big), sub ? h('small', {}, sub) : null); k.over.append(k.titleEl); }
  k.titleEl.style.opacity = String(a);
  k.titleEl.style.transform = `scale(${1.15 - a * 0.15})`;
}

/* ------------------------------------------------------------ the opening */

export const INTRO3D_LEN = 38;
export function playWildIntro({ face = 'cowboy' } = {}) {
  return film(INTRO3D_LEN, 'Wild Rails: the story', (k) => {
    const { T, W } = k;
    const MX = HAVEN + 70;
    W.update(MX, [], true); W.update(HAVEN, [], true);
    // the mansion stands behind the Baron, its porch facing the line and the camera
    const house = mansion(T, W, MX, 27.5); house.rotation.y = Math.PI;
    const gold = [goldPile(T, W, MX - 3, 13.4), goldPile(T, W, MX + 2.5, 13.8, 10), goldPile(T, W, MX + 0.5, 12, 8)];
    const baron = place(makeChar(T, 'baron'), MX, 0, 15.6, Math.PI);
    W.scene.add(baron.group);
    const wolf = makeWolfAt(k, MX, 15.6);
    wolf.group.visible = false;
    const dead = [];
    for (let i = 0; i < 7; i++) { const z = place(makeChar(T, ['walker', 'runner', 'outlaw', 'brute', 'miner'][i % 5]), MX - 30 + i * 3, -2, 2 + (i % 3) * 2, Math.PI / 2); z.hold('gold'); W.scene.add(z.group); dead.push(z); }
    const moon = moonDisc(T, W);
    // the train at Dusty Junction, for later
    const train = makeTrain(T, W.M); train.group.position.x = JUNCTION - TRAIN_LEN + 6; W.scene.add(train.group);
    const hero = makeChar(T, 'you', { face: blookImage(face) }); hero.hold('revolver'); train.group.add(hero.group); hero.group.position.set(8, DECK, 0.4); hero.group.rotation.y = Math.PI / 2;
    let warmed = false;

    return () => {
      const t = k.t;
      // 0 – 6: the Baron and his gold, at dusk
      if (t < 6) {
        k.caption('Haven, the end of the line. Baron Ashford owned all of it.');
        W.setSky(new T.Vector3(MX, 0, 15), 0.55, 0.85);
        k.light(MX + 2, 3.2, 9, 18, 0xffc890);
        shoot(k, [MX - 7, 1.8, 4.5], [MX - 2.2, 1.6, 9.2], [MX - 1, 1.4, 15], [MX, 1.55, 15.6], seg(t, 0, 6));
        baron.pose({ walk: t * 2, wave: seg(t, 3, 6) > 0 ? t : 0 });
        baron.group.rotation.y = Math.PI + Math.sin(t * 0.7) * 0.35;
        for (const g of gold) g.rotation.y = 0;
      } else if (t < 12) {
        // 6 – 12: the dead come and carry the gold away
        k.at(6, 'cut1', () => { k.cut(); wildSfx('groan'); });
        k.at(8.5, 'grab', () => { gold.forEach((g) => { g.visible = false; }); wildSfx('sting'); });
        k.caption(t < 8.5 ? 'Until the night the dead came for his gold.' : 'They took every last bar.');
        W.setSky(new T.Vector3(MX, 0, 15), 0.12, 0.95);
        k.light(MX, 3.4, 19, 32, 0xffb070);   // lamplight from the porch
        shoot(k, [MX + 13, 2.6, 1.5], [MX + 9, 2.1, 4.5], [MX - 8, 1.2, 10], [MX - 1, 1.2, 12], seg(t, 6, 12));
        dead.forEach((z, i) => {
          const p = seg(t, 6 + i * 0.2, 8.5);
          const back = seg(t, 8.6, 12);
          z.group.position.set(lerp(MX - 30 + i * 3, MX - 3 + i, p) - back * 30, 0, lerp(2 + (i % 3) * 2, 12 + (i % 2), p) - back * 6);
          z.group.rotation.y = back > 0 ? -Math.PI / 2 : Math.PI / 2 * 0.6;
          z.pose({ walk: t * 5 + i, moving: 1 });
          z.hold(back > 0 ? 'gold' : null);
        });
        baron.group.rotation.y = -Math.PI / 2 + 0.5;
        baron.pose({ swing: Math.abs(Math.sin(t * 4)) * seg(t, 8.5, 9) });
      } else if (t < 18) {
        // 12 – 18: the full moon, and the change
        k.at(12, 'cut2', () => { k.cut(); dead.forEach((z) => { z.group.visible = false; }); });
        k.at(15, 'change', () => { k.flash(1); wildSfx('thunder'); wildSfx('howl'); baron.group.visible = false; wolf.group.visible = true; W.boom(new T.Vector3(MX, 0.5, 15.6)); });
        k.caption(t < 15 ? 'Under the full moon, something in him changed…' : 'The Werewolf Baron.', t < 15 ? 'is-italic' : '');
        W.setSky(new T.Vector3(MX, 0, 15), 0, 0.9, 1);
        k.light(MX + 1, 3.5, 11, t < 15 ? 30 : 60, t < 15 ? 0xc8d4ff : 0xff5a4a);
        moon.position.set(MX + 30, 60, 140); moon.scale.setScalar(70);
        const p = seg(t, 12, 15);
        if (t < 15) {
          shoot(k, [MX + 1, 1.2, 9], [MX + 0.5, 1.6, 11.8], [MX + 30, 60, 140], [MX, 1.7, 15.6], p);
          baron.group.rotation.y = Math.PI;
          baron.pose({ wave: t * 2, hurt: Math.max(0, Math.sin(t * 9)) * seg(t, 13.5, 15) });
          baron.group.scale.setScalar(1 + seg(t, 13.5, 15) * 0.2);
        } else {
          shoot(k, [MX + 1, 1, 8.5], [MX + 3, 1.8, 10.5], [MX, 2.6, 15.6], [MX, 3.4, 15.6], seg(t, 15, 18));
          wolf.group.rotation.y = Math.PI + 0.3;
          wolf.pose({ howl: seg(t, 15.2, 16) * (1 - seg(t, 17.4, 18)), walk: t });
        }
      } else if (t < 24) {
        // 18 – 24: Haven falls to him
        k.at(18, 'cut3', () => {
          k.cut();
          house.visible = false;
          wolf.group.position.set(HAVEN - 18, 1.1, 5); wolf.group.rotation.y = Math.PI / 2;
          for (let i = 0; i < 9; i++) { const z = dead[i % dead.length] || null; if (z) { z.group.visible = true; z.hold(null); } }
          dead.forEach((z, i) => place(z, HAVEN - 26 + (i % 4) * 3, 0, -3 - Math.floor(i / 4) * 2.5, Math.PI / 2));
        });
        k.at(20, 'bolt', () => { k.flash(0.9); wildSfx('thunder'); });
        k.caption('Now he rules Haven with an army of the dead.');
        W.setSky(new T.Vector3(HAVEN - 10, 0, 0), 0, 0.9, 1);
        moon.position.set(HAVEN - 10 + 200, 160, -500); moon.scale.setScalar(160);
        k.light(HAVEN - 14, 5, -2, 80, 0xff6a4a);
        shoot(k, [HAVEN + 30, 6, -24], [HAVEN + 12, 3, -14], [HAVEN - 18, 3, 2], [HAVEN - 18, 3.5, 3], seg(t, 18, 24));
        wolf.pose({ howl: seg(t, 21, 22) * (1 - seg(t, 23, 24)), walk: t });
        dead.forEach((z, i) => z.pose({ walk: t * 3 + i, moving: 0.4 }));
      } else if (t < 31) {
        // 24 – 31: your train leaves Dusty Junction
        k.at(24, 'cut4', () => { k.cut(); W.update(JUNCTION, [], true); wildSfx('whistle'); dead.forEach((z) => { z.group.visible = false; }); wolf.group.visible = false; moon.visible = false; });
        if (!warmed) { W.update(JUNCTION + 40, [], true); warmed = true; }
        k.light(0, 0, 0, 0);
        k.caption(t < 27.5 ? 'Your old steam train waits at Dusty Junction.' : '60 km of zombie country stand between you and him.');
        W.setSky(new T.Vector3(JUNCTION, 0, 0), 1, 0.45);
        const go = seg(t, 25, 31);
        const x = JUNCTION - TRAIN_LEN + 6 + go * go * 70;
        train.group.position.x = x;
        train.update(go * 18, k.dt, 0);
        if (Math.random() < 0.5) { const s = train.stackTop.clone(); s.x += x; W.puff(s, { size: 1.2, grow: 3, life: 2.4, vel: new T.Vector3(-3, 2.6, 0) }); }
        hero.pose({ walk: t, moving: 0, aim: 0.3 });
        shoot(k, [x + 3, 2.2, -8.5], [x + 15, 2.8, -11.5], [x + 8, 2.4, 0], [x + 16, 2.4, 0], seg(t, 24, 31));
      } else {
        // 31 – 38: the title
        const x = train.group.position.x + 14 * k.dt;
        train.group.position.x = x;
        train.update(14, k.dt, 0);
        if (Math.random() < 0.5) { const s = train.stackTop.clone(); s.x += x; W.puff(s, { size: 1.2, grow: 3, life: 2.4, vel: new T.Vector3(-3, 2.6, 0) }); }
        W.update(x, []);
        W.setSky(new T.Vector3(x, 0, 0), 0.6, 0.92);
        k.caption('');
        k.at(31, 'title', () => { wildSfx('win'); k.flash(0.5); });
        shoot(k, [x - 20, 3, 16], [x - 6, 22, 30], [x + 10, 2, 0], [x + 40, 4, 0], seg(t, 31, 38));
        title(k, 'WILD RAILS', 'A QUICKZY 1.5 EVENT, FOR 90 DAYS ONLY', seg(t, 31.5, 33) * (1 - seg(t, 37.3, 38)));
      }
    };
  }, () => intro2D({ face }));
}

function makeWolfAt(k, x, z) {
  const w = makeChar(k.T, 'werewolf');
  w.group.position.set(x, 0, z);
  k.W.scene.add(w.group);
  return w;
}

/* ------------------------------------------------------------ the face-off */

export function playBossIntro({ face = 'cowboy', name = 'You' } = {}) {
  return film(8, 'The Werewolf Baron', (k) => {
    const { T, W } = k;
    const X = HAVEN + 12;
    W.update(X, [], true);
    const hero = place(makeChar(T, 'you', { face: blookImage(face) }), X, 0, 0.3, Math.PI / 2); hero.hold('revolver'); W.scene.add(hero.group);
    const wolf = makeWolfAt(k, X + 16, 0); wolf.group.rotation.y = -Math.PI / 2;
    const vs = h('div', { class: 'wrc3-vs' });
    k.over.append(vs);
    return () => {
      const t = k.t;
      W.setSky(new T.Vector3(X, 0, 0), 0, 0.9, 1);
      if (t < 3.4) k.light(X + 2.5, 2.5, 2.5, 40, 0xffd6a8); else k.light(X + 12, 5, -1.5, 90, 0xff5a4a);
      if (t < 3.4) {
        k.at(0, 'you', () => { wildSfx('reload'); vs.replaceChildren(h('b', {}, name.toUpperCase()), h('small', {}, 'Rider of the last train')); vs.className = 'wrc3-vs is-left'; });
        shoot(k, [X + 3.2, 1.6, 2.6], [X + 2.4, 1.8, 1.8], [X, 1.6, 0.3], [X, 1.7, 0.3], seg(t, 0, 3.4));
        hero.pose({ aim: seg(t, 0.6, 1.4) });
      } else if (t < 7) {
        k.at(3.4, 'him', () => { k.cut(); wildSfx('howl'); vs.replaceChildren(h('b', {}, 'THE WEREWOLF BARON'), h('small', {}, 'Lord of Haven')); vs.className = 'wrc3-vs is-right'; });
        shoot(k, [X + 6.5, 2.2, -5], [X + 8.5, 2.8, -4], [X + 16, 4.2, 0], [X + 16, 4.8, 0], seg(t, 3.4, 7));
        wolf.pose({ howl: seg(t, 3.6, 4.4) * (1 - seg(t, 6, 6.8)) });
      } else {
        k.at(7, 'fight', () => { k.flash(0.8); wildSfx('thunder'); vs.replaceChildren(h('b', {}, 'FIGHT!')); vs.className = 'wrc3-vs is-fight'; });
        shoot(k, [X + 8, 6, 14], [X + 8, 5, 12], [X + 8, 1, 0], [X + 8, 1.5, 0], seg(t, 7, 8));
      }
    };
  }, () => boss2D({ face, name }));
}

/* ------------------------------------------------------------ the ending */

export const ENDING3D_LEN = 31;
export function playWildEnding({ face = 'cowboy' } = {}) {
  return film(ENDING3D_LEN, 'Wild Rails: the ending', (k) => {
    const { T, W } = k;
    const X = HAVEN + 12;
    W.update(X, [], true);
    const hero = place(makeChar(T, 'you', { face: blookImage(face) }), X, 0, 0.5, Math.PI / 2); hero.hold('revolver'); W.scene.add(hero.group);
    const wolf = makeWolfAt(k, X + 7, 0.5); wolf.group.rotation.y = -Math.PI / 2;
    const king = place(makeChar(T, 'king'), HAVEN - 46, 0, 12, 0); W.scene.add(king.group);
    const cash = goldPile(T, W, X + 2, 3.5, 0);
    const train = makeTrain(T, W.M); W.scene.add(train.group); train.group.visible = false;
    const guards = [];
    for (let i = 0; i < 10; i++) { const z = makeChar(T, ['walker', 'runner', 'outlaw', 'brute', 'miner'][i % 5]); z.group.visible = false; W.scene.add(z.group); guards.push(z); }
    const light = beam(T, W);
    const prize = h('div', { class: 'wrc3-prize' });
    k.over.append(prize);
    let coinsShown = false;
    return () => {
      const t = k.t;
      if (t < 5) {
        // 0 – 5: he falls
        k.caption('The Werewolf Baron falls.');
        W.setSky(new T.Vector3(X, 0, 0), 0.05, 0.9, 1);
        k.light(X + 4, 4, 4, 70, 0xffb080);
        k.at(0.4, 'fall', () => { wildSfx('howl'); });
        k.at(2.4, 'thud', () => { wildSfx('thunder'); W.boom(new T.Vector3(X + 7, 0.2, 0.5)); });
        wolf.pose({ fall: ease(seg(t, 0.6, 2.4)), howl: seg(t, 0.2, 0.6) * (1 - seg(t, 1, 1.4)) });
        hero.pose({ aim: 1 - seg(t, 3, 4) });
        shoot(k, [X + 3, 1.3, 5], [X + 1, 2.4, 7], [X + 7, 1, 0.5], [X + 5, 1.2, 0.5], seg(t, 0, 5));
      } else if (t < 10) {
        // 5 – 10: sold, for $1,000
        k.at(5, 'cut1', () => {
          k.cut(); wildSfx('cash'); k.light(0, 0, 0, 0);
          wolf.group.position.set(X + 6, 0.3, 3.5); wolf.group.rotation.set(0, 0, 0); wolf.pose({ fall: 1 });
          cash.clear?.();
        });
        k.at(6.5, 'coins', () => { for (let i = 0; i < 20; i++) setTimeout(() => { const m = new T.Mesh(new T.BoxGeometry(0.5, 0.22, 0.26), W.M.gold); m.position.set(X + 1.5 + (i % 5) * 0.52, 0.11 + Math.floor(i / 5) * 0.22, 1.6); m.castShadow = true; W.scene.add(m); wildSfx('cash'); }, i * 70); });
        k.at(7.5, 'thousand', () => { W.floatText(new T.Vector3(X + 2.5, 3, 1.6), '+$1,000', '#ffcd1f'); });
        k.caption(t < 7.5 ? 'You sell the beast to the Haven museum…' : '…for $1,000.');
        W.setSky(new T.Vector3(X, 0, 0), 1, 0.3);
        shoot(k, [X + 2, 3, 10], [X + 3, 2.4, 7], [X + 4, 1, 2], [X + 2.5, 1, 1.6], seg(t, 5, 10));
        hero.group.position.set(X, 0, 1.4); hero.group.rotation.y = Math.PI * 0.9;
        hero.pose({ wave: t > 8 ? t : 0 });
      } else if (t < 16) {
        // 10 – 16: the King
        k.at(10, 'cut2', () => { k.cut(); wildSfx('bell'); hero.hold(null); });
        k.caption(t < 13 ? 'The King of Haven asks to meet you.' : '"Rider, the line is safe because of you."', t < 13 ? '' : 'is-italic');
        W.setSky(new T.Vector3(HAVEN - 46, 0, 10), 1, 0.4);
        const walk = seg(t, 10, 12.6);
        place(hero, HAVEN - 46 + lerp(-8, -1.4, walk), 0, lerp(4, 10.6, walk), lerp(0.6, 0.15, walk));
        hero.pose({ walk: t * 9, moving: walk < 1 ? 1 : 0 });
        king.group.rotation.y = Math.PI + 0.1;
        king.pose({ wave: t > 13 ? t : 0 });
        shoot(k, [HAVEN - 40, 2.4, 4], [HAVEN - 43, 2, 8.4], [HAVEN - 46, 2, 11], [HAVEN - 46, 2.2, 11.5], seg(t, 10, 16));
      } else if (t < 21) {
        // 16 – 21: ride on… back to the start
        k.at(16, 'cut3', () => {
          k.cut(); wildSfx('whistle');
          W.update(JUNCTION, [], true);
          train.group.visible = true; train.group.add(hero.group); hero.group.position.set(8, DECK, 0.4); hero.group.rotation.y = Math.PI / 2; hero.hold('lantern');
          king.group.visible = false; wolf.group.visible = false;
        });
        const go = 1 - seg(t, 16, 20);
        const x = JUNCTION - TRAIN_LEN - go * go * 80;
        train.group.position.x = x;
        train.update(go * 16, k.dt, 0.2);
        if (Math.random() < 0.5 * go + 0.1) { const s = train.stackTop.clone(); s.x += x; W.puff(s, { size: 1.2, grow: 3, life: 2.4, vel: new T.Vector3(-2, 2.6, 0) }); }
        k.caption(t < 18.5 ? 'You ride on, past the end of the line…' : '…and find yourself back where it all began: Dusty Junction.');
        W.setSky(new T.Vector3(JUNCTION, 0, 0), lerp(0.9, 0.4, seg(t, 16, 21)), 0.88);
        shoot(k, [JUNCTION - 4, 2.6, -11], [JUNCTION - 12, 3.2, -13], [JUNCTION - 14, 3.6, 7], [JUNCTION - 18, 4.2, 7], seg(t, 16, 21));
      } else if (t < 27) {
        // 21 – 27: the dead circle round you like guards, and you rise
        k.at(21, 'cut4', () => {
          k.cut(); wildSfx('groan');
          W.scene.attach(hero.group);
          place(hero, JUNCTION - 20, 0, 9, 0); hero.hold(null);
          train.group.visible = true;
          guards.forEach((z) => { z.group.visible = true; });
        });
        k.at(23.5, 'rise', () => { wildSfx('win'); });
        k.caption(t < 23.5 ? 'The dead circle round you. Not to attack: to guard you.' : 'Rail Legend.');
        W.setSky(new T.Vector3(JUNCTION - 20, 0, 9), 0.25, 0.95);
        const cx = JUNCTION - 20; const cz = 9;
        k.light(cx + 3, 4 + hero.group.position.y, cz + 4, 60, 0xffe9a8);
        guards.forEach((z, i) => {
          const a = i / guards.length * Math.PI * 2 + t * 0.35;
          z.group.position.set(cx + Math.cos(a) * 4.5, 0, cz + Math.sin(a) * 4.5);
          z.group.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI / 2;
          z.pose({ walk: t * 4 + i, moving: 1, reach: 0.2 });
        });
        const up = ease(seg(t, 23.5, 27));
        hero.group.position.y = up * 14;
        hero.pose({ wave: t > 24 ? t : 0, reach: 0 });
        light.position.set(cx, 30, cz);
        light.material.opacity = seg(t, 23, 24) * 0.5 * (1 - seg(t, 26.5, 27) * 0.5);
        if (t > 23.5 && Math.random() < 0.4) W.puff(new T.Vector3(cx + (Math.random() - 0.5) * 2, up * 14 + Math.random() * 2, cz + (Math.random() - 0.5) * 2), { color: 0xffe08a, size: 0.4, grow: 0.6, life: 1.2, additive: true, vel: new T.Vector3(0, 3, 0) });
        shoot(k, [cx + 11, 3, cz + 12], [cx + 8, 4 + up * 10, cz + 9], [cx, 1.5, cz], [cx, 1.5 + up * 13, cz], seg(t, 21, 27));
      } else {
        // 27 – 31: the coins and the badge
        k.caption('');
        W.setSky(new T.Vector3(JUNCTION - 20, 0, 9), 0.2, 0.95);
        if (!coinsShown) {
          coinsShown = true; k.flash(1); wildSfx('cash');
          const num = h('b', {}, '+0');
          prize.append(h('div', { class: 'wrc3-coins' }, h('span', { class: 'wrc3-coin' }), num, h('small', {}, 'Quickzy coins')), wildBadge());
          prize.classList.add('is-on');
          const t0 = performance.now();
          const tick = () => { const p = Math.min(1, (performance.now() - t0) / 1600); num.textContent = `+${Math.round(1000 * ease(p)).toLocaleString()}`; if (p < 1) requestAnimationFrame(tick); else wildSfx('win'); };
          tick();
        }
        light.material.opacity = 0.25;
        const cx = JUNCTION - 20;
        W.camera.position.set(cx + 8, 18, 30); W.camera.lookAt(cx, 16, 9);
        hero.pose({ wave: t });
      }
    };
  }, () => ending2D({ face }));
}

export const playWildCutscene = playWildIntro;
