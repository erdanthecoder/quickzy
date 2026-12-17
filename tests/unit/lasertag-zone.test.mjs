import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneAt, inZone, ZONES, ZONE_MS, ZONE_R } from '../../src/game/modes/lasertag.js';

test('zone moves through its spots on a timer', () => {
  const a = zoneAt(0);
  assert.deepEqual([a.x, a.y, a.r, a.until], [...ZONES[0], ZONE_R, ZONE_MS]);
  assert.deepEqual([zoneAt(ZONE_MS - 1).x, zoneAt(ZONE_MS).x], [ZONES[0][0], ZONES[1][0]]);
  assert.equal(zoneAt(ZONE_MS * ZONES.length).x, ZONES[0][0]);
});

test('only living players inside the circle hold the zone', () => {
  const z = { x: 100, y: 100, r: 50 };
  const list = [{ x: 120, y: 100 }, { x: 100, y: 160 }, { x: 100, y: 100, dead: true }];
  assert.deepEqual(inZone(z, list), [list[0]]);
});
