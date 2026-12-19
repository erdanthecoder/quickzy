// engine3d.js — Wild Rails in 3D: the rules and the camera.
//
// Same rules as the 2D engine (engine.js), now in a real 3D world: walk all
// round the train and the houses, aim where the camera looks, and ride with
// friends. The world is drawn by world3d.js.
//
// Riding together (coop): one player hosts. The host's game runs the train
// and the dead and sends a snapshot of them a few times a second; everyone
// else (guests) draws that snapshot, runs only their own rider, and tells the
// host what they hit, what they burn and what they loot. coop.js does the
// sending; this file only offers snapshot()/applyWorld()/applyEvent() and
// the on* callbacks.

import {
  SEG, GOAL, BASES, WEAPONS, WEAPON_ORDER, ZOMBIES, ITEMS,
  zombieKind, segOf, topSpeed, burnRate, lightAt, isNight, DAY_LEN, DUSK, untilDusk, BOUNTY, haulValue,
} from './data.js';
import { wildSfx } from '../sound.js';
import { makeViewModel } from './people3d.js';
import { makeWorld, makeTrain, makeChar, placeSpot, insideOf, floorAt, stationSolids, DECK, TRAIN_LEN as LEN, LOCO, TENDER } from './world3d.js';
import { autoQuality } from '../arcade/quality.js';

