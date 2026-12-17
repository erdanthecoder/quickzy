import test from 'node:test';
import assert from 'node:assert/strict';
import { halfHide, POWERS } from '../../src/game/referee.js';

test('50/50 hides two wrong answers and never the right one', () => {
  for (let right = 0; right < 4; right++) {
    for (let k = 0; k < 20; k++) {
      const hide = halfHide(4, right, () => k / 20);
      assert.equal(hide.length, 2);
      assert.ok(!hide.includes(right));
      assert.equal(new Set(hide).size, 2);
    }
  }
});

test('50/50 on three options hides one, so two remain', () => {
  const hide = halfHide(3, 1, () => 0.5);
  assert.equal(hide.length, 1);
  assert.notEqual(hide[0], 1);
});

test('three power-ups', () => assert.deepEqual(Object.values(POWERS), ['x2', 'half', 'shield']));

test('Sky Climb medals: gold, silver, bronze by time', async () => {
  const { medalFor, MEDAL_PAR } = await import('../../src/game/modes/obby.js');
  assert.equal(medalFor(MEDAL_PAR[0]), 'gold');
  assert.equal(medalFor(MEDAL_PAR[0] + 1), 'silver');
  assert.equal(medalFor(MEDAL_PAR[1] + 1), 'bronze');
});
