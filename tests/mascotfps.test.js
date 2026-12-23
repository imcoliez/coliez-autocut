const test = require('node:test'), assert = require('node:assert/strict'), { drive } = require('../js/mascotfps.js');
const anim = (iterations, playState = 'running') => ({ playState, currentTime: 100, effect: { getTiming: () => ({ iterations }) }, pause() { this.playState = 'paused'; } });
test('endless figure movements are stepped by hand, one-off ones keep their own speed', () => {
  const loop = anim(Infinity), once = anim(1), held = anim(Infinity, 'paused'), mine = new WeakSet();
  assert.equal(drive([loop, once, held], mine, 40), 1); assert.equal(drive([loop, once, held], mine, 40), 1);
  assert.equal(loop.currentTime, 180); assert.equal(loop.playState, 'paused');
  assert.equal(once.currentTime, 100); assert.equal(once.playState, 'running'); assert.equal(held.currentTime, 100);
});
