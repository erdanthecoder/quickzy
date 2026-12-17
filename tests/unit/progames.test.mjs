import test from 'node:test';
import assert from 'node:assert/strict';

const { rollChest, createHost: treasureHost, steps, SIZE, DIGS } = await import('../../src/game/modes/treasure.js');
const { createHost: candyHost, costOf, FIX_TAPS, RUSH, rushCash, CALM_MS } = await import('../../src/game/modes/candy.js');

const setup = (make) => {
  const players = new Map(); const dirty = new Set();
  const live = { now: () => 0, set: async () => {} };
  const host = make({ live, P: (x) => x, players, dirty });
  const add = (uid, score = 0) => { const p = { uid, name: uid, score, correct: 0, extra: {} }; players.set(uid, p); host.join(p); return p; };
  return { host, add };
};

test('treasure: digs only after a right answer, steals move gold', () => {
  const { host, add } = setup(treasureHost);
  const a = add('a', 0); const b = add('b', 200);
  host.act(a, { k: 'd', a: 0 });
  assert.equal(a.score, 0);
  assert.equal(host.grant(a, false), 0);
  assert.equal(host.grant(a, true), DIGS);
  a.extra.steal = 'steal';
  host.act(a, { k: 't', h: 'b' });
  assert.ok(a.score > 0 && b.score < 200 && a.score + b.score === 200);
});

test('treasure: every hole tells you how far the treasure is, and digging it up pays a jackpot', () => {
  const { host, add } = setup(treasureHost);
  const a = add('a', 0);
  assert.equal(steps(0, SIZE * SIZE - 1), 2 * (SIZE - 1));
  assert.equal(steps(SIZE + 1, SIZE + 2), 1);
  for (let i = 0; i < 4; i++) host.grant(a, true);
  const t = a.extra.t;
  const miss = t === 0 ? 1 : 0;
  host.act(a, { k: 'd', a: miss });
  assert.equal(a.extra.dug[miss], steps(miss, t), 'the hole shows the steps to the treasure');
  host.act(a, { k: 'd', a: miss });
  assert.equal(a.extra.ch, 2 * DIGS * 2 - 1, 'the same hole cannot be dug twice');
  const before = a.score;
  host.act(a, { k: 'd', a: t });
  assert.equal(a.extra.found, 1);
  assert.ok(a.score >= before + 120, 'a jackpot');
  assert.notEqual(a.extra.t, t, 'a new treasure is buried somewhere else');
  assert.deepEqual(a.extra.dug, {}, 'and the island is fresh');
  host.act(a, { k: 'd', a: 99 });
  assert.equal(a.extra.ch, 2 * DIGS * 2 - 2, 'off the island does nothing');
});

test('treasure: chest outcomes are sane', () => {
  for (let i = 0; i < 500; i++) {
    const c = rollChest(100, 3);
    assert.ok(['gold', 'x2', 'x3', 'steal', 'swap', 'lose', 'none'].includes(c.k));
    if (c.k === 'lose') assert.ok(c.amt <= 0);
  }
});

test('candy: machines cost cash and make candy', () => {
  // no random jams in this test
  const { host, add } = setup((o) => candyHost({ ...o, rnd: () => 0.99 }));
  const p = add('p');
  host.act(p, { k: 'b', a: 0 });
  assert.equal(p.extra.rate, 0);
  host.grant(p, true);
  host.act(p, { k: 'b', a: 0 });
  assert.equal(p.extra.rate, 1);
  assert.ok(costOf(0, 1) > costOf(0, 0));
  host.tick(1000); host.tick(2000);
  assert.ok(p.score >= 1);
});

test('candy: a jammed machine makes nothing until it is fixed; a sugar rush pays per candy caught', () => {
  const players = new Map(); const dirty = new Set();
  let r = 0; const seq = [0.0, 0.0];             // first two rolls: jam now, the first machine
  const host = candyHost({ players, dirty, rnd: () => (r < seq.length ? seq[r++] : 0.99) });
  const p = { uid: 'p', name: 'p', score: 0, extra: {} }; players.set('p', p); host.join(p);
  for (let i = 0; i < 3; i++) host.grant(p, true);
  host.act(p, { k: 'b', a: 0 });
  assert.equal(p.extra.calmUntil, CALM_MS, 'no jams at first');
  host.tick(CALM_MS + 1000);
  assert.equal(p.extra.jam, 0, 'the lollipop press jammed');
  const s0 = p.score; host.tick(CALM_MS + 2000);
  assert.equal(p.score, s0, 'a jammed factory makes nothing');
  for (let i = 0; i < FIX_TAPS; i++) host.act(p, { k: 'f' });
  assert.equal(p.extra.jam, -1, 'fixed');
  host.tick(CALM_MS + 3000);
  assert.ok(p.score > s0, 'making candy again');
  // a rush: only while it lasts, and only up to the cap
  host.act(p, { k: 'g' });
  const cash = p.extra.cash;
  assert.equal(cash, p.extra.cash);
  const at = p.extra.rushAt; host.tick(at); assert.ok(p.extra.rushUntil > at, 'a rush started');
  for (let i = 0; i < RUSH.max + 5; i++) host.act(p, { k: 'g' });
  assert.equal(p.extra.cash, cash + RUSH.max * rushCash(p.extra.rate), 'capped at the rush size');
  host.tick(at + RUSH.ms + 10);
  const c2 = p.extra.cash; host.act(p, { k: 'g' });
  assert.equal(p.extra.cash, c2, 'no catching after the rush ends');
});

