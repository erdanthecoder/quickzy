import test from 'node:test';
import assert from 'node:assert/strict';

test('feedback is cleaned up and checked before it is sent', async () => {
  globalThis.document ??= undefined;
  const { shapeFeedback, TEXT_MAX } = await import('../../src/services/feedback.js');
  assert.throws(() => shapeFeedback({ kind: 'idea', text: '   ' }), /stars or write/);
  const a = shapeFeedback({ kind: 'nope', stars: 9, text: ' hi ' });
  assert.deepEqual([a.kind, a.stars, a.text], ['other', 5, 'hi']);
  assert.equal(shapeFeedback({ kind: 'bug', text: 'x'.repeat(5000) }).text.length, TEXT_MAX);
  assert.equal(shapeFeedback({ kind: 'game', stars: 4, mode: 'grandprix' }).stars, 4);
});
