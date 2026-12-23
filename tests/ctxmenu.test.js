const test = require('node:test'), assert = require('node:assert');
const { place } = require('../js/ctxmenu.js');
test('the right-click menu never leaves the panel', () => {
  for (const [W, H] of [[300, 400], [746, 904], [1900, 250]]) for (const x of [0, W / 2, W]) for (const y of [0, H / 2, H]) {
    const p = place(x, y, 200, 180, W, H);
    assert.ok(p.x >= 0 && p.x + 200 <= W && p.y >= 0 && p.y + 180 <= H, `${W}x${H} ${x},${y} -> ${p.x},${p.y}`);
  }
  assert.deepStrictEqual(place(50, 60, 200, 180, 746, 904), { x: 50, y: 60 });
});
