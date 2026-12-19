// wildrails.js — the Wild Rails page: the event hub, the ride-together
// lobby, the game with its buttons and shop, and the badge at the end.
//
// No questions here: drive the train 60 km to Haven, past 6 bases. Each base
// saves your solo run (on this device), so you can stop and carry on later.
// Solo rides work with no internet; riding with friends needs it. The first
// time you reach Haven you get the Wild Rails badge, 1000 coins and the
// Rail Legend blook. Only the owner can fly.

import { h, fill } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { wildBadge } from '../ui/badges.js';
import { pageTitle } from './parts.js';
import { navigate } from '../router.js';
import { blook, blookImage } from '../ui/blooks.js';
import { celebrate } from '../ui/confetti.js';
import { wildSfx, stopMusic } from '../game/sound.js';
import { OWNER_UID } from '../config.js';
import * as session from '../services/session.js';
import { me as progressMe } from '../services/progress.js';
import { BASES, WEAPONS, WEAPON_ORDER, SHOP, FINISH_COINS, newRun, wildOpen, wildDaysLeft, haulRows, sellRow } from '../game/wildrails/data.js';
import { createWildRails } from '../game/wildrails/engine.js';
import * as films2D from '../game/wildrails/cutscene.js';
import { loadThree, want3D } from '../game/arcade/three.js';

const KEY = 'quickzy.wildrails';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const home = () => (location.pathname.startsWith('/app') ? '/app' : '/');
const fmt = (n) => Math.round(n || 0).toLocaleString();
// the owner's account; automated tests on this computer can stand in for it
const testOwner = () => { try { return navigator.webdriver && /^(localhost|127\.)/.test(location.hostname) && localStorage.getItem('quickzy.test.owner') === '1'; } catch { return false; } };
const isAdmin = () => session.me()?.uid === OWNER_UID || testOwner();
const myFace = () => (session.myProfile() || {}).blook || 'cowboy';
const hasBadge = () => Boolean((session.myProfile() || {}).wildRails) || Boolean(load().badge);
// the 3D world and films, unless Lite games is on (or 3D can't start): then the 2D ones
const films = () => (want3D() ? import('../game/wildrails/films3d.js').catch(() => films2D) : Promise.resolve(films2D));
const playWildIntro = (o) => films().then((f) => f.playWildIntro(o));
const playBossIntro = (o) => films().then((f) => f.playBossIntro(o));
const playWildEnding = (o) => films().then((f) => f.playWildEnding(o));
async function makeEngine(canvas, opts) {
  // the station signs are painted in the Western font, so have it ready first
  await (document.fonts?.load('64px Rye').catch(() => null));
  if (want3D()) {
    try {
      const [T, E] = await Promise.all([loadThree(), import('../game/wildrails/engine3d.js')]);
      return E.createWildRails3D(T, canvas, opts);
    } catch (e) { console.warn('Wild Rails 3D could not start, using 2D', e); }
  }
  const flat = canvas.cloneNode();
  canvas.replaceWith(flat);
  return createWildRails(flat, opts);
}