const PLACE = { house: 'house', church: 'church', store: 'general store', sheriff: "sheriff's office", bank: 'bank', barn: 'barn', mine: 'old mine', wagon: 'wagon', coalpile: 'coal pile', coalcar: 'lost coal wagon', saloon: 'saloon', graveyard: 'graveyard' };
const KINDS = Object.keys(ZOMBIES);
const LOOTSPOT = { house: 'cupboard', store: 'till', saloon: 'cash box', bank: 'safe', sheriff: 'gun locker', church: 'altar', barn: 'crates' };
// heavy finds can't go in your pockets: carry them to the train one at a time
const HEAVY = { coal: 'coal sack', wood: 'bundle of firewood', chair: 'old chair', oil: 'can of lamp oil', gold: 'gold bar', corpse: 'body' };
const DESERT = ['prairie', 'canyon', 'salt', 'badlands'];
const G = 18;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export function createWildRails3D(T, canvas, opts) {
  const {
    run, admin = false, face = null, name = 'You', role = 'solo',
    onHud = () => {}, onBase = () => {}, onDeath = () => {}, onToast = () => {}, onBossDown = () => {},
    onHit = () => {}, onFeed = () => {}, onLooted = () => {}, onDamage = () => {}, onRespawn = () => {},
  } = opts;
  // the owner check is read live: sign-in can finish after the ride has started
  const canFly = () => Boolean(typeof admin === 'function' ? admin() : admin);
  const host = role !== 'guest';
  const coop = role !== 'solo';
  const W3 = makeWorld(T, canvas, { shadows: true });
  const { scene, camera } = W3;
  const q = autoQuality(W3.renderer, { sun: W3.sun, scene, onResize: () => W3.resize() });

  const startAt = BASES[run.base].km * 1000;
  const train = { x: startAt - LEN + 6, v: 0, throttle: 0, dist: 0 };
  const trainModel = makeTrain(T, W3.M);
  scene.add(trainModel.group);

  const me = {
    x: 0, y: DECK, z: 0, lx: 6, lz: 0.6, vy: 0, onTrain: true, ry: Math.PI / 2, hp: run.hp, hurtT: 0, cd: 0,
    reloading: 0, swing: 0, flash: 0, walk: 0, moving: 0, fly: false, search: null, aimT: 0, downT: 0,
  };
  const meChar = makeChar(T, 'you', { face });
  scene.add(meChar.group);
  // first person, like the real thing: you see your own hands and gun, aim down the
  // sights with the right mouse button, and carry fuel to the furnace in the cab
  let fp = true; let fpPitch = -0.05; let ads = false;
  const vm = makeViewModel(T, 'you');
  scene.add(camera); camera.add(vm.group);
  const FIREBOX = LOCO[0] + 3.6;   // the firebox door, on the front wall of the cab
  const CAB_END = LOCO[0] + 3.5;   // you can't walk into the boiler
  const atFurnace = () => me.onTrain && me.lx > FIREBOX - 2.2;
  const lantern = new T.PointLight(0xffc46b, 0, 16, 1.7);
  scene.add(lantern);

  const zs = [];
  const bombs = [];
  const drops = [];   // heavy things lying on the ground: { id, x, z, mesh }
  let carry = null;   // what you hold in your arms: { id, mesh }
  const sites = new Map();
  const reached = new Set(BASES.slice(0, run.base + 1).map((b) => b.km));
  const looted = new Set(run.lootedIds || []);
  const others = new Map();   // uid → { char, x, y, z, ry, mv, name, tx, tz, ty, walk }
  const keys = new Set();
  const held = { left: false, right: false, up: false, down: false, mx: 0, mz: 0 };
  const cam = { yaw: 0, pitch: 0.32, dist: 8.5 };
  let paused = false; let dead = false; let raf = 0; let last = 0;
  let spawnT = 4; let hudT = 0; let toldSlow = 0; let zid = role === 'guest' ? 0 : 0;
  let shake = 0; let flashT = 0; let boss = null; let bossDown = false;
  let inside = null; let trainCam = false; let shotT = 0; let shot = 0; let shotX = 0; let lastDusk = untilDusk(run.time); let wasNight = isNight(run.time);
  run.haul = run.haul || {}; run.bounty = run.bounty || {};
  let remoteFuelTold = 0;

  function stretch(seg) {
    if (seg < 0 || seg > 5) return [];
    if (!sites.has(seg)) sites.set(seg, W3.sitesOf(seg).map((s) => ({ ...s, spot: placeSpot(s), looted: looted.has(s.id), spawned: false })));
    return sites.get(seg);
  }
  const roomAt = (x, z) => { for (const s of nearSites()) if (s.spot.enter && Math.abs(s.x - x) < 12 && insideOf(s.spot, x, z)) return s; return null; };
  // the places on this stretch and the two either side (kept until you move to another stretch)
  let nsSeg = null; let nsList = [];
  const nearSites = () => { const s = segOf(me.x); if (s !== nsSeg) { nsSeg = s; nsList = [...stretch(s - 1), ...stretch(s), ...stretch(s + 1)]; } return nsList; };
  const nextBase = () => BASES.find((b) => !reached.has(b.km));
  const fwd = () => new T.Vector3(Math.cos(cam.yaw), 0, Math.sin(cam.yaw));

  /* ---------------------------------------------------------- input */
  const down = (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (keys.has(k)) return;
    keys.add(k);
    if (k === 'e') use();
    if (k === 'j' || k === 'f') attack();
    if (k === 'r') reload();
    if (k === 'c') feed();
    if (k === 'h') heal();
    if (k === 'g') dynamite();
    if (k === 'x') throttle(+1);
    if (k === 'z') throttle(-1);
    if (k === 'v' && canFly()) toggleFly();
    if (k === 't') setTrainCam(!trainCam);
    if (k === 'p') setView(!fp);
    if (k === ' ' && !me.fly) jump();
    // number keys: the page's hotbar handles them
  };
  const up = (e) => keys.delete(e.key.toLowerCase());
  // drag to look round; a click without a drag attacks
  let drag = null;
  const locked = () => document.pointerLockElement === canvas;
  const pdown = (e) => {
    if (locked()) return;   // mouse buttons are read below while the mouse is locked
    if (fp && e.pointerType === 'mouse' && !paused && !trainCam && canvas.requestPointerLock) { try { canvas.requestPointerLock(); } catch { /* not allowed here */ } return; }
    drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId, btn: e.button }; canvas.setPointerCapture?.(e.pointerId);
  };
  const mmove = (e) => { if (!locked()) return; cam.yaw += e.movementX * 0.0022; fpPitch = clamp(fpPitch - e.movementY * 0.0022, -1.35, 1.35); };
  const mdown = (e) => { if (!locked()) return; if (e.button === 0) attack(); if (e.button === 2) ads = true; };
  const mup = (e) => { if (e.button === 2) ads = false; };
  document.addEventListener('mousemove', mmove); document.addEventListener('mousedown', mdown); document.addEventListener('mouseup', mup);
  const pmove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    cam.yaw += dx * 0.006;
    if (fp) fpPitch = clamp(fpPitch - dy * 0.004, -1.35, 1.35); else cam.pitch = clamp(cam.pitch + dy * 0.004, -0.15, 1.2);
  };
  const pup = (e) => { if (drag && drag.id === e.pointerId) { if (drag.moved < 8 && drag.btn === 0) attack(); drag = null; } };
  const wheel = (e) => { e.preventDefault(); cam.dist = clamp(cam.dist + Math.sign(e.deltaY) * 0.8, 3.5, 22); };
  const ctx = (e) => e.preventDefault();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('pointerdown', pdown);
  canvas.addEventListener('pointermove', pmove);
  canvas.addEventListener('pointerup', pup);
  canvas.addEventListener('pointercancel', pup);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('contextmenu', ctx);
  const ro = new ResizeObserver(() => W3.resize());
  ro.observe(canvas);
  W3.resize();

  /* ---------------------------------------------------------- actions */
  const toast = (text, tone = '') => onToast(text, tone);
  const v3 = (x, y, z) => new T.Vector3(x, y, z);
  const mePos = () => v3(me.x, me.y, me.z);

  function jump() {
    if (dead || paused || me.fly) return;
    const floor = me.onTrain ? DECK : floorAt(me.x, me.z);
    if (me.y <= floor + 0.05) { me.vy = 6.6; me.search = null; wildSfx('swing'); }
  }
  function throttle(d) {
    if (!host) { toast('The host drives the train'); return; }
    if (!me.onTrain) { toast('Get on the train to drive it'); return; }
    const steps = [0, 0.34, 0.67, 1];
    const i = clamp(steps.indexOf(steps.reduce((a, b) => (Math.abs(b - train.throttle) < Math.abs(a - train.throttle) ? b : a))) + d, 0, 3);
    setThrottle(steps[i]);
  }
  function setThrottle(v) {
    if (!host) { toast('The host drives the train'); return; }
    if (!me.onTrain) { toast('Get on the train to drive it'); return; }
    if (v > 0 && run.fuel <= 0) { toast('No fuel! Throw coal in the firebox', 'bad'); return; }
    if (v > 0 && train.throttle === 0) wildSfx('whistle');
    train.throttle = v;
  }
  function feed() {
    if (!atFurnace()) { toast('Stand at the furnace in the cab to feed it', 'bad'); return; }
    if (run.fuel >= 99) { toast('The firebox is full'); return; }
    const id = ['coal', 'oil', 'wood', 'chair', 'scrap', 'corpse'].find((k) => (run.bag[k] || 0) > 0);
    if (!id) { toast('Nothing to burn. Loot houses for coal and wood', 'bad'); return; }
    run.bag[id]--;
    const n = ITEMS[id].fuel;
    if (host) run.fuel = Math.min(100, run.fuel + n); else onFeed(n);
    wildSfx('coal');
    const p = v3(train.x + LOCO[0] + 0.5, DECK + 1.2, 0);
    for (let i = 0; i < 6; i++) W3.puff(p, { color: 0xff9d3a, size: 0.4, grow: 1, life: 0.6, additive: true });
    W3.floatText(v3(train.x + TENDER[0], DECK + 2.6, 0), `+${n} fuel`, '#ffcd1f');
  }
  function heal() {
    if ((run.bag.bandage || 0) <= 0) { toast('No bandages', 'bad'); return; }
    if (me.hp >= 100) { toast('You are already fine'); return; }
    run.bag.bandage--;
    me.hp = Math.min(100, me.hp + ITEMS.bandage.heal);
    wildSfx('loot');
    W3.floatText(v3(me.x, me.y + 2.4, me.z), '+35', '#6dff9b');
  }
  function dynamite() {
    if ((run.bag.dynamite || 0) <= 0) { toast('No dynamite', 'bad'); return; }
    run.bag.dynamite--;
    const f = fwd();
    const stick = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.5, 8), new T.MeshStandardMaterial({ color: 0xe2384d, emissive: 0x401010 }));
    scene.add(stick);
    bombs.push({ x: me.x, y: me.y + 1.6, z: me.z, vx: f.x * 11 + (me.onTrain ? train.v : 0), vy: 6, vz: f.z * 11, t: 0, mesh: stick });
    me.swing = 0.3;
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
    if ((run.mag[run.weapon] || 0) >= w.mag) return;
    if (run.ammo <= 0) { toast('Out of bullets', 'bad'); return; }
    me.reloading = w.reload;
    wildSfx('reload');
  }
  function toggleFly() {
    if (!canFly()) return;
    me.fly = !me.fly; me.onTrain = false; me.vy = 0;
    toast(me.fly ? 'Admin fly on: Space to rise, Q to sink' : 'Admin fly off');
  }

  /* ---------------------------------------------------------- carrying */
  function dropMesh(id) {
    const g = new T.Group();
    const add = (geo, mat, x, y, z, rx = 0, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; };
    const sack = new T.MeshStandardMaterial({ color: 0x6b5a44, roughness: 1 });
    const log = new T.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.9 });
    if (id === 'coal') { add(new T.BoxGeometry(0.62, 0.5, 0.42), sack, 0, 0.25, 0); for (let i = 0; i < 4; i++) add(new T.DodecahedronGeometry(0.11, 0), W3.M.coal, (i % 2 - 0.5) * 0.25, 0.53, (Math.floor(i / 2) - 0.5) * 0.18); add(new T.BoxGeometry(0.66, 0.06, 0.46), W3.M.iron, 0, 0.42, 0); }
    else if (id === 'wood') { for (let i = 0; i < 3; i++) add(new T.CylinderGeometry(0.12, 0.12, 0.9, 7), log, (i - 1) * 0.22, 0.13 + (i === 1 ? 0.2 : 0), 0, 0, Math.PI / 2); }
    else if (id === 'chair') { add(new T.BoxGeometry(0.5, 0.07, 0.5), log, 0, 0.45, 0); add(new T.BoxGeometry(0.5, 0.55, 0.07), log, 0, 0.75, -0.22); for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) add(new T.BoxGeometry(0.06, 0.45, 0.06), log, x, 0.22, z); }
    else if (id === 'oil') { add(new T.CylinderGeometry(0.2, 0.2, 0.5, 12), new T.MeshStandardMaterial({ color: 0xb3261e, metalness: 0.5, roughness: 0.45 }), 0, 0.25, 0); add(new T.CylinderGeometry(0.05, 0.05, 0.12, 8), W3.M.brass, 0.1, 0.55, 0); }
    else if (id === 'corpse') {
      const rag = new T.MeshStandardMaterial({ color: 0x55503f, roughness: 1 }); const skin = new T.MeshStandardMaterial({ color: 0x7d8a66, roughness: 0.9 });
      add(new T.CapsuleGeometry(0.17, 0.75, 4, 8), rag, 0, 0.18, 0, 0, Math.PI / 2); add(new T.SphereGeometry(0.12, 10, 8), skin, 0.62, 0.17, 0);
      add(new T.CapsuleGeometry(0.06, 0.45, 3, 6), rag, -0.6, 0.1, 0.12, 0, Math.PI / 2); add(new T.CapsuleGeometry(0.06, 0.45, 3, 6), rag, -0.6, 0.1, -0.12, 0, Math.PI / 2);
    }
    else { add(new T.BoxGeometry(0.5, 0.2, 0.26), W3.M.gold, 0, 0.1, 0); }
    return g;
  }
  function addDrop(id, x, z) {
    const mesh = dropMesh(id);
    const ring = new T.Mesh(new T.RingGeometry(0.45, 0.6, 24), W3.M.glow.clone()); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; mesh.add(ring);
    const ride = me.onTrain && Math.abs(z) < 1.6 && x > train.x && x < train.x + LEN;
    mesh.position.set(x, ride ? DECK : floorAt(x, z), z);
    scene.add(mesh);
    drops.push({ id, x, z, mesh, t: 0, lx: ride ? x - train.x : null });
  }
  function pickUp(d) {
    drops.splice(drops.indexOf(d), 1);
    scene.remove(d.mesh);
    const mesh = dropMesh(d.id);
    mesh.position.set(0, 0.95, 0.42);
    meChar.group.add(mesh);
    carry = { id: d.id, mesh };
    vm.carry(dropMesh(d.id));
    wildSfx('swing');
  }
  function letGo(note = '') {
    if (!carry) return;
    meChar.group.remove(carry.mesh); vm.carry(null);
    const f = v3(Math.sin(me.ry), 0, Math.cos(me.ry));
    const x = me.x + f.x * 0.7; const z = me.onTrain ? clamp(me.z + f.z * 0.7, -1.1, 1.1) : me.z + f.z * 0.8;
    addDrop(carry.id, x, z);
    carry = null;
    if (note) toast(note, 'bad');
  }
  function stow() {
    if (!carry) return;
    const id = carry.id;
    meChar.group.remove(carry.mesh); vm.carry(null); carry = null;
    if (id === 'gold') { run.haul.gold = (run.haul.gold || 0) + 1; wildSfx('cash'); W3.floatText(v3(me.x, me.y + 2.4, me.z), '+1 gold bar', '#ffcd1f'); }
    else { run.bag[id] = (run.bag[id] || 0) + 1; wildSfx('coal'); W3.floatText(v3(me.x, me.y + 2.4, me.z), `+1 ${ITEMS[id].name.toLowerCase()}`, '#ffcd1f'); }
    toast(id === 'gold' ? 'Gold on board. Sell it at a base.' : `Loaded. Press Fuel (C) to burn it.`, 'good');
  }
  // into the furnace: straight into the boiler's fuel
  function burn() {
    if (!carry) return;
    const id = carry.id; const n = ITEMS[id].fuel;
    meChar.group.remove(carry.mesh); vm.carry(null); carry = null;
    if (host) run.fuel = Math.min(100, run.fuel + n); else onFeed(n);
    me.swing = 0.3; wildSfx('coal');
    const p = v3(train.x + FIREBOX, DECK + 1.1, 0);
    for (let i = 0; i < 10; i++) W3.puff(p, { color: 0xff9d3a, size: 0.45, grow: 1.4, life: 0.7, additive: true, vel: v3((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2) });
    W3.floatText(v3(train.x + FIREBOX, DECK + 2.4, 0), `+${n} fuel`, '#ffcd1f');
  }
  const nearTrain = () => me.x > train.x - 0.5 && me.x < train.x + LEN + 0.5 && Math.abs(me.z) < 4.5;

  // the dead, as the host sees them (guests draw the host's)
  function addZombie(kind, x, z, rising = true, id = null) {
    const Z = ZOMBIES[kind];
    const char = makeChar(T, kind);
    if (kind === 'outlaw') char.hold('revolver');
    scene.add(char.group);
    const zz = { id: id ?? ++zid, kind, x, z, y: rising ? -1.9 : 0, hp: Z.hp, max: Z.hp, state: rising ? 'rise' : 'walk', t: 0, atk: 0, hit: 0, wob: Math.random() * 6, groan: 2 + Math.random() * 6, char, ry: 0, walk: 0, tx: x, tz: z, leap: 3, air: false, vy: 0, vx: 0, vz: 0, called: [], claw: 0, howl: 0, gun: 1.5 + Math.random() * 2, shotT: 0, onTrain: false, lx: 0, lz: 0, climb: 0 };
    zs.push(zz);
    if (rising) W3.splat(v3(x, 0.1, z), 0x5a4a3a, 6, 3);
    return zz;
  }
  function removeZombie(i) { const z = zs[i]; scene.remove(z.char.group); z.char.dispose(); zs.splice(i, 1); }

  function hurtZombie(z, dmg, push = null, by = null) {
    if (z.state === 'dead') return;
    if (!host) {
      // tell the host, and guess the result so the hit feels instant
      onHit(z.id, Math.round(dmg));
      z.hit = 0.15;
      W3.floatText(v3(z.x, (z.kind === 'werewolf' ? 4.6 : 2.6), z.z), String(Math.round(dmg)), '#ffe45c');
      W3.splat(v3(z.x, 1.3, z.z), 0x6f9a3b, 5, 3);
      if (z.hp - dmg <= 0 && z.kind !== 'werewolf') { reward(z); z.hp = 0; } else z.hp -= dmg;
      wildSfx(z.hp <= 0 ? 'die' : 'hit');
      return;
    }
    z.hp -= dmg; z.hit = 0.15;
    if (push && z.onTrain) {
      z.lx += push.x; z.lz += push.z;
      if (Math.abs(z.lz) > 1.45 || z.lx < 0 || z.lx > LEN) { z.onTrain = false; z.z = Math.sign(z.lz || 1) * 2.4; z.y = 0; W3.floatText(v3(z.x, 2.6, z.z), 'Knocked off!', '#ffffff'); }
    } else if (push) { z.x += push.x; z.z += push.z; }
    W3.floatText(v3(z.x, (z.kind === 'werewolf' ? 4.6 : 2.6), z.z), String(Math.round(dmg)), '#ffe45c');
    W3.splat(v3(z.x, 1.3, z.z), z.kind === 'werewolf' ? 0x7a1010 : 0x6f9a3b, 5, 3);
    if (z.hp <= 0) {
      z.state = 'dead'; z.t = 0;
      if (z === boss) {
        wildSfx('howl'); shake = 1; run.kills++; bossDown = true;
        for (const o of zs) if (o !== z && o.state !== 'dead') { o.state = 'dead'; o.t = 0; }
        setTimeout(() => onBossDown(), 1800);
        return;
      }
      if (!by) reward(z);
      wildSfx('die');
      if (z.kind !== 'werewolf' && !z.onTrain && !roomAt(z.x, z.z) && Math.abs(z.x - (train.x + LEN / 2)) < 60 && Math.random() < 0.55) setTimeout(() => addDrop('corpse', z.x, z.z), 1500);
    } else wildSfx('hit');
  }
  function reward(z) {
    const [a, b] = ZOMBIES[z.kind].cash;
    const cash = a + Math.floor(Math.random() * (b - a + 1));
    run.kills++;
    if (BOUNTY[z.kind]) { run.bounty[z.kind] = (run.bounty[z.kind] || 0) + 1; W3.floatText(v3(z.x, 3.3, z.z), `+${ZOMBIES[z.kind].name} bounty`, '#ffcd1f'); }
    else { run.cash += cash; W3.floatText(v3(z.x, 3.3, z.z), `+$${cash}`, '#ffcd1f'); }
    if (Math.random() < 0.3) { run.bag.scrap = (run.bag.scrap || 0) + 1; W3.floatText(v3(z.x, 4.1, z.z), '+scrap wood', '#d9a86b'); }
  }

  /** Who you would hit: the dead in front of where you aim, closest and most central first. */
  function targets(range, cone) {
    const f = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw));
    return zs.filter((z) => z.state !== 'dead' && z.state !== 'rise' && z.state !== 'grave')
      .map((z) => { const dx = z.x - me.x; const dz = z.z - me.z; const d = Math.hypot(dx, dz); return { z, d, a: Math.abs(angDiff(Math.atan2(dz, dx), f)) }; })
      .filter((o) => o.d <= range + (o.z.kind === 'werewolf' ? 1.5 : 0) && (o.a <= cone || o.d < 1.6 || (inside && o.d < 4 && o.a < 1.1)))
      .sort((p, r) => (p.d * (1 + p.a * 2)) - (r.d * (1 + r.a * 2)));
  }
  function attack() {
    if (dead || paused || me.cd > 0 || me.reloading > 0 || me.downT > 0) return;
    if (carry) { letGo(); toast('You drop it to fight'); }
    const w = WEAPONS[run.weapon];
    me.cd = w.rate;
    me.ry = Math.atan2(Math.cos(cam.yaw), Math.sin(cam.yaw)) ; // face where you aim
    me.aimT = 1.2;
    const f = fwd();
    if (w.kind === 'melee') {
      me.swing = 0.3; wildSfx('swing');
      const t = targets(w.range + 0.4, 1.1)[0];
      if (t) hurtZombie(t.z, w.dmg, f.clone().multiplyScalar(0.9));
      return;
    }
    if ((run.mag[run.weapon] || 0) <= 0) { wildSfx('click'); reload(); return; }
    if (fp && !trainCam) { fpShot(w); return; }
    run.mag[run.weapon]--;
    shake = Math.max(shake, run.weapon === 'shotgun' ? 0.35 : 0.15);
    wildSfx(run.weapon);
    const muzzle = mePos().add(v3(0, 1.35, 0)).addScaledVector(f, 0.9);
    W3.muzzle(muzzle);
    const list = targets(w.range, w.pellets ? 0.55 : 0.32);
    if (w.pellets) {
      list.slice(0, 3).forEach((o, k) => hurtZombie(o.z, w.dmg * w.pellets * (k === 0 ? 1 : 0.5) * (1 - o.d / (w.range * 1.6)), f.clone().multiplyScalar(1.2)));
      for (let i = 0; i < 6; i++) {
        const sp = f.clone().applyAxisAngle(v3(0, 1, 0), (Math.random() - 0.5) * 0.5);
        W3.tracer(muzzle, muzzle.clone().addScaledVector(sp, w.range * (0.6 + Math.random() * 0.4)).add(v3(0, (Math.random() - 0.5) * 1.2, 0)));
      }
    } else {
      const hits = list.slice(0, w.pierce || 1);
      hits.forEach((o) => hurtZombie(o.z, w.dmg, f.clone().multiplyScalar(0.3)));
      const end = hits.length ? v3(hits[hits.length - 1].z.x, 1.4, hits[hits.length - 1].z.z) : muzzle.clone().addScaledVector(f, w.range).add(v3(0, -Math.sin(cam.pitch - 0.3) * 4, 0));
      W3.tracer(muzzle, end);
    }
    if ((run.mag[run.weapon] || 0) <= 0 && run.ammo > 0) setTimeout(reload, 250);
  }

  /** First person: a real shot along your line of sight. Bodies are upright capsules; the
   *  top of one is the head (double damage). Aimed shots are exact; from the hip a little loose. */
  function eye() { return v3(me.x, me.y + 1.62, me.z); }
  function look() { return v3(Math.cos(cam.yaw) * Math.cos(fpPitch), Math.sin(fpPitch), Math.sin(cam.yaw) * Math.cos(fpPitch)); }
  function rayHits(o, d, range, slack) {
    const out = [];
    for (const z of zs) {
      if (z.state === 'dead' || z.state === 'rise' || z.state === 'grave') continue;
      const big = z.kind === 'werewolf' ? 1.75 : z.kind === 'brute' ? 1.3 : 1;
      const r = (z.kind === 'werewolf' ? 0.75 : z.kind === 'brute' ? 0.5 : 0.36) + slack;
      const bottom = z.y + 0.1; const top = z.y + 1.8 * big;
      const hx = d.x, hz = d.z; const hh = hx * hx + hz * hz || 1e-6;
      const t = clamp(((z.x - o.x) * hx + (z.z - o.z) * hz) / hh, 0, range);
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (Math.hypot(px - z.x, pz - z.z) > r || py < bottom || py > top + 0.12) continue;
      out.push({ z, t, head: py > top - 0.3 * big, at: v3(px, py, pz) });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  function fpShot(w) {
    run.mag[run.weapon]--;
    wildSfx(run.weapon);
    vm.kick(run.weapon === 'shotgun' ? 1.3 : run.weapon === 'rifle' ? 1 : 0.7);
    shake = Math.max(shake, run.weapon === 'shotgun' ? 0.25 : 0.1);
    fpPitch = clamp(fpPitch + (run.weapon === 'shotgun' ? 0.035 : 0.02), -1.35, 1.35);   // recoil climbs a little
    const o = eye(); const d = look();
    const from = vm.muzzle; W3.muzzle(from);
    const loose = ads ? 0 : 0.14;
    const rays = w.pellets ? 7 : 1;
    const hitBy = new Map();
    for (let i = 0; i < rays; i++) {
      const dir = d.clone();
      const sp = (w.pellets ? 0.07 : 0) + (ads ? 0 : 0.012);
      if (sp) dir.add(v3((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp)).normalize();
      const hits = rayHits(o, dir, w.range, w.pellets ? loose * 0.5 : loose).slice(0, w.pierce || 1);
      for (const hh of hits) { const p = hitBy.get(hh.z) || { n: 0, head: false, t: hh.t }; p.n++; p.head = p.head || hh.head; hitBy.set(hh.z, p); }
      const end = hits.length ? hits[hits.length - 1].at : o.clone().addScaledVector(dir, w.range);
      W3.tracer(from, end);
    }
    for (const [z, p] of hitBy) {
      const base = w.pellets ? w.dmg * p.n * (1 - Math.min(0.7, p.t / (w.range * 1.6))) : w.dmg;
      const dmg = base * (p.head ? 2 : 1);
      if (p.head) W3.floatText(v3(z.x, z.y + 2.4, z.z), 'Headshot', '#ff6a4a');
      hurtZombie(z, dmg, d.clone().setY(0).multiplyScalar(0.3));
    }
    if ((run.mag[run.weapon] || 0) <= 0 && run.ammo > 0) setTimeout(reload, 250);
  }
  function setView(v) {
    fp = v; ads = false;
    if (!fp && document.pointerLockElement === canvas) document.exitPointerLock();
    toast(fp ? 'First person (P to switch)' : 'Third person (P to switch)');
  }

  // E: whatever is closest at hand
  function prompt() {
    if (dead || me.downT > 0) return null;
    const base = BASES.find((b) => reached.has(b.km) && b.km > 0 && Math.abs(b.km * 1000 - (train.x + LEN)) < 90 && Math.abs(me.x - b.km * 1000) < 70);
    if (base && train.v < 0.5) return { what: 'shop', text: `Open the ${base.name} shop` };
    if (carry) {
      if (ITEMS[carry.id] && ITEMS[carry.id].fuel && atFurnace()) return { what: 'burn', text: `Throw the ${HEAVY[carry.id]} into the furnace` };
      if (carry.id === 'gold' && (me.onTrain || (nearTrain() && train.v < 7))) return { what: 'stow', text: 'Stow the gold bar on the train' };
      if (me.onTrain) return { what: 'drop', text: `Put down the ${HEAVY[carry.id]} (the furnace is in the cab, at the front)` };
      if (nearTrain() && train.v < 7) return { what: 'board', text: `Climb aboard with the ${HEAVY[carry.id]}` };
      return { what: 'drop', text: `Put down the ${HEAVY[carry.id]}` };
    }
    if (!me.fly) {
      const d = drops.find((o) => (o.lx !== null) === me.onTrain && Math.hypot(o.x - me.x, o.z - me.z) < 1.9);
      if (d) return { what: 'pick', drop: d, text: `Pick up the ${HEAVY[d.id]}` };
    }
    if (!me.onTrain && !me.fly) {
      if (me.y < floorAt(me.x, me.z) + 0.3) {
        const s = nearSites().find((p) => !p.looted && (p.spot.enter ? insideOf(p.spot, me.x, me.z) && Math.hypot(p.spot.lootX - me.x, p.spot.lootZ - me.z) < 2.4 : Math.hypot(p.spot.doorX - me.x, p.spot.doorZ - me.z) < 2.8));
        if (s) return { what: 'search', site: s, text: s.spot.enter ? `Search the ${LOOTSPOT[s.kind]}` : `Search the ${PLACE[s.kind] || s.kind}` };
      }
      if (me.x > train.x - 0.5 && me.x < train.x + LEN + 0.5 && Math.abs(me.z) < 4.5 && train.v < 7) return { what: 'board', text: 'Climb aboard' };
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
    if (p.what === 'board') board();
    if (p.what === 'stow') stow();
    if (p.what === 'burn') burn();
    if (p.what === 'drop') letGo();
    if (p.what === 'pick') pickUp(p.drop);
    if (p.what === 'hop') { me.onTrain = false; me.z = me.lz > 0 ? 2.2 : -2.2; me.vy = 2; }
  }
  function board() { me.onTrain = true; me.lx = clamp(me.x - train.x, 0.4, LEN - 0.4); me.lz = clamp(me.z, -1.2, 1.2); me.y = DECK; me.vy = 0; wildSfx('door'); }
  function finishSearch(s) {
    markLooted(s.id);
    onLooted(s.id);
    run.looted++;
    const got = [];
    let heavy = 0;
    // heavy things land on the floor in front of where they were kept
    const sp = s.spot;
    let ox; let oz;
    if (sp.enter) { const dx = sp.x - sp.lootX; const dz = sp.z - sp.lootZ; const dl = Math.hypot(dx, dz) || 1; ox = sp.lootX + dx / dl * 1.3; oz = sp.lootZ + dz / dl * 1.3; }
    else { ox = sp.doorX; oz = sp.doorZ + Math.sign(-sp.doorZ || 1) * 1.1; }
    for (const it of s.loot) {
      const item = ITEMS[it.id];
      if (HEAVY[it.id]) {
        for (let k = 0; k < it.n; k++) { addDrop(it.id, ox + (heavy - 1) * 0.7, oz + (heavy % 2) * 0.5); heavy++; }
        got.push(it.n > 1 ? `${it.n}x ${item.name}` : item.name);
        continue;
      }
      if (it.id === 'cash') { run.cash += it.n; got.push(`$${it.n}`); continue; }
      if (item.value) { run.haul[it.id] = (run.haul[it.id] || 0) + it.n; got.push(it.n > 1 ? `${it.n}x ${item.name}` : item.name); continue; }
      if (item.ammo) { run.ammo += item.ammo * it.n; got.push(`${item.ammo * it.n} bullets`); continue; }
      run.bag[it.id] = (run.bag[it.id] || 0) + it.n;
      got.push(it.n > 1 ? `${it.n}x ${item.name}` : item.name);
    }
    if (s.weapon && !run.weapons.includes(s.weapon)) {
      run.weapons.push(s.weapon); run.mag[s.weapon] = WEAPONS[s.weapon].mag || 0;
      got.unshift(`a ${WEAPONS[s.weapon].name}!`);
    }
    wildSfx(got.some((t) => t.startsWith('$')) ? 'cash' : 'loot');
    toast(`Found ${got.join(', ')}${heavy ? '. Carry fuel to the furnace in the cab, gold to the train.' : ''}`, 'good');
    W3.floatText(v3(sp.enter ? sp.lootX : sp.doorX, 2.6, sp.enter ? sp.lootZ : sp.doorZ), 'Looted!', '#ffcd1f');
  }
  function markLooted(id) {
    looted.add(id);
    run.lootedIds = [...looted].slice(-300);
    for (const list of sites.values()) for (const s of list) if (s.id === id) s.looted = true;
    W3.place(id)?.setLooted(true);
  }

  /* ---------------------------------------------------------- collisions */
  function pushOut(o, r = 0.45) {
    for (const [sx, sz, sw, sd] of stationSolids(o.x)) {
      const dx = o.x - sx; const dz = o.z - sz; const hx = sw / 2 + r; const hz = sd / 2 + r;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) { const px = hx - Math.abs(dx); const pz = hz - Math.abs(dz); if (px < pz) o.x += Math.sign(dx || 1) * px; else o.z += Math.sign(dz || 1) * pz; }
    }
    for (const s of nearSites()) {
      const sp = s.spot;
      if (sp.enter && Math.abs(sp.x - o.x) < 12 && (o.y ?? 0) < sp.hgt + 0.5) {
        for (const [wx, wz, ww, wd] of sp.walls) {
          const hx = ww / 2 + r; const hz = wd / 2 + r; const dx = o.x - wx; const dz = o.z - wz;
          if (Math.abs(dx) < hx && Math.abs(dz) < hz) { const px = hx - Math.abs(dx); const pz = hz - Math.abs(dz); if (px < pz) o.x += Math.sign(dx || 1) * px; else o.z += Math.sign(dz || 1) * pz; }
        }
        continue;
      }
      if (!sp.solid || Math.abs(sp.x - o.x) > 12) continue;
      const hx = sp.w / 2 + r; const hz = sp.d / 2 + r;
      const dx = o.x - sp.x; const dz = o.z - sp.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz && (o.y ?? 0) < 4.5) {
        const px = hx - Math.abs(dx); const pz = hz - Math.abs(dz);
        if (px < pz) o.x += Math.sign(dx || 1) * px; else o.z += Math.sign(dz || 1) * pz;
      }
    }
  }

  /* ---------------------------------------------------------- the step */
  function stepTrain(dt) {
    const nb = nextBase();
    let target = train.throttle * topSpeed(run.up);
    if (!me.onTrain && !me.fly && !coop) target = 0;
    if (run.fuel <= 0) target = 0;
    if (!nb) { target = 0; train.throttle = 0; }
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
    if (train.v > 3 && Math.floor(train.dist / 7) !== Math.floor((train.dist - train.v * dt) / 7)) wildSfx('chug');
  }
  function checkArrival() {
    const nb = nextBase();
    if (nb && train.v === 0 && Math.abs(nb.km * 1000 - (train.x + LEN)) < 0.6) {
      reached.add(nb.km);
      if (host) train.throttle = 0;
      run.base = BASES.indexOf(nb);
      run.m = nb.km * 1000;
      wildSfx('bell');
      onBase(run.base, false);
    }
  }

  function stepMe(dt) {
    const f = fwd(); const r = v3(-f.z, 0, f.x);
    let mx = held.mx; let mz = held.mz;
    if (keys.has('w') || keys.has('arrowup') || held.up && !me.fly) mz += 1;
    if (keys.has('s') || keys.has('arrowdown') || held.down && !me.fly) mz -= 1;
    if (keys.has('a') || keys.has('arrowleft') || held.left) mx -= 1;
    if (keys.has('d') || keys.has('arrowright') || held.right) mx += 1;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (me.downT > 0) { mx = 0; mz = 0; }
    const dir = f.clone().multiplyScalar(mz).addScaledVector(r, mx);
    const moving = Math.min(1, dir.length());
    me.moving = lerp(me.moving, moving, Math.min(1, dt * 10));
    if (me.search) {
      if (moving > 0.1 || me.vy > 0.5) me.search = null;
      else { me.search.t += dt; if (me.search.t >= me.search.need) { finishSearch(me.search.site); me.search = null; } }
    }
    if (moving > 0.05 && me.aimT <= 0) me.ry = Math.atan2(dir.x, dir.z);
    if (me.aimT > 0) me.ry = Math.atan2(f.x, f.z);
    me.walk += moving * dt * 9;
    const sp = (me.fly ? 22 : (keys.has('shift') && !carry ? 7.5 : 5.4)) * (carry ? 0.62 : 1);
    if (me.fly) {
      me.x += dir.x * sp * dt; me.z += dir.z * sp * dt;
      let vy = 0;
      if (keys.has(' ') || (held.up && me.fly)) vy += 1;
      if (keys.has('q') || (held.down && me.fly)) vy -= 1;
      me.y = clamp(me.y + vy * 10 * dt, 0, 60);
    } else if (me.onTrain) {
      const lx0 = me.lx;
      me.lx += dir.x * sp * dt; me.lz += dir.z * sp * dt;
      // the tender's gangway is narrow, the cab has walls, and the boiler is solid
      const inTender = (x) => x > TENDER[0] && x < TENDER[1];
      if (inTender(me.lx) && Math.abs(me.lz) > 0.42) { if (!inTender(lx0) && Math.abs(me.lz) > 0.9) me.lx = lx0; else me.lz = clamp(me.lz, -0.42, 0.42); }
      if (me.lx > LOCO[0] - 0.1) { me.lz = clamp(me.lz, -1.22, 1.22); me.lx = Math.min(me.lx, CAB_END - 0.7); }
      const offEnd = me.lx < 0.2 || me.lx > LEN - 0.2;
      const offSide = Math.abs(me.lz) > 1.3;
      if (offEnd || offSide) {
        if (train.v < 4) {
          me.onTrain = false; me.x = train.x + me.lx; me.z = offSide ? Math.sign(me.lz) * 1.9 : me.lz; me.vy = 1.5;
        } else {
          me.lx = clamp(me.lx, 0.2, LEN - 0.2); me.lz = clamp(me.lz, -1.3, 1.3);
          if (performance.now() - toldSlow > 2500) { toldSlow = performance.now(); toast('Slow down to jump off'); }
        }
      }
      if (me.onTrain) {
        me.vy -= G * dt; me.y += me.vy * dt;
        if (me.y <= DECK) { me.y = DECK; me.vy = 0; }
        me.x = train.x + me.lx; me.z = me.lz;
      }
    }
    if (!me.onTrain && !me.fly) {
      me.x += dir.x * sp * dt; me.z += dir.z * sp * dt;
      me.z = clamp(me.z, -34, 34);
      pushOut(me);
      // the train pushes you aside instead of running through you
      if (me.x > train.x - 0.3 && me.x < train.x + LEN + 0.6 && Math.abs(me.z) < 1.6 && me.y < DECK - 0.2) {
        if (train.v > 6 && me.x > train.x + LEN - 1) { me.hp -= 25; me.hurtT = 0.5; me.vy = 6; shake = 0.6; wildSfx('hurt'); }
        me.z = Math.sign(me.z || 1) * 1.6;
      }
      const floor = floorAt(me.x, me.z);
      // step up onto a platform, but not up a wall
      if (floor > me.y + 0.6 && me.vy <= 0) { me.y = floor; }
      me.vy -= G * dt; me.y += me.vy * dt;
      // land on the deck if you jumped onto it
      if (me.vy < 0 && me.y > DECK - 0.35 && me.y < DECK + 0.6 && me.x > train.x + 0.2 && me.x < train.x + LEN - 0.2 && Math.abs(me.z) < 1.35 && train.v < 9) board();
      else if (me.y <= floor) { me.y = floor; me.vy = 0; }
    }
    me.x = Math.max(BASES[0].km * 1000 - 200, Math.min(GOAL + 300, me.x));
    me.cd = Math.max(0, me.cd - dt); me.swing = Math.max(0, me.swing - dt); me.aimT = Math.max(0, me.aimT - dt);
    me.hurtT = Math.max(0, me.hurtT - dt);
    if (me.downT > 0) {
      me.downT -= dt;
      if (me.downT <= 0) { me.hp = 60; board(); me.lx = 6; me.lz = 0; me.x = train.x + 6; toast('Back on your feet, on the train', 'good'); onRespawn(); }
    }
    if (me.reloading > 0) {
      me.reloading -= dt;
      if (me.reloading <= 0) {
        me.reloading = 0;
        const w = WEAPONS[run.weapon];
        const take = Math.min(w.mag - (run.mag[run.weapon] || 0), run.ammo);
        run.mag[run.weapon] = (run.mag[run.weapon] || 0) + take; run.ammo -= take;
      }
    }
  }

  // everyone the dead can go for: you, and (for the host) the riders with you
  function preyList() {
    const list = [];
    if (!dead && me.downT <= 0 && !me.fly) list.push({ uid: null, x: me.x, y: me.y, z: me.z, onTrain: me.onTrain });
    if (host) for (const [uid, o] of others) if (!o.down) list.push({ uid, x: o.x, y: o.y, z: o.z, onTrain: o.onTrain });
    return list;
  }
  function hitPrey(p, dmg) {
    if (!p.uid) hurtMe(dmg); else onDamage(p.uid, dmg);
  }
  function hurtMe(dmg) {
    if (dead || me.downT > 0 || me.fly) return;
    me.hp -= dmg; me.hurtT = 0.4; shake = Math.max(shake, 0.35); wildSfx('hurt'); me.search = null;
    if (carry && Math.random() < 0.35) letGo('You dropped it!');
    if (me.hp <= 0) { me.hp = 0; knockedOut(); }
  }
  function knockedOut() {
    if (coop) {
      // with friends you are only knocked down for a moment
      letGo();
      me.downT = 5; me.onTrain = false; wildSfx('sting');
      toast('You are down! Back up in 5 seconds…', 'bad');
      return;
    }
    dead = true;
    wildSfx('sting');
    setTimeout(() => onDeath({ ...run }), 1600);
  }

  function stepZombies(dt) {
    const seg = segOf(me.x);
    const night = isNight(run.time);
    const prey = preyList();
    // houses wake when someone comes near
    const focusList = [me, ...others.values()];
    for (const s of nearSites()) {
      if (!s.spawned && focusList.some((p) => Math.abs(s.x - p.x) < 70)) {
        s.spawned = true;
        const sp = s.spot;
        for (let i = 0; i < s.zombies; i++) {
          let zz;
          if (sp.enter) {
            // waiting inside, still as a statue, until someone comes in
            zz = addZombie(zombieKind(segOf(s.x)), sp.x + (Math.random() - 0.5) * 2 * (sp.inner.hw - 0.7), sp.z + (Math.random() - 0.5) * 2 * (sp.inner.hd - 1.1), false);
            zz.state = 'lurk'; zz.home = s; pushOut(zz, 0.4);
          } else if (s.kind === 'graveyard') {
            // under the graves: they climb out when you walk in
            zz = addZombie(zombieKind(segOf(s.x)), s.x - 3.5 + (i % 5) * 1.75, sp.z + (Math.floor(i / 5) * 2.6 - 0.5) * -s.side, false);
            zz.state = 'grave'; zz.y = -1.9;
          } else { zz = addZombie(zombieKind(segOf(s.x)), sp.x + (Math.random() - 0.5) * 8, sp.z + (Math.random() - 0.5) * 6, false); zz.state = 'lurk'; }
          zz.ry = Math.atan2(sp.doorX - zz.x, sp.doorZ - zz.z);
        }
      }
    }
    const inBase = BASES.some((b) => Math.abs(b.km * 1000 - me.x) < 120);
    spawnT -= dt;
    const alive = zs.filter((z) => z.state !== 'dead').length;
    if (spawnT <= 0 && !inBase && !boss && prey.length) {
      spawnT = night ? 2.2 + Math.random() * 2.4 : 9 + Math.random() * 8;
      const cap = (night ? 14 + seg * 2 : 5 + seg) + (coop ? others.size * 3 : 0);
      if (alive < cap) {
        const p = prey[Math.floor(Math.random() * prey.length)];
        const ahead = train.v > 8 ? 1 : (Math.random() < 0.5 ? -1 : 1);
        const n = night && Math.random() < 0.3 ? 3 : 1;
        // far enough off that you see them coming: crawling out of the dirt, or walking in from the hills
        const side = Math.random() < 0.5 ? -1 : 1;
        const far = Math.random() < 0.5;
        for (let i = 0; i < n; i++) addZombie(zombieKind(seg), p.x + ahead * (55 + Math.random() * 30 + i * 2), side * (far ? 26 + Math.random() * 8 : 8 + Math.random() * 16), !far);
      }
    }
    for (const z of zs) {
      const Z = ZOMBIES[z.kind];
      z.t += dt; z.hit = Math.max(0, z.hit - dt);
      if (z.state === 'dead') continue;
      if (z.state === 'grave') {
        if (prey.some((p) => Math.hypot(p.x - z.x, p.z - z.z) < 20)) { z.state = 'rise'; z.t = 0; W3.splat(v3(z.x, 0.1, z.z), 0x5a4a3a, 8, 3); if (Math.hypot(me.x - z.x, me.z - z.z) < 30) wildSfx('groan'); }
        continue;
      }
      if (z.state === 'lurk') {
        // standing in the dark until you come close, or come in, or shoot it
        const near = prey.some((p) => Math.hypot(p.x - z.x, p.z - z.z) < (night ? 13 : 9) || (z.home && insideOf(z.home.spot, p.x, p.z)));
        if (near || z.hit > 0) { z.state = 'wake'; z.t = 0; z.wakeT = 0.5 + Math.random() * 1.3; z.groan = 0; if (Math.hypot(me.x - z.x, me.z - z.z) < 30) wildSfx('groan'); }
        else { z.walk += dt * 0.3; continue; }
      }
      if (z.state === 'wake') {
        // a moment to turn and stagger before it comes for you
        const p0 = prey.reduce((b, p) => (!b || Math.hypot(p.x - z.x, p.z - z.z) < Math.hypot(b.x - z.x, b.z - z.z) ? p : b), null);
        if (p0) z.ry = Math.atan2(p0.x - z.x, p0.z - z.z);
        if (z.t > z.wakeT) { z.state = 'walk'; z.t = 0; }
        continue;
      }
      if (z.state === 'rise') {
        // clawing up out of the ground, dirt flying
        z.y = Math.min(0, -1.9 + z.t * 1.05);
        if (Math.random() < dt * 9) W3.puff(v3(z.x + (Math.random() - 0.5), 0.2, z.z + (Math.random() - 0.5)), { color: 0x7a6548, size: 0.7, grow: 1.4, life: 0.9 });
        if (z.t > 1.8) { z.state = 'walk'; z.t = 0; z.y = 0; }
        continue;
      }
      // the nearest rider
      let tgt = null; let best = 1e9;
      for (const p of prey) { const d = Math.hypot(p.x - z.x, p.z - z.z); if (d < best) { best = d; tgt = p; } }
      if (z === boss) { bossStep(z, tgt, dt); continue; }
      const aggro = night ? 60 : 38;
      const speed = Z.speed * (night ? 1.15 : 1);
      z.shotT = Math.max(0, z.shotT - dt);
      if (z.climb > 0) {
        // hauling itself up the side of the train
        z.climb -= dt; z.y = DECK * (1 - z.climb / 0.8); z.x = train.x + z.lx; z.z = Math.sign(z.lz) * (1.45 + z.climb * 0.8);
        if (z.climb <= 0) { z.onTrain = true; z.y = DECK; }
        continue;
      }
      if (z.onTrain) {
        // riding along, going for whoever is on board
        if (tgt && tgt.onTrain) {
          const dx = tgt.x - z.x; const dz = tgt.z - z.z; const d = Math.hypot(dx, dz) || 1;
          const k = Math.min(d, speed * dt) / d;
          z.lx += dx * k; z.lz = clamp(z.lz + dz * k, -1.3, 1.3); z.ry = Math.atan2(dx, dz); z.walk += dt * speed * 3;
        } else if (Math.random() < dt * 0.5) { z.onTrain = false; z.z = Math.sign(z.lz || 1) * 2.4; z.y = 0; }
        z.lx = clamp(z.lx, 0.3, LEN - 0.3);
        if (z.lx > TENDER[0] && z.lx < TENDER[1]) z.lz = clamp(z.lz, -0.42, 0.42);
        if (z.lx > LOCO[0] - 0.1) { z.lx = Math.min(z.lx, CAB_END - 0.25); z.lz = clamp(z.lz, -1.22, 1.22); }
        if (z.onTrain) { z.x = train.x + z.lx; z.z = z.lz; z.y = DECK; }
      } else {
        if (tgt && best < aggro) {
          // round by the door, not through the wall
          const rz = roomAt(z.x, z.z); const rt = roomAt(tgt.x, tgt.z);
          let gx = tgt.x; let gz = tgt.z;
          if (rz !== rt) { const door = rz || rt; const dd = Math.hypot(door.spot.doorX - z.x, door.spot.doorZ - z.z); if (dd > 0.8) { gx = door.spot.doorX; gz = door.spot.doorZ; } else { gx = door.spot.x; gz = door.spot.z; } }
          const dx = gx - z.x; const dz = gz - z.z;
          // dead outlaws keep their distance and shoot
          const hold = z.kind === 'outlaw' && best < 9 && best > 3;
          const gd = Math.hypot(dx, dz) || 1;
          const k = hold ? 0 : Math.min(gd, speed * dt) / gd;
          z.x += dx * k; z.z += dz * k; z.ry = Math.atan2(dx, dz); z.walk += hold ? 0 : dt * speed * 3;
        } else { z.x += Math.sin(z.t * 0.4 + z.wob) * 0.3 * dt; z.walk += dt; }
        for (const o of zs) if (o !== z && o.state !== 'dead' && !o.onTrain) { const dx = z.x - o.x; const dz = z.z - o.z; const d = Math.hypot(dx, dz); if (d < 0.8 && d > 0.001) { z.x += dx / d * (0.8 - d) * 0.5; z.z += dz / d * (0.8 - d) * 0.5; } }
        pushOut(z, 0.4);
        const alongside = z.x > train.x + 0.5 && z.x < train.x + LEN - 0.5;
        if (train.v > 7 && Math.abs(z.z) < 1.9 && z.x > train.x + LEN - 1.5 && z.x < train.x + LEN + 1.6) {
          // the train knocks them flying
          hurtZombie(z, train.v * 8, v3(4, 0, Math.sign(z.z || 1) * 5)); shake = Math.max(shake, 0.25);
        } else if (alongside && Math.abs(z.z) < 2.5 && tgt && tgt.onTrain && best < 10 && train.v < 9 && !(run.up.plating && train.v > 0.5) && z.kind !== 'brute') {
          // a slow train can be boarded
          z.climb = 0.8; z.lx = z.x - train.x; z.lz = Math.sign(z.z || 1) * 1.15;
          if (Math.hypot(me.x - z.x, me.z - z.z) < 30) toast('They\'re climbing aboard!', 'bad');
        } else if (Math.abs(z.z) < 1.7 && z.x > train.x && z.x < train.x + LEN) z.z = Math.sign(z.z || 1) * 1.7;
      }
      z.groan -= dt;
      if (z.groan <= 0) { z.groan = 5 + Math.random() * 9; if (Math.hypot(me.x - z.x, me.z - z.z) < 25) wildSfx('groan'); }
      z.atk = Math.max(0, z.atk - dt);
      // reaching you: the dead on the ground can't get at riders on the deck
      if (tgt && best < 1.25 && Math.abs(tgt.y - z.y) < 1 && z.atk <= 0) { z.atk = 1.0; z.claw = 0.3; hitPrey(tgt, Z.dmg); }
      // a dead outlaw's revolver
      if (z.kind === 'outlaw' && tgt && best > 3 && best < 17) {
        z.gun -= dt;
        if (z.gun <= 0) {
          z.gun = 2.2 + Math.random() * 1.4; z.shotT = 0.3;
          const from = v3(z.x, z.y + 1.4, z.z); const to = v3(tgt.x, tgt.y + 1.2, tgt.z);
          const hit = Math.random() < 0.5 * (tgt.onTrain && train.v > 8 ? 0.4 : 1) * (1 - best / 30);
          if (!hit) to.add(v3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
          W3.tracer(from, to, 0xff9a6a); W3.muzzle(from);
          if (Math.hypot(me.x - z.x, me.z - z.z) < 40) wildSfx('revolver');
          if (hit) hitPrey(tgt, 7);
        }
      }
      z.claw = Math.max(0, z.claw - dt);
    }
    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i];
      const far = z !== boss && Math.min(...focusList.map((p) => Math.abs(z.x - p.x))) > 220;
      if ((z.state === 'dead' && z.t > (z === boss ? 8 : 1.6)) || far) removeZombie(i);
    }
  }

  function bossStep(z, tgt, dt) {
    z.leap -= dt; z.atk = Math.max(0, z.atk - dt); z.howl = Math.max(0, z.howl - dt);
    if (z.air) {
      z.vy -= G * dt; z.y += z.vy * dt; z.x += z.vx * dt; z.z += z.vz * dt;
      if (z.y <= 0) {
        z.y = 0; z.air = false; shake = 0.9; wildSfx('thunder');
        W3.boom(v3(z.x, 0.2, z.z));
        for (const p of preyList()) if (Math.hypot(p.x - z.x, p.z - z.z) < 3.4) hitPrey(p, 26);
      }
      return;
    }
    if (!tgt) return;
    const dx = tgt.x - z.x; const dz = tgt.z - z.z; const d = Math.hypot(dx, dz);
    z.ry = Math.atan2(dx, dz);
    if (z.leap <= 0 && d > 5 && d < 24) {
      z.leap = 3.5 + Math.random() * 2.5; z.air = true; z.vy = 10; z.vx = dx / 1.1; z.vz = dz / 1.1;
      z.howl = 0.6; wildSfx('howl');
      return;
    }
    const sp = ZOMBIES.werewolf.speed * (z.hp < z.max / 3 ? 1.4 : 1);
    if (d > 2.2) { z.x += dx / d * sp * dt; z.z += dz / d * sp * dt; z.walk += dt * sp * 2.5; }
    else if (z.atk <= 0) { z.atk = 1.1; z.claw = 0.35; hitPrey(tgt, ZOMBIES.werewolf.dmg); }
    z.claw = Math.max(0, z.claw - dt);
    for (const mark of [0.66, 0.33]) {
      if (!z.called.includes(mark) && z.hp < z.max * mark) {
        z.called.push(mark); z.howl = 1.2; wildSfx('howl');
        toast('The Baron howls. The dead answer!', 'bad');
        for (let i = 0; i < 5 + others.size * 2; i++) addZombie(['walker', 'runner', 'outlaw'][i % 3], z.x + Math.cos(i * 1.3) * (8 + i), z.z + Math.sin(i * 1.3) * (8 + i));
      }
    }
  }

  function startBoss() {
    if (!host) return;
    run.time = DUSK + 100;   // the full moon is up
    const x = train.x + LEN + 22;
    boss = addZombie('werewolf', x, 6, false);
    boss.hp = boss.max = ZOMBIES.werewolf.hp * (1 + others.size * 0.6);
    for (let i = 0; i < 4; i++) addZombie(i % 2 ? 'walker' : 'runner', x + 4 + i * 2.5, -6 + i * 3);
    wildSfx('howl');
  }

  function stepBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      b.t += dt; b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.x += dt * 12;
      if (Math.random() < 0.5) W3.puff(b.mesh.position, { color: 0xffd27a, size: 0.25, grow: 0.5, life: 0.3, additive: true });
      if (b.y <= W3.groundY(b.x, b.z) + 0.2 || b.t > 2.5) {
        scene.remove(b.mesh); bombs.splice(i, 1);
        wildSfx('shotgun'); wildSfx('thunder');
        shake = 0.8;
        W3.boom(v3(b.x, 0.3, b.z));
        for (const z of zs) if (z.state !== 'dead' && Math.hypot(z.x - b.x, z.z - b.z) < 5) hurtZombie(z, 160, v3(Math.sign(z.x - b.x) * 3, 0, Math.sign(z.z - b.z) * 3));
        if (Math.hypot(me.x - b.x, me.z - b.z) < 3 && !me.fly && !me.onTrain) hurtMe(20);
      }
    }
  }

  function step(dt) {
    if (host) {
      run.time += dt;
      stepTrain(dt);
    } else stepGuest(dt);
    // warn before night falls
    const ud = untilDusk(run.time);
    if (lastDusk > 45 && ud <= 45 && ud > 0 && !boss) { toast('The sun is going down! Night in under a minute: load coal and get back to the train.', 'bad'); wildSfx('bell'); }
    lastDusk = ud;
    const nightNow = isNight(run.time);
    if (nightNow && !wasNight && !boss) { toast('Night has fallen. The dead are out in numbers.', 'bad'); wildSfx('groan'); }
    wasNight = nightNow;
    checkArrival();
    stepMe(dt);
    if (host) stepZombies(dt);
    stepBombs(dt);
    run.m = Math.max(run.m, Math.min(GOAL, train.x + LEN));
    run.hp = me.hp;
    shake = Math.max(0, shake - dt * 1.6);
    if (lightAt(run.time) < 0.2 && (segOf(me.x) >= 4 || Math.random() < 0.3) && Math.random() < dt * 0.05) { flashT = 0.3; wildSfx('thunder', 0.4); }
    flashT = Math.max(0, flashT - dt);
  }

  /* ---------------------------------------------------------- coop */
  let world = null; let worldAt = 0;
  function snapshot() {
    return {
      t: Math.round(run.time * 10) / 10,
      tr: [Math.round(train.x * 100) / 100, Math.round(train.v * 100) / 100, train.throttle],
      f: Math.round(run.fuel * 10) / 10,
      b: run.base,
      z: zs.filter((z) => z.state !== 'dead' || z.t < 1).slice(0, 40).map((z) => [z.id, KINDS.indexOf(z.kind), Math.round(z.x * 10) / 10, Math.round(z.z * 10) / 10, Math.round(z.y * 10) / 10, Math.round(z.hp), z.state === 'dead' ? 2 : z.state === 'rise' ? 1 : 0, Math.round(z.ry * 100) / 100, z.claw > 0 ? 1 : 0, z.howl > 0 ? 1 : 0, z.shotT > 0 ? 1 : 0]),
      boss: boss ? boss.id : 0,
      bd: bossDown ? 1 : 0,
    };
  }
  function applyWorld(w) { world = w; worldAt = performance.now(); }
  function stepGuest(dt) {
    if (!world) return;
    const [tx, tv, tt] = world.tr || [train.x, 0, 0];
    // follow the host's train smoothly, guessing ahead between snapshots
    const ahead = tx + tv * Math.min(0.5, (performance.now() - worldAt) / 1000);
    train.v = tv; train.throttle = tt;
    train.x = Math.abs(ahead - train.x) > 30 ? ahead : lerp(train.x, ahead, Math.min(1, dt * 8));
    train.dist += tv * dt;
    run.fuel = world.f;
    run.time = lerp(run.time, world.t, Math.min(1, dt * 2)) + dt * 0.5;
    if (Math.abs(run.time - world.t) > 5) run.time = world.t;
    const seen = new Set();
    for (const [id, k, x, z, y, hp, st, ry, claw, howl, shot] of world.z || []) {
      seen.add(id);
      let zz = zs.find((o) => o.id === id);
      if (!zz) { zz = addZombie(KINDS[k], x, z, false, id); zz.y = y; if (KINDS[k] === 'werewolf') boss = zz; }
      zz.tx = x; zz.tz = z; zz.ty = y; zz.hp = hp; zz.ry = ry; zz.claw = claw ? 0.3 : 0; zz.howl = howl ? 0.5 : 0;
      zz.state = st === 2 ? 'dead' : st === 1 ? 'rise' : 'walk';
      if (shot && !zz.shotT) { const from = v3(x, y + 1.4, z); W3.tracer(from, v3(me.x, me.y + 1.2, me.z).add(v3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), 0xff9a6a); W3.muzzle(from); wildSfx('revolver'); }
      zz.shotT = shot ? 0.3 : 0;
    }
    for (let i = zs.length - 1; i >= 0; i--) if (!seen.has(zs[i].id) && zs[i].state !== 'dead') { zs[i].state = 'dead'; zs[i].t = 0; }
    for (const z of zs) {
      z.t += dt;
      const d = Math.hypot(z.tx - z.x, z.tz - z.z);
      z.walk += Math.min(d, 3) * dt * 6;
      z.x = lerp(z.x, z.tx, Math.min(1, dt * 8)); z.z = lerp(z.z, z.tz, Math.min(1, dt * 8)); z.y = lerp(z.y, z.ty ?? 0, Math.min(1, dt * 8));
    }
    for (let i = zs.length - 1; i >= 0; i--) if (zs[i].state === 'dead' && zs[i].t > 1.6 && !seen.has(zs[i].id)) removeZombie(i);
    if (world.bd && !bossDown) { bossDown = true; wildSfx('howl'); setTimeout(() => onBossDown(), 1800); }
  }
  function applyEvent(ev) {
    if (!host) return;
    if (ev.type === 'hit') { const z = zs.find((o) => o.id === ev.zid); if (z) hurtZombie(z, ev.dmg, null, ev.by || 'guest'); }
    if (ev.type === 'fuel') {
      run.fuel = Math.min(100, run.fuel + (Number(ev.n) || 0));
      if (performance.now() - remoteFuelTold > 4000) { remoteFuelTold = performance.now(); toast(`${ev.name || 'A friend'} fed the firebox`, 'good'); }
    }
  }
  function setOthers(map) {
    // map: uid → { x, y, z, ry, mv, name, face, onTrain, lx, down, w }
    for (const [uid, o] of others) if (!map.has(uid)) { scene.remove(o.char.group); o.char.dispose(); others.delete(uid); }
    for (const [uid, s] of map) {
      let o = others.get(uid);
      if (!o) {
        o = { char: makeChar(T, 'rider', { face: s.faceImg || null, name: s.name || 'Rider' }), x: s.x, y: s.y, z: s.z, walk: 0 };
        scene.add(o.char.group); others.set(uid, o);
      }
      Object.assign(o, { tx: s.x, ty: s.y, tz: s.z, ry: s.ry, mv: s.mv, onTrain: s.onTrain, lx: s.lx, down: s.down, w: s.w, name: s.name });
    }
  }
  function selfState() {
    return { x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, z: Math.round(me.z * 100) / 100, ry: Math.round(me.ry * 100) / 100, mv: me.moving > 0.2 ? 1 : 0, onTrain: me.onTrain, lx: Math.round(me.lx * 100) / 100, down: me.downT > 0, w: run.weapon };
  }

  /* ---------------------------------------------------------- drawing */
  function draw(dt) {
    const light = lightAt(run.time);
    const phase = (((run.time % DAY_LEN) + DAY_LEN) % DAY_LEN) / (DUSK + 60);
    const red = boss && boss.state !== 'dead' ? 1 : 0;
    // the world round the camera
    const focusX = me.x;
    W3.update(focusX, nearSites());
    for (const s of nearSites()) { const p = W3.place(s.id); if (p && s.looted && p.glow.visible) p.setLooted(true); }
    // the train
    trainModel.group.position.x = train.x;
    trainModel.update(train.v, dt, 1 - light);
    if (train.throttle > 0 || train.v > 0.5) {
      if (Math.random() < dt * (3 + train.throttle * 14)) {
        const p = trainModel.stackTop.clone(); p.x += train.x;
        W3.puff(p, { color: light < 0.4 ? 0x555566 : 0xe4e4e8, size: 1.1, grow: 2.6, life: 2.6, vel: v3(-train.v * 0.6 + (Math.random() - 0.5), 2.4 + Math.random(), (Math.random() - 0.5) * 0.8) });
      }
    }
    // you
    meChar.group.position.set(me.x, me.y, me.z);
    meChar.group.rotation.y = me.ry;
    meChar.group.visible = true;
    const w = WEAPONS[run.weapon];
    meChar.hold(light < 0.45 && run.weapon === 'fists' ? 'lantern' : run.weapon === 'fists' ? null : run.weapon);
    meChar.pose({ walk: me.walk, moving: me.moving, aim: w.kind === 'gun' ? clamp(me.aimT * 2, 0, 1) : 0, swing: me.swing > 0 ? 1 - me.swing / 0.3 : 0, hurt: me.hurtT, fall: me.downT > 0 ? 1 : 0 });
    lantern.position.set(me.x, me.y + 2.2, me.z);
    lantern.intensity = (1 - light) * 26;
    // others riding with you
    for (const o of others.values()) {
      const tx = o.onTrain && typeof o.lx === 'number' ? train.x + o.lx : o.tx;
      o.x = Math.abs(tx - o.x) > 20 ? tx : lerp(o.x, tx, Math.min(1, dt * 10));
      o.y = lerp(o.y, o.ty, Math.min(1, dt * 10)); o.z = lerp(o.z, o.tz, Math.min(1, dt * 10));
      o.walk += (o.mv ? 9 : 0) * dt;
      o.char.group.position.set(o.x, o.y, o.z); o.char.group.rotation.y = o.ry || 0;
      o.char.hold(o.w && o.w !== 'fists' ? o.w : light < 0.45 ? 'lantern' : null);
      o.char.pose({ walk: o.walk, moving: o.mv ? 1 : 0, fall: o.down ? 1 : 0 });
    }
    // the dead
    for (const z of zs) {
      const g = z.char.group;
      g.visible = z.state !== 'grave';
      g.position.set(z.x, z.y, z.z);
      g.rotation.y = z.ry;
      if (z.kind === 'werewolf') z.char.pose({ walk: z.walk, moving: z.air ? 0 : 1, swing: z.claw > 0 ? 1 : 0, howl: z.howl > 0 ? 1 : 0, hurt: z.hit * 4, fall: z.state === 'dead' ? Math.min(1, z.t * 1.2) : 0, leap: z.air ? 1 : 0 });
      else z.char.pose({ walk: z.walk, moving: z.state === 'walk' ? 1 : 0.2, swing: z.claw > 0 ? 1 - z.claw / 0.3 : 0, hurt: z.hit * 4, fall: z.state === 'dead' ? Math.min(1, z.t * 2) : 0, aim: z.kind === 'outlaw' && z.shotT > 0 ? 1 : 0, reach: z.climb > 0 ? 1.6 : z.kind === 'outlaw' ? 0.2 : 1 });
      if (z.state === 'dead' && z.t > 0.9) g.position.y -= (z.t - 0.9) * 1.5;
    }
    // the things lying about, tumbleweeds and dust on the wind
    for (const d of drops) { if (d.lx !== null) { d.x = train.x + d.lx; d.mesh.position.x = d.x; } d.t += dt; d.mesh.children[d.mesh.children.length - 1].material.opacity = 0.35 + Math.sin(d.t * 4) * 0.2; }
    weather(dt, light);
    // the camera follows you from behind your shoulder
    // which room you are in, if any
    const room = me.onTrain || me.fly ? null : nearSites().find((s) => s.spot.enter && insideOf(s.spot, me.x, me.z)) || null;
    if (room !== inside) { if (inside) W3.place(inside.id)?.setInside(false); inside = room; }
    if (inside) W3.place(inside.id)?.setInside(true);
    W3.room(inside ? { x: inside.spot.x, y: inside.spot.hgt - 0.9, z: inside.spot.z } : null, light);
    W3.stepDoors(me.x, me.z, dt);
    const f = fwd();
    const firstP = fp && !trainCam;
    meChar.group.visible = !firstP;
    vm.group.visible = firstP && me.downT <= 0;
    if (firstP) {
      const wantFov = ads ? 52 : 72;
      if (Math.abs(camera.fov - wantFov) > 0.1) { camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
      vm.hold(run.weapon === 'fists' ? (light < 0.45 ? 'lantern' : null) : run.weapon);
      vm.update(dt, { walk: me.walk, moving: me.moving, aim: ads ? 1 : 0, swing: me.swing > 0 ? 1 - me.swing / 0.3 : 0, reload: me.reloading > 0 ? 1 : 0, run: keys.has('shift') && me.moving ? 1 : 0 });
      const bob = Math.abs(Math.cos(me.walk)) * 0.05 * me.moving * (ads ? 0.3 : 1);
      const e = eye(); e.y += bob - (me.downT > 0 ? 1.2 : 0);
      camera.position.copy(e);
      if (shake > 0) camera.position.add(v3((Math.random() - 0.5) * shake * 0.15, (Math.random() - 0.5) * shake * 0.15, 0));
      camera.lookAt(e.clone().add(look()));
    } else if (trainCam) {
      drawTrainCam(dt);
    } else {
      if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
      const tgt = v3(me.x, me.y + 1.6, me.z);
      // indoors: close over the shoulder at head height, not looking down from the rafters
      const dist = inside ? Math.min(cam.dist, 3.6) : cam.dist;
      const pitch = inside ? clamp(cam.pitch, 0.25, 0.5) : cam.pitch;
      const back = dist * Math.cos(pitch);
      const pos = tgt.clone().addScaledVector(f, -back).add(v3(0, dist * Math.sin(pitch) + 0.4, 0));
      pos.addScaledVector(v3(-f.z, 0, f.x), inside ? 0.3 : 0.9);
      const gy = floorAt(pos.x, pos.z) + 0.6;
      if (pos.y < gy) pos.y = gy;
      if (inside) {   // keep the camera inside the room, under the ceiling, so walls never block it
        for (let i = 0; i < 12 && !insideOf(inside.spot, pos.x, pos.z); i++) pos.lerp(tgt, 0.18);
        pos.y = Math.min(pos.y, (inside.spot.hgt || 3.4) - 0.35);
      }
      // a soft follow: the camera eases after you and the aim point trails a little,
      // like someone holding it, instead of being bolted to your back
      const lookAt = tgt.clone().addScaledVector(f, inside ? 1.5 : 4);
      const jump = camera.position.distanceTo(pos) > 30;
      camera.position.lerp(pos, jump ? 1 : 1 - Math.exp(-dt * 7));
      camLook.lerp(lookAt, jump || camLook.lengthSq() === 0 ? 1 : 1 - Math.exp(-dt * 10));
      if (shake > 0) camera.position.add(v3((Math.random() - 0.5) * shake * 0.4, (Math.random() - 0.5) * shake * 0.4, 0));
      const sway = me.moving * 0.025;
      camera.lookAt(camLook.x, camLook.y + Math.sin(me.walk * 2) * sway, camLook.z);
    }
    W3.setSky(v3(me.x, 0, me.z), flashT > 0 ? Math.max(light, flashT * 2) : light, phase, red);
    W3.stepFx(dt);
    W3.render();
  }

  // the train camera: film shots that follow the train down the line
  const SHOTS = [
    (F) => ({ pos: v3(F - 9, 3.2, -13), at: v3(F - 7, 2, 0) }),                          // alongside
    (F, X) => ({ pos: v3(X, 1.4, -4.2), at: v3(F, 2.4, 0) }),                             // low, as it thunders past
    (F) => ({ pos: v3(train.x - 16, 15, 9), at: v3(F + 6, 0, 0) }),                       // from above and behind
    (F) => ({ pos: v3(F - 3.5, 1.1, -3.1), at: v3(F - 1, 1.0, 0) }),                      // the wheels
    (F) => ({ pos: v3(F - 12, 7, 30), at: v3(F - 14, 2, 0) }),                            // wide, across the land
    (F) => ({ pos: v3(F - 24, 5.5, 0.4), at: v3(F + 10, 3, 0) }),                         // from the back of the train
  ];
  function drawTrainCam(dt) {
    const F = train.x + LEN;
    shotT -= dt;
    if (shotT <= 0) { shot = (shot + 1) % SHOTS.length; shotT = 7; shotX = F + 40 + train.v * 2; camera.position.copy(SHOTS[shot](F, shotX).pos); }
    const { pos, at } = SHOTS[shot](F, shotX);
    pos.y = Math.max(pos.y, floorAt(pos.x, pos.z) + 0.6);
    camera.position.lerp(pos, Math.min(1, dt * 3));
    camera.lookAt(at);
  }
  function setTrainCam(v) {
    trainCam = v; shotT = 0; shot = -1;
    toast(v ? 'Train camera. Press T (or the camera button) to go back.' : 'Back to your rider.');
  }

  // tumbleweeds roll across the dry lands; dust hangs in the air everywhere
  const weeds = [];
  const weedMat = new T.MeshStandardMaterial({ color: 0x9a7a4a, roughness: 1 });
  const weedGeo = (() => {
    const parts = [];
    for (let i = 0; i < 7; i++) { const g = new T.TorusGeometry(0.42, 0.025, 4, 14); g.rotateX(i * 0.9); g.rotateY(i * 1.7); g.scale(1, 0.85 + (i % 3) * 0.08, 1); parts.push(g.toNonIndexed()); }
    const core = new T.IcosahedronGeometry(0.22, 0); parts.push(core.toNonIndexed());
    const n = parts.reduce((t, g) => t + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); let o = 0;
    for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    return geo;
  })();
  const dustGeo = new T.BufferGeometry();
  const dustPos = new Float32Array(400 * 3);
  for (let i = 0; i < 400; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 60; dustPos[i * 3 + 1] = Math.random() * 12; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 60; }
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
  const dust = new T.Points(dustGeo, new T.PointsMaterial({ color: 0xffe2b0, size: 0.07, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(dust);
  function weather(dt, light) {
    const dry = DESERT.includes(BASES[segOf(me.x)].land);
    while (dry && weeds.length < 4) {
      const m = new T.Mesh(weedGeo, weedMat);
      m.scale.setScalar(1 + Math.random() * 0.6);
      m.castShadow = true;
      m.position.set(me.x + (Math.random() - 0.3) * 80, 0.5, -40 - Math.random() * 10);
      scene.add(m); weeds.push({ m, v: 3 + Math.random() * 3, hop: Math.random() * 6 });
    }
    for (let i = weeds.length - 1; i >= 0; i--) {
      const w = weeds[i];
      w.hop += dt * w.v;
      w.m.position.z += w.v * dt; w.m.position.x -= w.v * 0.3 * dt;
      w.m.position.y = 0.5 + Math.abs(Math.sin(w.hop)) * 0.7;
      w.m.rotation.x += w.v * dt; w.m.rotation.z += w.v * 0.4 * dt;
      if (w.m.position.z > 40 || Math.abs(w.m.position.x - me.x) > 90 || !dry) { scene.remove(w.m); weeds.splice(i, 1); }
    }
    dust.position.set(camera.position.x, 0, camera.position.z);
    for (let i = 0; i < 400; i++) {
      dustPos[i * 3] += (0.4 + Math.sin(i) * 0.2) * dt; dustPos[i * 3 + 2] += 0.6 * dt; dustPos[i * 3 + 1] += Math.sin(run.time + i) * 0.05 * dt;
      if (dustPos[i * 3 + 2] > 30) dustPos[i * 3 + 2] -= 60;
      if (dustPos[i * 3] > 30) dustPos[i * 3] -= 60;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dust.material.color.set(light > 0.4 ? 0xffe2b0 : 0xa8b8ff);
    dust.material.opacity = dry ? 0.55 : 0.3;
  }

  function hud() {
    const w = WEAPONS[run.weapon];
    const nb = nextBase();
    onHud({
      m: run.m, km: run.m / 1000, hp: me.hp, fuel: run.fuel, cash: run.cash, loot: haulValue(run), ammo: run.ammo,
      mag: w.kind === 'gun' ? run.mag[run.weapon] || 0 : null, magMax: w.mag || 0, reloading: me.reloading > 0,
      weapon: run.weapon, weapons: run.weapons, bag: run.bag, speed: train.v, throttle: train.throttle,
      fp: fp && !trainCam, ads, furnace: atFurnace(),
      onTrain: me.onTrain, night: isNight(run.time), light: lightAt(run.time), prompt: prompt(), fly: me.fly,
      next: nb ? { name: nb.name, left: Math.max(0, nb.km * 1000 - (train.x + LEN)) } : null, kills: run.kills,
      boss: boss && boss.state !== 'dead' ? { hp: Math.max(0, boss.hp), max: boss.max } : null,
      search: me.search ? me.search.t / me.search.need : null, down: me.downT > 0 ? Math.ceil(me.downT) : 0,
      driver: host, hurt: me.hurtT, carry: carry ? HEAVY[carry.id] : null, dusk: Math.ceil(untilDusk(run.time)), trainCam,
    });
  }

  const camLook = v3(0, 0, 0);
  function frame(t) {
    const cap = window.__quickzyCapture;   // a frame-by-frame recording steps the game itself
    if (!cap) raf = requestAnimationFrame(frame);
    const dt = cap ? 1 / cap.fps : Math.min(0.05, (t - (last || t)) / 1000);
    if (cap) cap.t += dt;
    last = t;
    if (!paused && !dead) step(dt);
    else if (coop && host && paused) { /* the world waits while the host shops */ }
    draw(dt);
    q.frame(dt);
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; hud(); }
  }

  // start behind you, looking down the line
  me.x = train.x + me.lx; me.z = me.lz;
  cam.yaw = 0;
  meChar.hold(run.weapon);

  return {
    three: true,
    start() { const cap = window.__quickzyCapture; if (cap) cap.step = () => frame(0); else raf = requestAnimationFrame(frame); },
    stop() {
      cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
      canvas.removeEventListener('pointerdown', pdown); canvas.removeEventListener('pointermove', pmove);
      canvas.removeEventListener('pointerup', pup); canvas.removeEventListener('pointercancel', pup);
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', ctx);
      document.removeEventListener('mousemove', mmove); document.removeEventListener('mousedown', mdown); document.removeEventListener('mouseup', mup);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      W3.dispose();
    },
    pause(v) { paused = v; keys.clear(); ads = false; if (v && document.pointerLockElement === canvas) document.exitPointerLock(); Object.assign(held, { left: false, right: false, up: false, down: false, mx: 0, mz: 0 }); },
    held, use, attack, jump, reload, feed, heal, dynamite, pickWeapon, setThrottle, throttle, toggleFly,
    view: (v) => setView(v ?? !fp), get firstPerson() { return fp; }, aim(v) { ads = !!v; },
    trainCam: (v) => setTrainCam(v ?? !trainCam), get watching() { return trainCam; },
    look(dx, dy) { cam.yaw += dx; if (fp) fpPitch = clamp(fpPitch - dy, -1.35, 1.35); else cam.pitch = clamp(cam.pitch + dy, -0.15, 1.2); },
    healFull() { me.hp = 100; run.hp = 100; },
    hurt: hurtMe,
    startBoss,
    restUntilMorning() {
      const t = ((run.time % DAY_LEN) + DAY_LEN) % DAY_LEN; run.time += (DAY_LEN - t) + 5;
      if (host) for (let i = zs.length - 1; i >= 0; i--) removeZombie(i);
    },
    // coop
    snapshot, applyWorld, applyEvent, setOthers, selfState, markLooted,
    get role() { return role; },
    _hurtBoss(n) { if (boss) hurtZombie(boss, n); },
    // owner tools: travel to any base, finish the fight, full kit
    get owner() { return canFly(); },
    ownerGo(i) {
      if (!canFly() || !host || !BASES[i] || i === 0) return false;
      const km = BASES[i].km;
      reached.clear(); for (const b of BASES) if (b.km < km) reached.add(b.km);
      run.base = i - 1; run.m = Math.max(run.m, km * 1000 - 1);
      train.x = km * 1000 - LEN; train.v = 0; train.throttle = 0; train.dist = km * 1000;
      for (let k = zs.length - 1; k >= 0; k--) if (zs[k] !== boss) removeZombie(k);
      if (carry) letGo();
      me.fly = false; me.onTrain = true; me.lx = CAB_END - 1.2; me.lz = 0; me.y = DECK; me.vy = 0; me.x = train.x + me.lx; me.z = 0;
      run.time = 60;   // arrive in the morning
      return true;
    },
    ownerWin() {
      if (!canFly() || !host) return false;
      if (boss && boss.state !== 'dead') { hurtZombie(boss, boss.hp + 1); return true; }
      return this.ownerGo(6);
    },
    ownerKit() {
      if (!canFly()) return false;
      for (const w of WEAPON_ORDER) if (!run.weapons.includes(w)) run.weapons.push(w);
      for (const w of WEAPON_ORDER) if (WEAPONS[w].mag) run.mag[w] = WEAPONS[w].mag;
      run.ammo = Math.max(run.ammo, 999);
      run.bag.bandage = Math.max(run.bag.bandage || 0, 10); run.bag.dynamite = Math.max(run.bag.dynamite || 0, 10); run.bag.coal = Math.max(run.bag.coal || 0, 10);
      run.up = { engine: 3, firebox: 3, plating: 1 };
      run.fuel = 100; me.hp = 100; run.hp = 100;
      run.cash = Math.max(run.cash, 5000);
      run.weapon = 'rifle';
      return true;
    },
    get state() { return { run, train: { ...train }, me: { ...me }, zombies: zs.length, others: others.size, three: true }; },
    _warp(m) { for (const b of BASES) if (b.km * 1000 < m) { reached.add(b.km); run.base = BASES.indexOf(b); } train.x = m - LEN; me.onTrain = true; me.lx = 14; me.lz = 0; me.y = DECK; me.x = train.x + me.lx; run.m = Math.max(run.m, m); },
    _kill() { me.hp = 0; knockedOut(); },
    _spawn(kind = 'walker', dx = 8, dz = 3) { return addZombie(kind, me.x + dx, me.z + dz, false).id; },
    _night() { run.time = DUSK + 100; },
    _aimAt() { const e = eye(); let best = null; for (const z of zs) if (z.hp > 0 && z.state !== 'rise') { const d = Math.hypot(z.x - e.x, z.z - e.z); if (!best || d < best.d) best = { z, d }; } if (!best) return false; const z = best.z; cam.yaw = Math.atan2(z.z - e.z, z.x - e.x); fpPitch = Math.atan2(z.y + 1.25 - e.y, best.d); return true; },
    _carry(id = 'coal') { addDrop(id, me.x + 0.5, me.z); return drops.length; },
    get carrying() { return carry ? carry.id : null; },
    _house(kind = 'house') {
      const s = [0, 1, 2, 3, 4, 5].flatMap((k) => stretch(k)).find((x) => x.kind === kind && !x.looted);
      train.x = s.x - LEN - 8; train.v = 0; train.throttle = 0;
      me.onTrain = false; me.x = s.spot.doorX; me.z = s.spot.doorZ; me.y = 0; me.vy = 0;
      cam.yaw = Math.atan2(s.spot.z - me.z, 0); cam.pitch = 0.32;
      return { id: s.id, x: s.spot.x, z: s.spot.z, lootX: s.spot.lootX, lootZ: s.spot.lootZ, doorX: s.spot.doorX, doorZ: s.spot.doorZ };
    },
    _place(x, z, yaw = null) { me.x = x; me.z = z; if (yaw !== null) cam.yaw = yaw; },
    get inside() { return inside ? inside.id : null; },
    get drawCalls() { return W3.renderer.info.render.calls; },
  };
}
