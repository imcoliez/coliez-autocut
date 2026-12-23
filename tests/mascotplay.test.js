const test = require('node:test'), assert = require('node:assert');
const M = require('../js/mascotplay.js');
test('a thrown mascot stays inside the panel and comes to rest', () => {
  for (const v of [[2200, -2200], [-2200, 1800], [0, 0], [900, -400]]) {
    const box = { w: 300, h: 500, size: 76 };
    let s = { x: 100, y: 200, vx: v[0], vy: v[1], a: 0, va: 0 };
    for (let i = 0; i < 400; i++) { s = M.step(s, 0.016, box); assert.ok(s.x >= 0 && s.x <= 224 && s.y >= 0 && s.y <= 424, JSON.stringify(s)); }
    assert.equal(s.y, 424); assert.ok(Math.abs(s.vx) < 25);
  }
});
test('swinging never spins out and settles when the hand stops', () => {
  let s = { a: 0, va: 0 };
  for (let i = 0; i < 60; i++) { s = M.swing(s.a, s.va, i % 8 < 4 ? 9000 : -9000, 0.016); assert.ok(Math.abs(s.a) <= 75 && isFinite(s.va)); }
  for (let i = 0; i < 200; i++) s = M.swing(s.a, s.va, 0, 0.016);
  assert.ok(Math.abs(s.a) < 1);
});
test('only fast repeated direction changes count as shaking', () => {
  assert.ok(M.shaken([100, 250, 400, 550, 700], 800));
  assert.ok(!M.shaken([100, 900, 1700, 2500, 3300], 3400));
});
