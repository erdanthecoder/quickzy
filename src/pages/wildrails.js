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
import { BASES, GOAL, WEAPONS, WEAPON_ORDER, SHOP, FINISH_COINS, newRun, wildOpen, wildDaysLeft, haulRows, sellRow } from '../game/wildrails/data.js';
import { createWildRails } from '../game/wildrails/engine.js';
import * as films2D from '../game/wildrails/cutscene.js';
import { loadThree, want3D } from '../game/arcade/three.js';

const KEY = 'quickzy.wildrails';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const home = () => (location.pathname.startsWith('/app') ? '/app' : '/');
const fmt = (n) => Math.round(n || 0).toLocaleString();
const isAdmin = () => session.me()?.uid === OWNER_UID;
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
    fill(root,
      h('div', { class: 'wr-hub' },
        h('div', { class: 'wr-sky' }, h('div', { class: 'wr-moon' }), h('div', { class: 'wr-hills' }), h('div', { class: 'wr-hub-train' }, h('i'), h('i'), h('i'))),
        h('a', { class: 'wr-back', href: home(), onclick: (e) => { e.preventDefault(); navigate(home()); } }, icon('arrowLeft', { size: 18 }), 'Back'),
        h('div', { class: 'wr-hero' },
          h('span', { class: 'wr-event' }, open && wildOpen() ? `Limited event, ${wildDaysLeft()} days left` : open ? 'Event preview (owner)' : 'Event over'),
          h('h1', { class: 'wr-title' }, 'WILD RAILS'),
          h('p', { class: 'wr-tag' }, '60 km of zombie country in 3D. 6 bases. One old steam train. Ride alone or with friends.'),
          open ? h('div', { class: 'wr-go' },
            saved ? h('button', { class: 'btn btn-main btn-lg', onclick: () => play(saved) }, icon('play', { size: 18 }), `Carry on from ${BASES[saved.base].name}`) : null,
            h('button', { class: `btn ${saved ? '' : 'btn-main '}btn-lg`, onclick: () => { if (!saved || confirm('Start again from the first base? Your saved run is lost.')) start(); } }, icon('play', { size: 18 }), saved ? 'New solo run' : 'Ride solo'),
            h('button', { class: 'btn btn-lg wr-ghost', onclick: () => watch() }, '🎬 Watch the opening'),
            done ? h('button', { class: 'btn btn-lg wr-ghost', onclick: () => { clear(); playWildEnding({ face: myFace() }).then(hub); } }, '🏆 Watch the ending') : null)
            : h('p', { class: 'wr-over' }, 'The Wild Rails event has ended. Thanks for riding!'),
          open ? h('div', { class: `wr-coop${online ? '' : ' is-off'}` },
            h('div', { class: 'wr-coop-head' }, h('b', {}, '👥 Ride together'), h('small', {}, online ? `Up to 6 riders on one train. Needs the internet.` : 'You are offline. Solo rides still work.')),
            h('div', { class: 'wr-coop-row' },
              h('button', { class: 'btn btn-main', disabled: !online, onclick: () => hostRide(coopMsg) }, 'Host a ride'),
              h('span', { class: 'wr-coop-or' }, 'or'),
              codeIn,
              h('button', { class: 'btn', disabled: !online, onclick: () => joinRide(codeIn.value, coopMsg) }, 'Join')),
            coopMsg) : null,
          h('div', { class: 'wr-prizes' },
            prize('🏁', `${fmt(FINISH_COINS)} coins`, 'The first time you reach Haven'),
            prize(done ? wildBadge(true) : '🎖️', 'Wild Rails badge', done ? 'You have it!' : 'Shown on your profile'),
            prize(blook('railking', 44), 'Rail Legend blook', 'Only for finishers'),
            prize(h('span', { class: 'wr-pack' }), 'Wild Rails Pack', h('a', { href: '/blooks' }, 'Open it in Blooks'))),
          h('div', { class: 'wr-stats' },
            stat('Best distance', `${((data.best || 0) / 1000).toFixed(1)} km`),
            stat('Zombies stopped', fmt(data.kills || 0)),
            stat('Runs', fmt(data.runs || 0)),
            stat('Reached Haven', fmt(data.wins || 0))),
          h('details', { class: 'wr-how' }, h('summary', {}, 'How to play'),
            h('ul', {},
              h('li', {}, h('b', {}, 'Move and look: '), 'W A S D to walk, Shift to run, Space to jump. Drag the screen to look round; scroll to zoom. On a phone, use the stick and drag to look.'),
              h('li', {}, h('b', {}, 'Drive: '), 'stand on the train and use the speed buttons (Z and X). It stops by itself at each base. With friends, the host drives.'),
              h('li', {}, h('b', {}, 'Fuel: '), 'the firebox burns coal. Grab the coal piles beside the line, loot coal wagons, barns and mines, and burn scrap wood from zombies. Press Fuel (C).'),
              h('li', {}, h('b', {}, 'Loot: '), 'walk up to a glowing door and press Use (E). Small things go in your pockets. Heavy things (coal, firewood, chairs, oil, gold bars) must be carried to the train one at a time, and you walk slowly while you carry them. Churches and banks hold the best valuables.'),
              h('li', {}, h('b', {}, 'Fight: '), 'click (or J) to shoot or swing where you look. R reloads, H uses a bandage, G throws dynamite, 1 to 5 switch weapons.'),
              h('li', {}, h('b', {}, 'Danger: '), 'zombies climb onto a slow train, so keep moving or fight them off the deck. Dead outlaws shoot from a distance. At night the dead come out of the dark in crowds.'),
              h('li', {}, h('b', {}, 'Bases: '), 'the dead never come near a base. Your valuables are sold there and your solo run is saved. Spend the money on coal, ammo, guns and upgrades, or rest until morning. A full ride takes 30 to 45 minutes.'),
              isAdmin() ? h('li', {}, h('b', {}, 'Owner: '), 'only you can fly. Press V (or the Fly button), Space to rise and Q to sink.') : null)))));
  }
  const prize = (art, name, note) => h('div', { class: 'wr-prize' }, h('div', { class: 'wr-prize-art' }, art), h('b', {}, name), h('small', {}, note));
  const stat = (k, v) => h('div', { class: 'wr-stat' }, h('b', {}, v), h('small', {}, k));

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
          h('button', { class: 'btn btn-sm wr-ghost', onclick: (e) => { navigator.clipboard?.writeText(room.code); e.target.textContent = 'Copied!'; } }, 'Copy')),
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
    const pad = h('div', { class: 'wr-pad' });
    const layer = h('div', { class: 'wr-layer' });
    const bossFill = h('i');
    const bossBar = h('div', { class: 'wr-boss', hidden: true }, h('b', {}, '🐺 The Werewolf Baron'), h('div', {}, bossFill));
    const cross = h('div', { class: 'wr-cross', hidden: true });
    const searchEl = h('div', { class: 'wr-search', hidden: true }, h('i'));
    const downEl = h('div', { class: 'wr-down', hidden: true });
    const hurtEl = h('div', { class: 'wr-hurt' });
    const grade = h('div', { class: 'wr-grade' });
    const carryEl = h('div', { class: 'wr-carry', hidden: true });
    const loading = h('div', { class: 'wr-loading' }, h('div', { class: 'wr-loading-train' }, '🚂'), h('b', {}, 'Building the line…'));
    const stage = h('div', { class: 'wr-stage' }, canvas, grade, hurtEl, cross, carryEl, hudTop, bossBar, hudLeft, hudRight, toasts, searchEl, downEl, promptEl, drive, pad, layer, loading);
    fill(root, stage);

    const hold = (label, key, cls = '') => {
      const b = h('button', { class: `wr-key ${cls}`, 'aria-label': key }, label);
      const on = (e) => { e.preventDefault(); if (game) game.held[key] = true; b.classList.add('is-on'); };
      const off = () => { if (game) game.held[key] = false; b.classList.remove('is-on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
      return b;
    };
    const tap = (label, fn, cls = '', title = '') => h('button', { class: `wr-key ${cls}`, title, onpointerdown: (e) => { e.preventDefault(); if (game) fn(); } }, label);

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
      run, admin: isAdmin(), face, name, role: room ? room.role : 'solo',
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
      fill(pad, game.three
        ? h('div', { class: 'wr-pad-move' }, stick())
        : h('div', { class: 'wr-pad-move' }, hold('◀', 'left'), hold('▶', 'right')),
      h('div', { class: 'wr-pad-act' },
        tap('⤒', () => game.jump(), '', 'Jump (Space)'),
        tap('✊', () => game.attack(), 'is-fire', 'Attack (click or J)'),
        tap('E', () => game.use(), '', 'Use (E)'),
        isAdmin() ? tap('🕊️', () => game.toggleFly(), 'is-fly', 'Owner fly (V)') : null,
        isAdmin() ? hold('▲', 'up', 'is-fly') : null,
        isAdmin() ? hold('▼', 'down', 'is-fly') : null));
      loading.classList.add('is-out');
      setTimeout(() => loading.remove(), 500);
      game.start();
      toast(room ? `Riding together: room ${room.code}. ${room.role === 'host' ? 'You drive!' : 'The host drives.'}` : run.base ? `Leaving ${BASES[run.base].name}. Next stop ${BASES[run.base + 1].name}!` : 'Press Full to get moving. Loot houses for coal on the way!', 'good');
      if (game.three) setTimeout(() => toast('Drag to look round. Click to shoot where you look.'), 2600);
    });

    let lastKey = '';
    function render(s) {
      const pct = (s.m / GOAL) * 100;
      const key = [Math.round(pct * 4), s.next?.name, Math.round((s.next?.left || 0) / 50), s.night, s.dusk].join('|');
      if (key !== lastKey) {
        lastKey = key;
        fill(hudTop,
          h('div', { class: 'wr-route' },
            h('div', { class: 'wr-route-bar' }, h('i', { style: { width: `${pct}%` } }),
              ...BASES.map((b, i) => h('span', { class: `wr-route-base${s.m >= b.km * 1000 ? ' is-done' : ''}`, style: { left: `${(b.km / 60) * 100}%` }, title: b.name }, i === 6 ? '🏁' : String(i))),
              h('em', { class: 'wr-route-train', style: { left: `${pct}%` } }, '🚂'))),
          h('div', { class: 'wr-next' }, h('span', { class: `wr-clock${!s.night && s.dusk > 0 && s.dusk <= 60 ? ' is-late' : ''}` }, s.night || !s.dusk ? '🌙 Night' : `☀️ ${Math.floor(s.dusk / 60)}:${String(s.dusk % 60).padStart(2, '0')} till dark`), s.next ? h('span', {}, `${s.next.name} in `, h('b', {}, `${(s.next.left / 1000).toFixed(1)} km`)) : 'Haven!', room ? h('span', { class: 'wr-room' }, `👥 ${room.members.size} riders, room ${room.code}`) : null));
      }
      fill(hudLeft,
        bar('❤️', s.hp, 100, s.hp < 30 ? 'is-low' : 'is-hp'),
        bar('🔥', s.fuel, 100, s.fuel < 20 ? 'is-low' : 'is-fuel'),
        h('div', { class: 'wr-money' }, h('span', {}, '$', h('b', {}, fmt(s.cash))), s.loot ? h('span', { class: 'wr-loot', title: 'Your haul: loot and bounties to sell at a base' }, '💰 ', fmt(s.loot)) : null),
        h('div', { class: 'wr-bag' }, chip('🪨', s.bag.coal || 0, 'Coal'), chip('🪵', (s.bag.wood || 0) + (s.bag.chair || 0) + (s.bag.scrap || 0), 'Wood and scrap'), chip('🛢️', s.bag.oil || 0, 'Lamp oil'), chip('🩹', s.bag.bandage || 0, 'Bandages'), chip('🧨', s.bag.dynamite || 0, 'Dynamite')));
      fill(hudRight,
        h('div', { class: 'wr-weapons' }, ...WEAPON_ORDER.map((id, i) => s.weapons.includes(id)
          ? h('button', { class: `wr-weapon${s.weapon === id ? ' is-on' : ''}`, onpointerdown: (e) => { e.preventDefault(); game.pickWeapon(id); } }, h('small', {}, String(i + 1)), WEAPONS[id].name) : null)),
        h('div', { class: 'wr-ammo' }, s.mag === null ? 'Close range' : s.reloading ? 'Reloading…' : h('span', {}, h('b', {}, `${s.mag}`), ` / ${s.magMax}  `, h('small', {}, `(${s.ammo} spare)`))),
        h('div', { class: 'wr-tools' },
          tap('🔥 Fuel', () => game.feed(), '', 'C'), tap('🩹 Heal', () => game.heal(), '', 'H'),
          tap('🧨 Throw', () => game.dynamite(), '', 'G'), tap('↻ Reload', () => game.reload(), '', 'R'),
          game.trainCam ? tap(s.trainCam ? '🎥 Back' : '🎥 Train cam', () => game.trainCam(), s.trainCam ? 'is-on' : '', 'T') : null),
        h('div', { class: 'wr-kills' }, `🧟 ${fmt(s.kills)} stopped`));
      const driver = s.driver !== false;
      fill(drive, s.onTrain && driver
        ? h('div', { class: 'wr-throttle' }, h('span', { class: 'wr-speed' }, h('b', {}, Math.round(s.speed * 3.6)), ' km/h'),
          ...[[0, 'Stop'], [0.34, 'Slow'], [0.67, 'Half'], [1, 'Full']].map(([v, label]) =>
            h('button', { class: `wr-gear${Math.abs(s.throttle - v) < 0.05 ? ' is-on' : ''}`, onpointerdown: (e) => { e.preventDefault(); game.setThrottle(v); } }, label)))
        : h('div', { class: 'wr-throttle is-off' }, !driver ? h('span', {}, h('b', {}, Math.round(s.speed * 3.6)), ' km/h. The host drives the train') : 'On foot: climb back aboard to drive'));
      bossBar.hidden = !s.boss;
      if (s.boss) bossFill.style.width = `${(s.boss.hp / s.boss.max) * 100}%`;
      promptEl.hidden = !s.prompt;
      if (s.prompt) promptEl.textContent = `E  ${s.prompt.text}`;
      searchEl.hidden = s.search == null;
      if (s.search != null) searchEl.firstChild.style.width = `${Math.min(100, s.search * 100)}%`;
      downEl.hidden = !s.down;
      if (s.down) downEl.textContent = `You are down! Back up in ${s.down}…`;
      carryEl.hidden = !s.carry;
      if (s.carry) carryEl.textContent = `Carrying a ${s.carry}. Take it to the train (E)`;
      hurtEl.style.opacity = String(Math.min(1, (s.hurt || 0) * 2.2) + (s.hp < 30 ? 0.35 : 0));
    }
    const bar = (ic, v, max, cls) => h('div', { class: `wr-bar ${cls}` }, h('span', {}, ic), h('div', {}, h('i', { style: { width: `${Math.max(0, (v / max) * 100)}%` } })), h('b', {}, fmt(v)));
    const chip = (ic, n, title) => h('span', { class: `wr-chip${n ? '' : ' is-zero'}`, title }, ic, h('b', {}, n));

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
              h('small', {}, r.wanted ? `$${r.each} each. Wanted here: half as much again!` : `$${r.each} each`),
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
            !coop || room.role === 'host' ? h('button', { class: 'btn', onclick: () => { game.restUntilMorning(); wildSfx('bell'); toast('You rested until morning. The base kept the dead away.', 'good'); } }, '🌅 Rest until morning') : null,
            h('button', { class: 'btn btn-main', onclick: () => { close(); wildSfx('whistle'); } }, 'All aboard!')))));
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
        h('h2', {}, 'You made it to Haven!'),
        wildBadge(),
        h('div', { class: 'wr-end-prizes' }, blook('railking', 84), h('div', {}, h('b', {}, first ? `+${fmt(FINISH_COINS)} coins` : 'Haven again!'), h('span', {}, first ? 'and the Rail Legend blook' : 'The badge is already yours.'))),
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

    const quit = h('button', { class: 'wr-quit', title: 'Leave', onclick: () => { if (confirm(coop ? 'Leave the ride?' : 'Leave? Your run carries on from the last base you reached.')) hub(); } }, '✕');
    stage.append(quit);
  }

  hub();
  return { el: root, destroy() { alive = false; clear(); leaveRoom(); delete window.__quickzyWild; } };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