const { createHost: trainHost, burn, REG, metresPerCoal } = await import('../../src/game/modes/train.js');

test('train: a right answer is 2 coal, a coal burns 3 s and carries 500 m', () => {
  const { host, add } = setup(trainHost);
  const p = add('p');
  assert.equal(p.extra.coal, 2);
  assert.equal(host.grant(p, false), 0);
  assert.equal(host.grant(p, true), 2);
  assert.equal(p.extra.coal, 4);
  host.tick(1000); host.tick(4000);            // 3 seconds: one coal burned
  assert.equal(p.score, 500);
  const e = { coal: 1, fire: 0, m: 0 };
  burn(e, 100);                                // one coal, then the fire goes out
  assert.equal(e.m, 500); assert.equal(e.coal, 0);
});

test('grand prix: fuel, boost, pits and laps', async () => {
  const gp = await import('../../src/game/modes/grandprix.js');
  const { host, add } = setup(gp.createHost);
  const a = add('a'); const b = add('b');
  // the grid: nobody starts past the line
  assert.ok(a.extra.m <= 0 && b.extra.m <= 0);
  // a boost needs a charge; a right answer gives fuel and a charge
  host.act(a, { k: 'b' });
  assert.equal(a.extra.boost, gp.BOOST_SECONDS);
  host.act(a, { k: 'b' });
  assert.equal(a.extra.ers, 0);
  assert.equal(host.grant(a, false), 0);
  assert.equal(host.grant(a, true), gp.FUEL_PER_ANSWER);
  assert.equal(a.extra.ers, 1);
  assert.equal(a.extra.fuel, gp.START_FUEL + gp.FUEL_PER_ANSWER);
  // the red lights: nobody moves before they go out
  let now = 1000;
  host.tick(now);
  for (let i = 0; i < 3; i++) { now += 1000; host.tick(now); }
  assert.ok(a.extra.m <= 0 && a.extra.v === 0);
  // race for a while: the cars move, the fuel burns, the score is the distance
  for (let i = 0; i < 20; i++) { now += 1000; host.tick(now); }
  assert.ok(a.extra.m > 500 && a.score === Math.floor(a.extra.m));
  assert.ok(a.extra.fuel < gp.START_FUEL + gp.FUEL_PER_ANSWER);
  assert.ok(a.extra.tyre < 100);
  // out of fuel: the car limps on at a crawl, never faster than LIMP of racing speed
  for (let i = 0; i < 40; i++) { now += 1000; host.tick(now); }
  assert.equal(b.extra.fuel, 0);
  assert.ok(b.extra.v > 0 && b.extra.v <= gp.profileAt(b.extra.m) * gp.LIMP + 0.5);
  const crawled = b.extra.m; now += 1000; host.tick(now);
  assert.ok(b.extra.m > crawled);
  // a pit stop: stopped for a while, then new tyres of the kind chosen
  a.extra.fuel = 30;
  assert.equal(a.extra.cmp, 'm');
  host.act(a, { k: 'p', c: 's' });
  assert.equal(a.extra.pit, gp.PIT_SECONDS);
  for (let i = 0; i < 6; i++) { now += 1000; host.tick(now); }
  assert.equal(a.extra.pit, 0);
  assert.equal(a.extra.cmp, 's');
  assert.ok(a.extra.tyre > 99);
});

test('grand prix: the circuit is one lap long and corners are slower', async () => {
  const gp = await import('../../src/game/modes/grandprix.js');
  let slow = Infinity; let fast = 0;
  for (let m = 0; m < gp.LAP; m += 10) { const v = gp.profileAt(m); slow = Math.min(slow, v); fast = Math.max(fast, v); }
  assert.ok(gp.kmh(fast) > 300 && gp.kmh(slow) < 200);
  const a = gp.trackAt(0); const b = gp.trackAt(gp.LAP);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01);
});

test('grand prix: soft tyres are faster but wear out sooner', async () => {
  const gp = await import('../../src/game/modes/grandprix.js');
  const run = (cmp) => { const e = { m: 0, v: 0, fuel: 999, tyre: 100, cmp, ers: 0, boost: 0, pit: 0 }; for (let t = 0; t < 30; t += 0.05) gp.step(e, 0.05); return e; };
  const soft = run('s'); const hard = run('h');
  assert.ok(soft.m > hard.m);
  assert.ok(soft.tyre < hard.tyre);
});

