const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/shortcover.js');

test('shorts cover: short lines stay on one line, long ones split into two balanced lines', () => {
  assert.deepEqual(C.splitLines('PAVYON BASTIK'), ['PAVYON BASTIK']);
  const two = C.splitLines('BEN SANA ARKADAN GELİRKEN VURMADIM');
  assert.equal(two.length, 2);
  assert.ok(Math.abs(two[0].length - two[1].length) <= 8);
  assert.deepEqual(C.splitLines('   '), []);
});

test('shorts cover: a bright colorful frame scores higher than a dark flat one', () => {
  const px = (r, g, b, n) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) a.set([r, g, b, 255], i * 4); return a; };
  const dark = px(10, 10, 12, 100);
  const lively = px(0, 0, 0, 100);
  for (let i = 0; i < 100; i += 2) lively.set([240, 180, 30, 255], i * 4);
  assert.ok(C.liveliness(lively) > C.liveliness(dark));
});
