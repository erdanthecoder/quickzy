import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITIES, medalFor, seeded, dailyFor, bumpStreak, liveStreak, prevDay,
  mathProblem, memoryDeck, memoryScore, scrambleWord, clashCard, nextCard, higherPoints, rainWord,
} from '../../src/game/activities.js';
import { BOSSES, bossHit, CUP_POINTS } from '../../src/game/activities.js';

test('eight activities, each with rising medal scores', () => {
  assert.equal(ACTIVITIES.length, 8);
  for (const a of ACTIVITIES) assert.ok(a.medals[0] < a.medals[1] && a.medals[1] < a.medals[2], a.id);
  assert.equal(medalFor('math', 0), 0);
  assert.equal(medalFor('math', 1400), 2);
  assert.equal(medalFor('math', 99999), 3);
});

test('math problems have the right answer among four different options', () => {
  const rnd = seeded(42);
  for (let lv = 0; lv < 10; lv++) for (let k = 0; k < 50; k++) {
    const p = mathProblem(lv, rnd);
    assert.equal(new Set(p.options).size, 4);
    assert.ok(p.options.includes(p.answer));
    const [a, op, b] = p.text.split(' ');
    const v = { '+': +a + +b, '-': a - b, '×': a * b, '÷': a / b }[op];
    assert.equal(v, p.answer, p.text);
    assert.ok(Number.isInteger(p.answer) && p.answer >= 0);
  }
});

test('memory deck is 8 pairs; perfect play scores best', () => {
  const d = memoryDeck(seeded(3));
  assert.equal(d.length, 16);
  assert.ok([...new Set(d)].every((f) => d.filter((x) => x === f).length === 2));
  assert.ok(memoryScore(8, 10) > memoryScore(20, 10));
});

test('scrambled words are never in the right order', () => {
  const rnd = seeded(9);
  for (let i = 0; i < 300; i++) {
    const w = scrambleWord(i % 8, rnd);
    assert.notEqual(w.letters.join(''), w.word);
    assert.equal([...w.letters].sort().join(''), [...w.word].sort().join(''));
  }
});

test('colour clash, cards and rain', () => {
  const rnd = seeded(5);
  for (let i = 0; i < 100; i++) { const c = clashCard(rnd); assert.equal(c.match, c.inkName === c.word); }
  for (let v = 1; v <= 13; v++) { const n = nextCard(v, rnd); assert.ok(n !== v && n >= 1 && n <= 13); }
  assert.ok(higherPoints(12, true) > higherPoints(2, true));
  assert.ok(rainWord(0, rnd).length <= 4);
});

test('daily challenge and streaks', () => {
  assert.deepEqual(dailyFor('2026-12-18'), dailyFor('2026-12-18'));
  assert.equal(prevDay('2026-01-01'), '2025-12-31');
  let d = bumpStreak({}, '2026-12-17');
  assert.equal(d.streak, 1);
  d = bumpStreak(d, '2026-12-18');
  assert.equal(d.streak, 2);
  assert.equal(bumpStreak(d, '2026-12-18'), d);
  assert.equal(liveStreak(d, '2026-12-19'), 2);
  assert.equal(liveStreak(d, '2026-12-21'), 0);
  assert.equal(bumpStreak(d, '2026-12-21').streak, 1);
});

test('boss battle and tournament numbers', () => {
  assert.equal(BOSSES.length, 3);
  assert.ok(BOSSES[0].hp < BOSSES[2].hp);
  assert.equal(bossHit(0, 3), 0);
  assert.ok(bossHit(1000, 5) > bossHit(500, 0));
  assert.deepEqual(CUP_POINTS, [10, 7, 5, 3, 1]);
});

test('solo Laser Tag bots are gentle', async () => {
  globalThis.document ??= undefined;
  const { LT_BOT } = await import('../../src/game/solo-arcade.js').catch(() => ({}));
  if (!LT_BOT) return; // needs a browser to load
  assert.ok(LT_BOT.grace >= 5 && LT_BOT.react >= 0.5 && LT_BOT.reload >= 3 && LT_BOT.aim <= 0.4);
});
