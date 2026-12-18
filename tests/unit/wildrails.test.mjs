import test from 'node:test';
import assert from 'node:assert/strict';
import { BASES, GOAL, SEG, WILD_START, WILD_ENDS, wildOpen, wildDaysLeft, makeStretch, zombieKind, ZOMBIES, newRun, topSpeed, burnRate, lightAt, untilDusk, haulRows, sellRow, priceAt, SHOP, WEAPONS, FINISH_COINS } from '../../src/game/wildrails/data.js';
import { addRaidCoins, takeRaidCoins, resetRaidCoins, RAID_CAP } from '../../src/game/raid-coins.js';

test('six bases, 10 km apart, ending at Haven at 60 km', () => {
  assert.equal(BASES.length, 7);
  BASES.forEach((b, i) => assert.equal(b.km * 1000, i * SEG));
  assert.equal(BASES[6].name, 'Haven');
  assert.equal(GOAL, 60000);
  assert.equal(FINISH_COINS, 1000);
});

test('the event lasts 90 days', () => {
  assert.equal(Math.round((WILD_ENDS - WILD_START) / 86400000), 90);
  assert.ok(wildOpen(WILD_START + 1000));
  assert.ok(!wildOpen(WILD_ENDS + 1000));
  assert.ok(!wildOpen(WILD_START - 1000));
  assert.equal(wildDaysLeft(WILD_START), 90);
});

test('every stretch has houses, one church and loot, the same every time', () => {
  for (let s = 0; s < 6; s++) {
    const a = makeStretch(s); const b = makeStretch(s);
    assert.deepEqual(a, b);
    assert.equal(a.filter((x) => x.kind === 'church').length, 1);
    assert.ok(a.filter((x) => x.kind === 'house').length >= 2);
    for (const site of a) {
      assert.ok(site.x > s * SEG && site.x < (s + 1) * SEG, 'sites stay between their bases');
      assert.ok(site.loot.length > 0);
    }
  }
});

test('the werewolf never turns up as an ordinary zombie', () => {
  for (let s = 0; s < 6; s++) for (let i = 0; i < 300; i++) assert.notEqual(zombieKind(s), 'werewolf');
  assert.ok(ZOMBIES.werewolf.hp > 1000);
  assert.equal(zombieKind(0, () => 0.99), 'walker');
});

test('a new run, the train and the clock', () => {
  const r = newRun();
  assert.equal(r.base, 0);
  assert.ok(r.weapons.includes('revolver'));
  assert.ok(topSpeed({ engine: 3 }) > topSpeed({ engine: 0 }));
  assert.ok(burnRate({ firebox: 2 }, 1) < burnRate({ firebox: 0 }, 1));
  assert.equal(lightAt(0), 1);
  assert.equal(lightAt(300), 1);
  assert.equal(lightAt(600), 0);
  for (const it of SHOP.filter((x) => x.weapon)) assert.ok(WEAPONS[it.id]);
});

test('raid coins add up to a cap and are taken once', () => {
  resetRaidCoins();
  addRaidCoins(10); addRaidCoins(40);
  assert.equal(takeRaidCoins(), RAID_CAP);
  assert.equal(takeRaidCoins(), 0);
});

test('3D world: the line is flat, doors face the track, platforms are floors', async () => {
  const { groundY, placeSpot, floorAt, stationSolids } = await import('../../src/game/wildrails/world3d.js');
  for (const x of [100, 12345, 33000, 59000]) for (const z of [-3, 0, 3]) assert.ok(Math.abs(groundY(x, z)) < 0.01, 'flat by the track');
  for (let s = 0; s < 6; s++) {
    for (const site of makeStretch(s)) {
      const p = placeSpot(site);
      assert.equal(Math.sign(p.z), site.side, 'built on its own side');
      assert.ok(Math.abs(p.doorZ) < Math.abs(p.z), 'the door is on the track side');
      assert.ok(Math.abs(p.doorZ) > 1.8, 'the door is clear of the train');
      if (p.solid) assert.ok(Math.abs(p.doorZ - p.z) > p.d / 2, 'the door is outside the walls');
    }
  }
  assert.equal(floorAt(-10, 4), 1.12);
  assert.equal(floorAt(30010 - 20, 4), 1.12);
  assert.ok(floorAt(5000, 4) < 0.2);
  assert.equal(stationSolids(0).length, 2);
  assert.equal(stationSolids(5000).length, 0);
});

test('walk-in buildings: a doorway, walls all round, the loot inside and reachable', async () => {
  const { placeSpot, insideOf, ENTER } = await import('../../src/game/wildrails/world3d.js');
  const hit = (sp, x, z, r = 0.45) => sp.walls.some(([wx, wz, ww, wd]) => Math.abs(x - wx) < ww / 2 + r && Math.abs(z - wz) < wd / 2 + r);
  let n = 0;
  for (let s = 0; s < 6; s++) for (const site of makeStretch(s)) {
    if (!ENTER.includes(site.kind)) continue;
    n++;
    const sp = placeSpot(site);
    assert.ok(sp.enter && sp.walls.length >= 5);
    assert.ok(insideOf(sp, sp.lootX, sp.lootZ), 'the loot is inside');
    // walk in from the porch through the doorway: nothing in the way
    for (let k = 0; k <= 10; k++) { const z = sp.doorZ + (sp.z - sp.doorZ) * (k / 10) * 0.55; assert.ok(!hit(sp, sp.x, z), `${site.kind}: the doorway is open`); }
    // somewhere to stand next to the loot
    let ok = false;
    for (let a = 0; a < 16 && !ok; a++) { const x = sp.lootX + Math.cos(a / 16 * Math.PI * 2) * 1.6; const z = sp.lootZ + Math.sin(a / 16 * Math.PI * 2) * 1.6; ok = insideOf(sp, x, z) && !hit(sp, x, z); }
    assert.ok(ok, `${site.kind}: you can reach the loot`);
  }
  assert.ok(n > 20);
});

test('a long day, a warning before night, and selling at bases', () => {
  assert.ok(untilDusk(60) > 300, 'over five minutes of daylight at the start');
  assert.equal(untilDusk(600), 0);
  const r = newRun();
  r.haul = { gold: 2, watch: 1 }; r.bounty = { walker: 3 };
  const rows = haulRows(r, 3);
  assert.equal(rows.length, 3);
  assert.ok(priceAt('gold', 3) > priceAt('gold', 1), 'base 3 pays extra for gold');
  const before = r.cash;
  let got = 0; for (const row of rows) got += sellRow(r, row);
  assert.equal(r.cash, before + got);
  assert.equal(haulRows(r, 3).length, 0);
});