export default function WildRails() {
  pageTitle('Wild Rails');
  stopMusic();
  const root = h('div', { class: 'wr' });
  let game = null;
  let room = null;
  let offs = [];
  let alive = true;

  function clear() {
    if (game) { game.stop(); game = null; }
    offs.forEach((f) => f()); offs = [];
  }
  function leaveRoom() { if (room) { room.leave(); room = null; } }

  /* ----------------------------------------------------------- the hub */
  function hub() {
    clear();
    leaveRoom();
    const data = load();
    const open = wildOpen() || isAdmin();
    const saved = data.run && data.run.base > 0 ? data.run : null;
    const done = hasBadge();
    const online = navigator.onLine !== false;
    const codeIn = h('input', { class: 'wr-code-in', placeholder: 'CODE', maxlength: 5, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Room code', oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); } });
    const coopMsg = h('p', { class: 'wr-coop-msg' });
    let friends = false;
    const friendBox = h('div', { class: 'wr-friends', hidden: true },
      h('button', { class: 'wr-mbtn is-small', disabled: !online, onclick: () => hostRide(coopMsg) }, 'Host a ride'),
      h('div', { class: 'wr-join' }, codeIn, h('button', { class: 'wr-mbtn is-small', disabled: !online, onclick: () => joinRide(codeIn.value, coopMsg) }, 'Join')),
      h('small', {}, online ? 'Up to 6 riders on one train. Needs the internet.' : 'You are offline. Solo rides still work.'),
      coopMsg);
    fill(root,
      h('div', { class: 'wr-hub is-menu' },
        h('div', { class: 'wr-sky' }, h('div', { class: 'wr-moon' }), h('div', { class: 'wr-hills' }), h('div', { class: 'wr-hub-train' }, h('i'), h('i'), h('i'))),
        h('a', { class: 'wr-back', href: home(), onclick: (e) => { e.preventDefault(); navigate(home()); } }, icon('arrowLeft', { size: 18 }), 'Back'),
        h('div', { class: 'wr-menu' },
          h('h1', { class: 'wr-title' }, 'WILD RAILS'),
          h('div', { class: 'wr-menu-tag' }, open && wildOpen() ? `Event: ${wildDaysLeft()} days left` : open ? 'Event preview (owner)' : 'The event has ended'),
          open ? h('div', { class: 'wr-menu-list' },
            saved ? h('button', { class: 'wr-mbtn is-main', onclick: () => play(saved) }, `Continue from ${BASES[saved.base].name}`) : null,
            h('button', { class: `wr-mbtn${saved ? '' : ' is-main'}`, onclick: () => { if (!saved || confirm('Start again from the first base? Your saved run is lost.')) start(); } }, saved ? 'New run' : 'Play'),
            h('button', { class: 'wr-mbtn', onclick: () => { friends = !friends; friendBox.hidden = !friends; } }, 'Ride with friends'),
            friendBox,
            h('button', { class: 'wr-mbtn', onclick: () => watch() }, 'Watch the opening'),
            done ? h('button', { class: 'wr-mbtn', onclick: () => { clear(); playWildEnding({ face: myFace() }).then(hub); } }, 'Watch the ending') : null)
            : h('p', { class: 'wr-over' }, 'Thanks for riding'),
          h('p', { class: 'wr-menu-prize' }, done ? wildBadge(true) : null, done ? 'You reached Haven. The badge is on your profile.' : `Reach Haven for ${fmt(FINISH_COINS)} coins, the Wild Rails badge and the Rail Legend blook.`),
          h('p', { class: 'wr-menu-stats' }, `Best ${((data.best || 0) / 1000).toFixed(1)} km`, h('span', {}, `${fmt(data.kills || 0)} zombies`), h('span', {}, `${fmt(data.wins || 0)} times at Haven`)),
          h('details', { class: 'wr-how' }, h('summary', {}, 'How to play'),
            h('ul', {},
              h('li', {}, 'You see through your own eyes. Click the game to take the mouse, then move it to look. W A S D to walk, Shift to run, Space to jump. P switches to a view from behind. Esc frees the mouse.'),
              h('li', {}, 'On the train: Z and X (or the lever) set the speed. It stops by itself at each base.'),
              h('li', {}, 'Left click shoots where you look; hold the right button to aim down the sights. Headshots do double damage. R reloads. 1 to 9 pick from your hotbar.'),
              h('li', {}, 'Walk into houses, churches, saloons and banks and press E at the cupboard, altar or safe. Pick up coal, wood, chairs and even the bodies of the dead with E.'),
              h('li', {}, 'Carry fuel to the furnace in the cab at the front of the train and press E to throw it in. Night comes every 12 minutes; the clock at the top warns you.'),
              h('li', {}, 'At each base, sell your loot and zombie bounties, then buy guns, ammo, coal and train upgrades. T shows the train camera.'),
              isAdmin() ? h('li', {}, 'Owner only: press O (or the Owner button) to jump to any base, win straight away or take the best guns. V flies: Space rises, Q sinks, V again lands.') : null)),
          h('a', { class: 'wr-menu-pack', href: '/blooks' }, 'Wild Rails Pack: open it in Blooks'))));
  }

  function watch(then = hub) {
    clear();
    playWildIntro({ face: myFace() }).then(() => { if (alive) then(); });
  }

  // every new run starts with the Baron's story (Skip is always there)
  function start() {
    const data = load();
    data.runs = (data.runs || 0) + 1;
    data.run = newRun();
    save(data);
    watch(() => play(data.run));
  }

  /* ----------------------------------------------------------- riding together */
  async function hostRide(msg) {
    msg.textContent = 'Opening a room…';
    try { room = await import('../game/wildrails/coop.js').then((c) => c.hostRoom()); lobby(); } catch (e) { msg.textContent = e.message || 'Could not open a room. Try again.'; }
  }
  async function joinRide(code, msg) {
    msg.textContent = 'Joining…';
    try { room = await import('../game/wildrails/coop.js').then((c) => c.joinRoom(code)); lobby(); } catch (e) { msg.textContent = e.message || 'Could not join. Check the code.'; }
  }
  function lobby() {
    clear();
    const list = h('div', { class: 'wr-lobby-list' });
    const note = h('p', { class: 'wr-lobby-note' });
    const go = room.role === 'host' ? h('button', { class: 'btn btn-main btn-lg', onclick: () => room.start() }, icon('play', { size: 18 }), 'Start the ride') : null;
    let started = false;
    fill(root, h('div', { class: 'wr-hub' },
      h('div', { class: 'wr-sky' }, h('div', { class: 'wr-moon' }), h('div', { class: 'wr-hills' })),
      h('div', { class: 'wr-hero wr-lobby' },
        h('span', { class: 'wr-event' }, room.role === 'host' ? 'You are hosting' : 'Waiting for the host'),
        h('h1', { class: 'wr-title is-small' }, 'RIDE TOGETHER'),
        h('div', { class: 'wr-lobby-code' }, h('small', {}, 'Room code'), h('b', {}, room.code),
          h('button', { class: 'btn btn-sm wr-ghost', onclick: (e) => { navigator.clipboard?.writeText(room.code); e.target.textContent = 'Copied'; } }, 'Copy')),
        list, note,
        h('div', { class: 'wr-go' }, go, h('button', { class: 'btn btn-lg wr-ghost', onclick: () => hub() }, 'Leave')))));
    offs.push(room.watch(({ meta, members }) => {
      fill(list, ...[...members].map(([uid, p]) => h('div', { class: 'wr-rider' }, blook(p.f || 'cowboy', 40), h('b', {}, p.n || 'Rider'), meta && meta.host === uid ? h('small', {}, 'Host, drives the train') : null)));
      note.textContent = room.role === 'host' ? `Share the code. ${members.size} of 6 riders. Start when everyone is in.` : `${members.size} riders here. The host starts the ride.`;
      if (meta && meta.status === 'over' && !started) { alert('The host closed the room.'); hub(); return; }
      if (meta && meta.status === 'go' && !started) {
        started = true;
        const r = room;
        clear();
        room = r;
        playWildIntro({ face: myFace() }).then(() => { if (alive && room) play(newRun(), room); });
      }
    }));
  }

  /* ----------------------------------------------------------- the game */
  function play(run, withRoom = null) {
    clear();
    room = withRoom;
    const coop = Boolean(room);
    run = JSON.parse(JSON.stringify(run));
    run.hp = Math.max(run.hp, 100);
    const canvas = h('canvas', { class: 'wr-canvas' });
    const hudTop = h('div', { class: 'wr-top' });
    const hudLeft = h('div', { class: 'wr-left' });
    const hudRight = h('div', { class: 'wr-right' });
    const toasts = h('div', { class: 'wr-toasts' });
    const promptEl = h('button', { class: 'wr-prompt', hidden: true, onclick: () => game && game.use() });
    const drive = h('div', { class: 'wr-drive' });
    const hudBottom = h('div', { class: 'wr-bottom' });
    const pad = h('div', { class: 'wr-pad' });
    const layer = h('div', { class: 'wr-layer' });
    const bossFill = h('i');
    const bossBar = h('div', { class: 'wr-boss', hidden: true }, h('b', {}, 'The Werewolf Baron'), h('div', {}, bossFill));
    const cross = h('div', { class: 'wr-cross', hidden: true });
    const searchEl = h('div', { class: 'wr-search', hidden: true }, h('i'));
    const downEl = h('div', { class: 'wr-down', hidden: true });
    const hurtEl = h('div', { class: 'wr-hurt' });
    const grade = h('div', { class: 'wr-grade' });
    const carryEl = h('div', { class: 'wr-carry', hidden: true });
    const loading = h('div', { class: 'wr-loading' }, h('div', { class: 'wr-loading-train' }, icon('train', { size: 54 })), h('b', {}, 'Building the line…'));
    const stage = h('div', { class: 'wr-stage' }, canvas, grade, hurtEl, cross, carryEl, hudTop, bossBar, hudLeft, hudRight, toasts, searchEl, downEl, promptEl, hudBottom, drive, pad, layer, loading);
    fill(root, stage);

    const hold = (label, key, cls = '') => {
      const b = h('button', { class: `wr-key ${cls}`, 'aria-label': key }, label);
      const on = (e) => { e.preventDefault(); if (game) game.held[key] = true; b.classList.add('is-on'); };
      const off = () => { if (game) game.held[key] = false; b.classList.remove('is-on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
      return b;
    };
    const tap = (label, fn, cls = '', title = '') => h('button', { class: `wr-key ${cls}`, title, onpointerdown: (e) => { e.preventDefault(); if (game) fn(e); } }, label);

    function toast(text, tone = '') {
      const t = h('div', { class: `wr-toast ${tone ? `is-${tone}` : ''}` }, text);
      toasts.append(t);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      setTimeout(() => t.remove(), 3200);
    }

    // a thumb stick for phones (the 3D world): walk where you push
    function stick() {
      const knob = h('i');
      const base = h('div', { class: 'wr-stick', 'aria-label': 'Move' }, knob);
      let id = null; let cx = 0; let cy = 0;
      const move = (e) => {
        if (e.pointerId !== id || !game) return;
        const dx = clamp((e.clientX - cx) / 46, -1, 1); const dy = clamp((e.clientY - cy) / 46, -1, 1);
        knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
        game.held.mx = dx; game.held.mz = -dy;
      };
      const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; if (game) { game.held.mx = 0; game.held.mz = 0; } };
      base.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; const r = base.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; base.setPointerCapture(id); move(e); });
      base.addEventListener('pointermove', move);
      base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
      return base;
    }

    const face = blookImage(myFace());
    const name = (session.myProfile() || {}).displayName || 'You';
    let link = {};
    const opts = {
      run, admin: isAdmin, face, name, role: room ? room.role : 'solo',
      onToast: toast,
      onHud: render,
      onBase: (i, fromButton) => arrive(i, fromButton),
      onDeath: (r) => died(r),
      onBossDown: () => { if (!game) return; game.pause(true); playWildEnding({ face: myFace() }).then(() => finish()); },
      onHit: (...a) => link.onHit?.(...a),
      onFeed: (...a) => link.onFeed?.(...a),
      onLooted: (...a) => link.onLooted?.(...a),
      onDamage: (...a) => link.onDamage?.(...a),
    };
    let aiming = false;
    makeEngine(canvas, opts).then((g) => {
      if (!alive || !stage.isConnected) { g.stop(); return; }
      game = g;
      window.__quickzyWild = game;
      if (room) {
        link = room.attach(game);
        offs.push(room.watch(({ meta }) => { if (meta && meta.status === 'over' && room && room.role !== 'host') { toast('The host ended the ride', 'bad'); setTimeout(() => hub(), 1800); } }));
      }
      stage.classList.toggle('is-3d', Boolean(game.three));
      cross.hidden = !game.three;
      cross.classList.toggle('is-fp', !!game.firstPerson);
      fill(pad, game.three
        ? h('div', { class: 'wr-pad-move' }, stick())
        : h('div', { class: 'wr-pad-move' }, hold('◀', 'left'), hold('▶', 'right')),
      h('div', { class: 'wr-pad-act' },
        tap('Jump', () => game.jump(), '', 'Jump (Space)'),
        tap('Fire', () => game.attack(), 'is-fire', 'Attack (click or J)'),
        game.three ? tap('Aim', (e) => { aiming = !aiming; game.aim(aiming); (e && e.currentTarget || {}).classList?.toggle('is-on', aiming); }, 'is-aim', 'Aim down the sights (hold right click)') : null,
        game.three ? tap('View', () => { game.view(!game.firstPerson); cross.classList.toggle('is-fp', !!game.firstPerson); }, '', 'First or third person (P)') : null,
        tap('E', () => game.use(), '', 'Use (E)'),
        tap('Fly', () => game.toggleFly(), 'is-fly wr-owner', 'Owner fly (V)'),
        hold('▲', 'up', 'is-fly wr-owner'),
        hold('▼', 'down', 'is-fly wr-owner')));
      const showOwner = () => pad.querySelectorAll('.wr-owner').forEach((el) => { el.hidden = !isAdmin(); });
      showOwner();
      offs.push(session.onSession(showOwner));
      loading.classList.add('is-out');
      setTimeout(() => loading.remove(), 500);
      game.start();
      toast(room ? `Riding together: room ${room.code}. ${room.role === 'host' ? 'You drive.' : 'The host drives.'}` : run.base ? `Leaving ${BASES[run.base].name}. Next stop ${BASES[run.base + 1].name}!` : 'Press Full to get moving. Loot houses for coal on the way!', 'good');
      if (game.three) setTimeout(() => toast('Click the game to take the mouse and look round. Left click shoots, hold right click to aim. P changes the view.'), 2600);
    });

    // A plain game HUD, the Roblox way: distance and the clock at the top,
    // money bottom left, health over a numbered hotbar at the bottom, and the
    // train's controls in the corner while you are in the cab.
    const fuelOf = (b) => (b.coal || 0) + (b.wood || 0) + (b.chair || 0) + (b.scrap || 0) + (b.oil || 0);
    let slots = [];
    const digit = (e) => {
      if (!game || e.repeat || (e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) return;
      const n = Number(e.key);
      if (e.key.length === 1 && n >= 1 && n <= slots.length) slots[n - 1].act();
    };
    window.addEventListener('keydown', digit);
    const ownerKey = (e) => { if (game && !e.repeat && (e.key === 'o' || e.key === 'O') && isAdmin() && game.ownerKit && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) ownerMenu(); };
    window.addEventListener('keydown', ownerKey);
    offs.push(() => window.removeEventListener('keydown', ownerKey));

    // The owner's menu: travel to any base, win the final fight, every gun and a full kit
    function ownerMenu() {
      if (!game || !isAdmin() || layer.firstChild) return;
      if (document.pointerLockElement) document.exitPointerLock();
      game.pause(true);
      const close = () => { fill(layer); game.pause(false); };
      const host = !room || room.role === 'host';
      const go = (i) => { close(); if (game.ownerGo(i)) toast(`Travelling to ${BASES[i].name}`, 'good'); };
      fill(layer, h('div', { class: 'wr-modal', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
        h('div', { class: 'wr-shop wr-owner-menu' },
          h('div', { class: 'wr-shop-head' }, h('div', {}, h('small', {}, 'Owner only'), h('h2', {}, 'Owner tools'))),
          h('h3', { class: 'wr-buy-head' }, 'Go to a base'),
          host
            ? h('div', { class: 'wr-owner-bases' }, ...BASES.slice(1).map((b, k) => h('button', { class: 'btn', onclick: () => go(k + 1) }, h('b', {}, b.name), h('small', {}, `${b.km} km`))))
            : h('p', { class: 'wr-shop-note' }, 'Only the host can move the train.'),
          h('h3', { class: 'wr-buy-head' }, 'Kit'),
          h('div', { class: 'wr-owner-bases' },
            h('button', { class: 'btn', onclick: () => { game.ownerKit(); close(); toast('Every gun, 999 bullets, full kit and every upgrade', 'good'); } }, h('b', {}, 'Best guns and full kit'), h('small', {}, 'Rifle, shotgun, axe, 999 bullets, upgrades')),
            h('button', { class: 'btn', onclick: () => { close(); game.toggleFly(); } }, h('b', {}, 'Fly'), h('small', {}, 'V, Space up, Q down'))),
          h('div', { class: 'wr-shop-foot' },
            h('button', { class: 'btn', onclick: close }, 'Close'),
            host ? h('button', { class: 'btn btn-main', onclick: () => { close(); game.ownerWin(); toast('Straight to the end', 'good'); } }, 'Win now') : null))));
    }
    offs.push(() => window.removeEventListener('keydown', digit));
    function hotbar(s) {
      const list = [];
      for (const id of WEAPON_ORDER) {
        if (!s.weapons.includes(id)) continue;
        const gun = WEAPONS[id].kind === 'gun';
        list.push({ name: WEAPONS[id].name, on: s.weapon === id, count: gun && s.weapon === id && s.mag !== null ? `${s.mag}/${s.ammo}` : '', act: () => game.pickWeapon(id) });
      }
      list.push({ name: 'Fuel', count: fuelOf(s.bag), dim: !fuelOf(s.bag), act: () => game.feed() });
      list.push({ name: 'Bandage', count: s.bag.bandage || 0, dim: !s.bag.bandage, act: () => game.heal() });
      list.push({ name: 'Dynamite', count: s.bag.dynamite || 0, dim: !s.bag.dynamite, act: () => game.dynamite() });
      return list;
    }
    let lastTop = ''; let lastPrompt = '';
    function render(s) {
      const left = s.next ? s.next.left : 0;
      const late = !s.night && s.dusk > 0 && s.dusk <= 60;
      const clock = s.night || !s.dusk ? 'Night' : `${Math.floor(s.dusk / 60)}:${String(s.dusk % 60).padStart(2, '0')} till dark`;
      const topKey = [Math.floor(s.m / 10), s.next?.name, Math.round(left / 100), clock, room ? room.members.size : 0, s.trainCam, isAdmin()].join('|');
      if (topKey !== lastTop) {
        lastTop = topKey;
        fill(hudTop,
          h('div', { class: 'wr-dist' }, `${fmt(Math.floor(s.m))} m`),
          h('div', { class: 'wr-sub' }, h('span', {}, s.next ? `${s.next.name} in ${(left / 1000).toFixed(1)} km` : 'Haven'), h('span', { class: `wr-clock${late ? ' is-late' : ''}${s.night ? ' is-night' : ''}` }, clock)),
          room ? h('div', { class: 'wr-sub' }, `Room ${room.code}: ${room.members.size} riders`) : null);
        fill(hudRight, game.trainCam ? h('button', { class: `wr-mini${s.trainCam ? ' is-on' : ''}`, onpointerdown: (e) => { e.preventDefault(); game.trainCam(); } }, s.trainCam ? 'Back to rider (T)' : 'Train camera (T)') : null,
          isAdmin() && game.ownerKit ? h('button', { class: 'wr-mini is-owner', onpointerdown: (e) => { e.preventDefault(); ownerMenu(); } }, 'Owner (O)') : null);
      }
      fill(hudLeft,
        h('div', { class: 'wr-cash' }, `$${fmt(s.cash)}`),
        s.loot ? h('div', { class: 'wr-haul' }, `Haul: $${fmt(s.loot)}`) : null,
        h('div', { class: `wr-boiler${s.fuel < 20 ? ' is-low' : ''}` }, h('small', {}, 'Boiler'), h('div', {}, h('i', { style: { width: `${Math.max(0, Math.min(100, s.fuel))}%` } }))));
      slots = hotbar(s);
      fill(hudBottom,
        s.reloading ? h('div', { class: 'wr-reload' }, 'Reloading') : null,
        h('div', { class: 'wr-hp' }, h('i', { class: s.hp < 30 ? 'is-low' : '', style: { width: `${Math.max(0, Math.min(100, s.hp))}%` } })),
        h('div', { class: 'wr-hotbar' }, ...slots.map((sl, i) => h('button', { class: `wr-slot${sl.on ? ' is-on' : ''}${sl.dim ? ' is-dim' : ''}`, onpointerdown: (e) => { e.preventDefault(); sl.act(); } },
          h('small', {}, String(i + 1)), h('span', {}, sl.name), sl.count !== '' ? h('b', {}, String(sl.count)) : null))));
      const driver = s.driver !== false;
      fill(drive, s.onTrain
        ? h('div', { class: 'wr-cab' },
          h('div', { class: 'wr-cab-speed' }, h('b', {}, Math.round(s.speed * 3.6)), h('small', {}, 'km/h')),
          driver
            ? h('div', { class: 'wr-cab-lever' }, ...[[1, 'Full'], [0.67, 'Half'], [0.34, 'Slow'], [0, 'Stop']].map(([v, label]) =>
              h('button', { class: `wr-gear${Math.abs(s.throttle - v) < 0.05 ? ' is-on' : ''}`, onpointerdown: (e) => { e.preventDefault(); game.setThrottle(v); } }, label)))
            : h('small', { class: 'wr-cab-note' }, 'The host drives'))
        : null);
      bossBar.hidden = !s.boss;
      if (s.boss) bossFill.style.width = `${(s.boss.hp / s.boss.max) * 100}%`;
      promptEl.hidden = !s.prompt;
      const pt = s.prompt ? s.prompt.text : '';
      if (pt !== lastPrompt) { lastPrompt = pt; if (pt) fill(promptEl, h('b', {}, 'E'), h('span', {}, pt)); }
      searchEl.hidden = s.search == null;
      if (s.search != null) searchEl.firstChild.style.width = `${Math.min(100, s.search * 100)}%`;
      downEl.hidden = !s.down;
      if (s.down) downEl.textContent = `You are down! Back up in ${s.down}…`;
      carryEl.hidden = !s.carry;
      if (s.carry) carryEl.textContent = s.carry === 'gold bar' ? 'Carrying a gold bar. Stow it on the train (E)' : s.furnace ? `Throw the ${s.carry} into the furnace (E)` : `Carrying a ${s.carry}. Take it to the furnace in the cab`;
      cross.classList.toggle('is-fp', !!s.fp); cross.classList.toggle('is-ads', !!s.ads);
      hurtEl.style.opacity = String(Math.min(1, (s.hurt || 0) * 2.2) + (s.hp < 30 ? 0.35 : 0));
    }

    /* --------------------------------------------------------- bases */
    function arrive(i, fromButton) {
      const data = load();
      if (!fromButton) {
        // heal and save the run here; selling happens at the counter
        game.healFull();
        if (!coop) data.run = JSON.parse(JSON.stringify(run));
        data.best = Math.max(data.best || 0, run.m);
        data.kills = Math.max(data.kills || 0, run.kills);
        save(data);
        if (i === 6) { bossFight(); return; }
        toast(`Welcome to ${BASES[i].name}! ${haulRows(run, i).length ? 'Sell your haul at the counter.' : ''}${coop ? '' : ' Run saved.'}`, 'good');
      }
      shop(i);
    }

    function shop(i) {
      // with friends the world keeps going while you shop (the base keeps the dead away)
      if (!coop) game.pause(true);
      const b = BASES[i];
      const money = h('b', {}, `$${fmt(run.cash)}`);
      const list = h('div', { class: 'wr-shop-list' });
      const sell = h('div', { class: 'wr-sell' });
      const draw = () => {
        money.textContent = `$${fmt(run.cash)}`;
        const rows = haulRows(run, i);
        const total = rows.reduce((t, r) => t + r.n * r.each, 0);
        fill(sell,
          h('div', { class: 'wr-sell-head' }, h('h3', {}, 'Sell your haul'), rows.length ? h('button', { class: 'btn btn-main', onclick: () => { let got = 0; for (const r of rows) got += sellRow(run, r); sold(got); } }, `Sell everything for $${fmt(total)}`) : null),
          rows.length
            ? h('div', { class: 'wr-sell-list' }, ...rows.map((r) => h('div', { class: `wr-sell-row${r.wanted ? ' is-wanted' : ''}` },
              h('b', {}, r.name), h('span', { class: 'wr-sell-n' }, `×${r.n}`),
              h('small', {}, r.wanted ? `$${r.each} each. Wanted here: pays 50% more` : `$${r.each} each`),
              h('button', { class: 'btn', onclick: () => sold(sellRow(run, r)) }, `Sell $${fmt(r.n * r.each)}`))))
            : h('p', { class: 'wr-sell-empty' }, 'Nothing to sell. Search houses for valuables and stop zombies for bounties.'));
        fill(list, ...SHOP.map((it) => {
          const owned = it.weapon && run.weapons.includes(it.id);
          const maxed = it.upgrade && (run.up[it.id] || 0) >= it.max;
          const hostOnly = coop && it.upgrade && room.role !== 'host';
          const can = run.cash >= it.price && !owned && !maxed && !hostOnly;
          return h('button', { class: 'wr-shop-item', disabled: !can, onclick: () => buy(it) },
            h('b', {}, it.name), h('small', {}, hostOnly ? 'The host upgrades the train' : it.note),
            h('span', { class: 'wr-price' }, owned ? 'Owned' : maxed ? 'Maxed' : `$${it.price}`),
            it.upgrade ? h('em', {}, `${run.up[it.id] || 0} / ${it.max}`) : null);
        }));
      };
      function sold(got) {
        if (!got) return;
        wildSfx('cash');
        toast(`Sold for $${fmt(got)}`, 'good');
        if (!coop) { const data = load(); data.run = JSON.parse(JSON.stringify(run)); save(data); }
        draw();
      }
      function buy(it) {
        if (run.cash < it.price) return;
        run.cash -= it.price;
        if (it.id === 'coal') run.bag.coal = (run.bag.coal || 0) + 3;
        else if (it.id === 'ammo') run.ammo += 24;
        else if (it.id === 'bandage') run.bag.bandage = (run.bag.bandage || 0) + 2;
        else if (it.id === 'dynamite') run.bag.dynamite = (run.bag.dynamite || 0) + 2;
        else if (it.weapon) { run.weapons.push(it.id); run.mag[it.id] = WEAPONS[it.id].mag || 0; run.weapon = it.id; }
        else if (it.upgrade) run.up[it.id] = (run.up[it.id] || 0) + 1;
        wildSfx('cash');
        if (!coop) { const data = load(); data.run = JSON.parse(JSON.stringify(run)); save(data); }
        draw();
      }
      draw();
      const close = () => { fill(layer); game.pause(false); };
      fill(layer, h('div', { class: 'wr-modal' },
        h('div', { class: 'wr-shop' },
          h('div', { class: 'wr-shop-head' }, h('div', {}, h('small', {}, `Base ${i} of 6, ${b.km} km`), h('h2', {}, b.name)), h('div', { class: 'wr-shop-cash' }, money)),
          h('p', { class: 'wr-shop-note' }, coop ? 'You are healed and safe here. Next stop: ' : 'Your run is saved here and you are healed. Next stop: ', h('b', {}, BASES[i + 1].name), ` (${BASES[i + 1].km} km).`),
          sell,
          h('h3', { class: 'wr-buy-head' }, 'Buy'),
          list,
          h('div', { class: 'wr-shop-foot' },
            h('button', { class: 'btn', onclick: () => { close(); exit(); } }, coop ? 'Leave the ride' : 'Save and leave'),
            !coop || room.role === 'host' ? h('button', { class: 'btn', onclick: () => { game.restUntilMorning(); wildSfx('bell'); toast('You rested until morning. The base kept the dead away.', 'good'); } }, 'Rest until morning') : null,
            h('button', { class: 'btn btn-main', onclick: () => { close(); wildSfx('whistle'); } }, 'All aboard')))));
    }

    // Haven: the Werewolf Baron waits on the platform
    function bossFight() {
      game.pause(true);
      playBossIntro({ face: myFace(), name }).then(() => {
        if (!game) return;
        game.startBoss();
        game.pause(false);
        toast('Defeat the Werewolf Baron! Watch out for his leap.', 'bad');
      });
    }

    function died(r) {
      const data = load();
      data.best = Math.max(data.best || 0, r.m);
      data.kills = (data.kills || 0) + r.kills;
      save(data);
      const savedRun = data.run;
      fill(layer, h('div', { class: 'wr-modal' }, h('div', { class: 'wr-end is-dead' },
        h('h2', {}, 'The dead got you'),
        h('p', {}, `You made it ${(r.m / 1000).toFixed(1)} km and stopped ${fmt(r.kills)} zombies. Valuables you hadn't sold are lost.`),
        h('div', { class: 'row', style: { justifyContent: 'center', gap: '10px', flexWrap: 'wrap' } },
          savedRun && savedRun.base > 0 ? h('button', { class: 'btn btn-main', onclick: () => play(savedRun) }, `Try again from ${BASES[savedRun.base].name}`) : h('button', { class: 'btn btn-main', onclick: () => start() }, 'Try again'),
          h('button', { class: 'btn', onclick: () => hub() }, 'Back to Wild Rails')))));
    }

    async function finish() {
      if (!game) return;
      game.pause(true);
      wildSfx('win');
      celebrate(['#ffcd1f', '#e2384d', '#ffffff', '#a8703c']);
      const data = load();
      const first = !hasBadge();
      data.wins = (data.wins || 0) + 1;
      data.badge = true;
      if (!coop) data.run = null;
      data.kills = Math.max(data.kills || 0, run.kills);
      save(data);
      const note = h('p', { class: 'wr-end-note' });
      fill(layer, h('div', { class: 'wr-modal' }, h('div', { class: 'wr-end is-win' },
        h('div', { class: 'wr-end-sun' }),
        h('small', {}, coop ? `60 km. All 6 bases. ${room ? room.members.size : 1} riders.` : '60 km. All 6 bases.'),
        h('h2', {}, 'You made it to Haven'),
        wildBadge(),
        h('div', { class: 'wr-end-prizes' }, blook('railking', 84), h('div', {}, h('b', {}, first ? `+${fmt(FINISH_COINS)} coins` : 'Haven again'), h('span', {}, first ? 'and the Rail Legend blook' : 'The badge is already yours.'))),
        note,
        h('div', { class: 'row', style: { justifyContent: 'center', gap: '10px' } },
          h('button', { class: 'btn btn-main', onclick: () => hub() }, 'Back to Wild Rails')))));
      if (!first) return;
      if (!session.signedIn() || session.me()?.isAnonymous) { note.textContent = 'Sign in before your next ride to keep the coins and the badge on your account.'; return; }
      note.textContent = 'Adding your coins and badge…';
      try {
        await session.reloadProfile?.();
        const m = progressMe();
        await session.patchProfile({ coins: m.coins + FINISH_COINS, wildRails: true, owned: { ...m.owned, railking: 1 } });
        note.textContent = 'Your coins, badge and blook are on your account.';
      } catch (e) {
        note.textContent = 'Could not add the coins right now. Reach Haven again later to try once more.';
        data.badge = false; save(data);
      }
    }

    function exit() { if (!coop) { const d = load(); d.run = JSON.parse(JSON.stringify(run)); save(d); } hub(); }

    const quit = h('button', { class: 'wr-quit', title: 'Leave', onclick: () => { if (confirm(coop ? 'Leave the ride?' : 'Leave? Your run carries on from the last base you reached.')) hub(); } }, icon('close', { size: 18 }));
    stage.append(quit);
  }

  hub();
  return { el: root, destroy() { alive = false; clear(); leaveRoom(); delete window.__quickzyWild; } };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
