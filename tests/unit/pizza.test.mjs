import test from 'node:test';
import assert from 'node:assert/strict';

const { createHost, BAKE, BURN_AT, bakeOf, payFor } = await import('../../src/game/modes/pizza.js');

const setup = () => {
  const players = new Map(); const dirty = new Set();
  const host = createHost({ players, dirty });
  const p = { uid: 'p', name: 'p', score: 0, extra: {} }; players.set('p', p);
  host.tick(1000); host.join(p);
  // stock the kitchen with plenty of everything
  p.extra.stock = p.extra.stock.map(() => 9);
  return { host, p };
};

test('pizza: a pizza goes in the oven first, and the oven takes one at a time', () => {
  const { host, p } = setup();
  host.act(p, { k: 's', a: 0 });
  assert.ok(p.extra.oven, 'in the oven');
  assert.equal(p.extra.served, 0, 'not served yet');
  host.act(p, { k: 's', a: 1 });
  assert.equal(p.extra.oven.slot, 0, 'one pizza at a time');
  assert.equal(p.extra.orders[0].until, Infinity, 'the customer waits while it bakes');
  host.tick(1000 + BAKE);
  host.act(p, { k: 'o' });
  assert.equal(p.extra.served, 1);
  assert.equal(p.extra.oven, null);
  assert.equal(p.extra.combo, 1);
});

test('pizza: perfect pays most, burnt and raw pay less and break the combo', () => {
  assert.equal(bakeOf(0.3), 'raw'); assert.equal(bakeOf(0.75), 'good'); assert.equal(bakeOf(1), 'perfect');
  assert.equal(bakeOf(1.3), 'good'); assert.equal(bakeOf(1.5), 'burnt');
  const o = { need: [0, 1, 2], at: 0, until: 10000 };
  const perfect = payFor(o, 1000, 2, 'perfect'); const good = payFor(o, 1000, 2, 'good'); const burnt = payFor(o, 1000, 2, 'burnt');
  assert.ok(perfect.total > good.total && good.total > burnt.total);
  assert.equal(burnt.combo, 0); assert.equal(burnt.tip, 0);
  // left in too long, it comes out burnt by itself
  const { host, p } = setup();
  p.extra.combo = 3;
  host.act(p, { k: 's', a: 0 });
  host.tick(1000 + BAKE * BURN_AT + 1);
  assert.equal(p.extra.oven, null);
  assert.equal(p.extra.served, 1);
  assert.equal(p.extra.combo, 0, 'a burnt pizza breaks the combo');
});