test('grand prix: Overtake pays off and worn tyres fall off a cliff', async () => {
  const gp = await import('../../src/game/modes/grandprix.js');
  const run = (boosts) => {
    const e = { m: 0, v: 0, fuel: 999, tyre: 100, cmp: 'm', ers: 0, boost: 0, pit: 0 };
    for (let t = 0; t < 200; t += 0.05) { if (boosts && Math.abs((t % 25) - 10) < 0.025) e.boost = gp.BOOST_SECONDS; gp.step(e, 0.05); }
    return e.m;
  };
  // over three minutes, using Overtake every 25 s still comes out ahead after the extra wear
  assert.ok(run(true) > run(false) + 150);
  // a gentle loss while the tyres wear, then a cliff under 30%
  assert.ok(gp.tyrePace(100) === 1 && gp.tyrePace(50) > 0.98);
  assert.ok(gp.tyrePace(30) - gp.tyrePace(10) > 0.1);
});

test('grand prix solo: computer drivers pit before the cliff and ease off when far ahead', async () => {
  const gp = await import('../../src/game/modes/grandprix.js');
  const solo = await import('../../src/game/solo-gp.js');
  const acts = []; const grants = [];
  const host = { act: (p, a) => acts.push(a), grant: (p, ok) => grants.push(ok) };
  const p = { extra: { m: 100, v: 80, fuel: 20, tyre: 33, ers: 0, boost: 0, pit: 0 } };
  const b = solo.newBot(solo.BOTS[0], () => 0.1);
  for (let i = 0; i < 40; i++) solo.driveBot(host, p, b, 0.25, { rnd: () => 0.1 });
  assert.ok(acts.some((a) => a.k === 'p' && gp.TYRES[a.c]));
  // far ahead of you: answers come less often than when level
  const count = (gap) => { grants.length = 0; const bb = solo.newBot(solo.BOTS[0], () => 0.5); for (let i = 0; i < 400; i++) solo.driveBot(host, { extra: { m: 0, v: 0, fuel: 0, tyre: 100, ers: 0, boost: 0, pit: 0 } }, bb, 0.25, { gap, rnd: () => 0.5 }); return grants.length; };
  assert.ok(count(1200) < count(0));
  assert.ok(count(-1200) > count(0));
});

test('train: the regulator trades speed for distance per coal', () => {
  assert.ok(metresPerCoal('eco') > metresPerCoal('run') && metresPerCoal('run') > metresPerCoal('full'), 'ECO goes farthest on a coal');
  assert.ok(REG.full.speed > REG.run.speed && REG.run.speed > REG.eco.speed, 'FULL is fastest');
  // 10 seconds with plenty of coal: FULL covers the most ground
  const go = (reg, coal, secs) => { const e = { coal, fire: 0, m: 0, reg }; burn(e, secs); return e.m; };
  assert.ok(go('full', 20, 10) > go('run', 20, 10) && go('run', 20, 10) > go('eco', 20, 10));
  // two coal and a long wait: ECO gets farthest
  assert.ok(go('eco', 2, 60) > go('run', 2, 60) && go('run', 2, 60) > go('full', 2, 60));
  // the host only takes a real setting
  const { host, add } = setup(trainHost);
  const p = add('p');
  host.act(p, { k: 'r', a: 'warp' });
  assert.equal(p.extra.reg, 'run');
  host.act(p, { k: 'r', a: 'full' });
  assert.equal(p.extra.reg, 'full');
});

const { ringSpeed, RING } = await import('../../src/game/modes/skyrace.js');
test('sky race: rings in a row make each burst faster, up to a cap the host still believes', () => {
  assert.equal(ringSpeed(1), RING.base);
  assert.ok(ringSpeed(3) > ringSpeed(2) && ringSpeed(2) > ringSpeed(1));
  assert.equal(ringSpeed(50), RING.max);
  assert.ok(RING.max < 52, 'under the host speed limit');
});

const { hitsGate, courseChunk, GATE_LOW } = await import('../../src/game/modes/robotrun.js');
test('robot run: laser gates can only be ducked under, and the course has them', () => {
  assert.ok(hitsGate(0, false), 'standing tall hits the beam');
  assert.ok(!hitsGate(0, true), 'ducking slides under');
  assert.ok(hitsGate(2.5, false) && hitsGate(2.5, true), 'jumping does not clear it');
  let gates = 0;
  for (let i = 0; i < 60; i++) for (const o of courseChunk(1234, i)) if (o.kind === 'gate') { gates += 1; assert.equal(o.low, GATE_LOW); assert.ok(i > 2, 'not in the first chunks'); }
  assert.ok(gates >= 5, `some gates on the course (${gates})`);
});
