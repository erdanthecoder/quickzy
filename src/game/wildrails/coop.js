// coop.js — riding Wild Rails together (needs the internet).
//
// One player hosts a room and gets a 5-letter code; friends join with it.
// Everything goes through the realtime database under wild/{code}:
//   meta            the host, when it started, and whether the ride is on
//   world           the host's snapshot of the train and the dead (6 a second)
//   players/{uid}   each rider: name, blook and where they are (8 a second)
//   ev/{id}         what guests did that the host must apply (hits, fuel)
//   dmg/{uid}/{id}  damage the host's dead did to a guest
//   loot/{siteId}   places already searched, so nobody searches twice
// Solo Wild Rails needs none of this and plays with no internet.

import { net, connect } from '../../net/index.js';
import { blookImage } from '../../ui/blooks.js';
import * as session from '../../services/session.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_RIDERS = 6;
const path = (code, p = '') => `wild/${code}${p ? `/${p}` : ''}`;
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

async function ready() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Riding together needs the internet. Solo rides work offline.');
  await connect();
  if (!session.me()) await net.auth.anon();
  return session.me().uid;
}
const profile = () => {
  const p = session.myProfile() || {};
  return { n: String(p.displayName || p.name || 'Rider').slice(0, 20), f: String(p.blook || 'cowboy').slice(0, 30) };
};

/** Host a new room. Resolves to a room (see makeRoom). */
export async function hostRoom() {
  const uid = await ready();
  let code = '';
  for (let i = 0; i < 6; i++) {
    code = Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    const taken = await net.live.get(path(code, 'meta')).catch(() => null);
    if (!taken || taken.at < Date.now() - 6 * 3600e3) break;
  }
  await net.live.set(path(code, 'meta'), { host: uid, at: Date.now(), status: 'lobby' });
  return makeRoom(code, uid, 'host');
}

/** Join a friend's room by its code. */
export async function joinRoom(raw) {
  const code = cleanCode(raw);
  if (code.length !== 5) throw new Error('A room code has 5 letters and numbers.');
  const uid = await ready();
  const meta = await net.live.get(path(code, 'meta'));
  if (!meta) throw new Error('No ride with that code. Check it with your friend.');
  if (meta.status === 'over') throw new Error('That ride has finished.');
  const players = (await net.live.get(path(code, 'players')).catch(() => null)) || {};
  if (Object.keys(players).length >= MAX_RIDERS && !players[uid]) throw new Error(`That train is full (${MAX_RIDERS} riders).`);
  return makeRoom(code, uid, meta.host === uid ? 'host' : 'guest');
}

function makeRoom(code, uid, role) {
  const offs = [];
  const me = profile();
  let members = new Map();
  let meta = null;
  const watchers = new Set();
  const tell = () => watchers.forEach((fn) => fn({ meta, members }));

  net.live.set(path(code, `players/${uid}`), { n: me.n, f: me.f, at: Date.now() });
  offs.push(net.live.onDisconnect(path(code, `players/${uid}`), { remove: true }));
  if (role === 'host') offs.push(net.live.onDisconnect(path(code, 'meta/status'), { set: 'over' }));
  offs.push(net.live.on(path(code, 'players'), (v) => {
    members = new Map(Object.entries(v || {}));
    tell();
  }));
  offs.push(net.live.on(path(code, 'meta'), (v) => { meta = v; tell(); }));

  let game = null;
  const timers = [];
  const room = {
    code, uid, role,
    get members() { return members; },
    get meta() { return meta; },
    /** fn({ meta, members }) on every change; returns an off(). */
    watch(fn) { watchers.add(fn); fn({ meta, members }); return () => watchers.delete(fn); },
    start() { if (role === 'host') return net.live.update(path(code, 'meta'), { status: 'go', at: Date.now() }); return null; },
    /** Wire a running engine (engine3d.js) to the room. */
    attach(g) {
      game = g;
      timers.push(setInterval(() => { if (game) net.live.update(path(code, `players/${uid}`), { s: game.selfState(), at: Date.now() }); }, 125));
      if (role === 'host') {
        timers.push(setInterval(() => { if (game) net.live.set(path(code, 'world'), game.snapshot()); }, 160));
        offs.push(net.live.onChild(path(code, 'ev'), (id, ev) => {
          if (ev && game) game.applyEvent(ev);
          net.live.remove(path(code, `ev/${id}`));
        }));
      } else {
        offs.push(net.live.on(path(code, 'world'), (w) => { if (w && game) game.applyWorld(w); }));
      }
      offs.push(net.live.onChild(path(code, `dmg/${uid}`), (id, n) => {
        if (game && role !== 'host') game.hurt(Number(n) || 0);
        net.live.remove(path(code, `dmg/${uid}/${id}`));
      }));
      offs.push(net.live.onChild(path(code, 'loot'), (id) => { if (game) game.markLooted(id); }));
      // the other riders, as the engine wants them
      const faces = new Map();
      const push = () => {
        if (!game) return;
        const out = new Map();
        for (const [id, p] of members) {
          if (id === uid || !p || !p.s) continue;
          if (!faces.has(p.f)) faces.set(p.f, blookImage(p.f || 'cowboy'));
          out.set(id, { ...p.s, name: p.n, faceImg: faces.get(p.f) });
        }
        game.setOthers(out);
      };
      timers.push(setInterval(push, 100));
      return {
        onHit: (zid, dmg) => net.live.push(path(code, 'ev'), { type: 'hit', zid, dmg, by: uid }),
        onFeed: (n) => net.live.push(path(code, 'ev'), { type: 'fuel', n, name: me.n, by: uid }),
        onLooted: (id) => net.live.set(path(code, `loot/${id}`), true),
        onDamage: (who, n) => net.live.push(path(code, `dmg/${who}`), Math.round(n)),
      };
    },
    leave() {
      game = null;
      timers.forEach(clearInterval);
      offs.forEach((f) => { try { f(); } catch { /* gone */ } });
      net.live.remove(path(code, `players/${uid}`));
      if (role === 'host') net.live.update(path(code, 'meta'), { status: 'over' });
    },
  };
  return room;
}
