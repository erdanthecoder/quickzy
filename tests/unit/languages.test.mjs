import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, LANGS, makeLevel, starsFor, flagSVG } from '../../src/game/lang-data.js';

test('languages: 16 levels, each builds playable rounds every time', () => {
  assert.equal(LEVELS.length, 16);
  for (let run = 0; run < 40; run++) {
    LEVELS.forEach((lv, i) => {
      const rounds = makeLevel(i);
      assert.ok(rounds.length > 0, `level ${i + 1} has rounds`);
      for (const q of rounds) {
        if (q.kind === 'pick') {
          assert.equal(q.choices.length, 4, `level ${i + 1}: four choices`);
          assert.equal(new Set(q.choices).size, 4, `level ${i + 1}: no repeated choice in ${q.choices}`);
          assert.ok(q.answer >= 0 && q.answer < 4);
        }
        if (q.kind === 'match' || q.kind === 'memory') assert.ok(q.pairs.length >= 5);
        if (q.kind === 'build') {
          const tiles = [...q.tiles];
          for (const ch of q.word) { const k = tiles.indexOf(ch); assert.ok(k >= 0, `can spell ${q.word}`); tiles.splice(k, 1); }
        }
        if (q.kind === 'sort') for (const it of q.items) assert.ok(it.box >= 0 && it.box < q.boxes.length);
        if (q.kind === 'speed') for (let k = 0; k < 30; k++) { const x = q.next(); assert.equal(new Set(x.choices).size, 4); }
      }
    });
  }
});

test('languages: every language has its words and a drawn flag', () => {
  for (const L of LANGS) {
    assert.ok(L.hello && L.thanks && L.nums.length === 3 && /^[A-Z]+$/.test(L.helloL) && /^[A-Z]+$/.test(L.thanksL), L.name);
    assert.ok(!flagSVG(L.flag).includes('#ccc'), `${L.name} has a flag`);
  }
});

test('languages: stars from mistakes, and from the score in the speed round', () => {
  assert.equal(starsFor(0, { mistakes: 0 }), 3);
  assert.equal(starsFor(0, { mistakes: 2 }), 2);
  assert.equal(starsFor(0, { mistakes: 5 }), 1);
  const last = LEVELS.length - 1;
  assert.equal(starsFor(last, { score: 0 }), 0);
  assert.equal(starsFor(last, { score: LEVELS[last].target[2] }), 3);
});
