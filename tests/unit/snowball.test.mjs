import test from 'node:test';
import assert from 'node:assert/strict';

const { createHost, MAX_WALLS, PTS, swingAt, aimOf } = await import('../../src/game/modes/snowball.js');

const setup = () => {
  const players = new Map(); const dirty = new Set();
  const live = { now: () => 0, set: async () => {} };
  const host = createHost({ live, P: (x) => x, players, dirty });
  const add = (uid) => { const p = { uid, name: uid, score: 0, correct: 0, extra: {} }; players.set(uid, p); host.join(p); return p; };
  return { host, add };
};

test('snowball: right answers give snowballs, every 4th in a row a golden one', () => {
  const { host, add } = setup();
  const a = add('a');
  assert.equal(host.grant(a, false), 0);
  for (let i = 0; i < 3; i++) host.grant(a, true);
  assert.equal(a.extra.snow, 9);
  assert.equal(host.grant(a, true), 'gold');
  assert.equal(a.extra.gold, 1);
  host.grant(a, false);
  for (let i = 0; i < 3; i++) host.grant(a, true);
  assert.equal(a.extra.gold, 1, 'a wrong answer resets the run');
});

test('snowball: walls stop snowballs, an open fort gets SPLATTED', () => {
  const { host, add } = setup();
  const a = add('a'); const b = add('b');
  host.act(a, { k: 't', h: 'b' });
  assert.equal(a.score, 0, 'no snowballs, no throw');
  host.grant(b, true);
  host.act(b, { k: 'w' });
  assert.equal(b.extra.walls, 1);
  host.grant(a, true);
  host.act(a, { k: 't', h: 'b' });
  assert.equal(b.extra.walls, 0);
  assert.equal(a.score, PTS.knock);
  host.act(a, { k: 't', h: 'b' });
  assert.equal(a.score, PTS.knock + PTS.splat);
  assert.equal(a.extra.splats, 1);
  host.act(a, { k: 't', h: 'a' });
  assert.equal(a.extra.snow, 1, 'cannot throw at yourself');
});

test('snowball: golden snowballs fly over walls, forts stop at the top', () => {
  const { host, add } = setup();
  const a = add('a'); const b = add('b');
  for (let i = 0; i < 10; i++) host.grant(b, true);
  for (let i = 0; i < 10; i++) host.act(b, { k: 'w' });
  assert.equal(b.extra.walls, MAX_WALLS);
  for (let i = 0; i < 4; i++) host.grant(a, true);
  host.act(a, { k: 'tg', h: 'b' });
  assert.equal(b.extra.walls, MAX_WALLS);
  assert.equal(a.extra.splats, 1);
  assert.equal(a.extra.gold, 0);
});

test('snowball: aim decides it: a miss wastes the snowball, a bullseye hits twice as hard', () => {
  const { host, add } = setup();
  const a = add('a'); const b = add('b');
  for (let i = 0; i < 3; i++) host.grant(b, true);
  for (let i = 0; i < 3; i++) host.act(b, { k: 'w' });
  host.grant(a, true); host.grant(a, true);
  host.act(a, { k: 't', h: 'b', q: 0 });
  assert.equal(a.extra.snow, 5, 'a miss still uses the snowball');
  assert.equal(b.extra.walls, 3, 'a miss does nothing');
  host.act(a, { k: 't', h: 'b', q: 2 });
  assert.equal(b.extra.walls, 1, 'a bullseye knocks two walls off');
  assert.equal(a.score, PTS.knock * 2);
  host.act(a, { k: 't', h: 'b', q: 1 });
  host.act(a, { k: 't', h: 'b', q: 2 });
  assert.equal(a.score, PTS.knock * 3 + PTS.splat + PTS.bull, 'a bullseye splat scores extra');
  // the marker swings back and forth; only the middle hits
  assert.equal(swingAt(0), 0); assert.ok(Math.abs(swingAt(275) - 0.5) < 0.01); assert.ok(swingAt(550) > 0.99);
  assert.equal(aimOf(0.5), 2); assert.equal(aimOf(0.35), 1); assert.equal(aimOf(0.1), 0); assert.equal(aimOf(0.95), 0);
});
