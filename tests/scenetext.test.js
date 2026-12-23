// Kapagin icindeki yazi: karakter kalibi, bos yer ve kose secimi, malzeme (cizim disindaki saf parcalar)
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/scenetext.js');

const GW = 64, GH = 36;
// Izgara: verilen kutular (oranla) dolu, gerisi bos
const gridOf = (boxes, w = GW, h = GH) => {
  const g = new Float32Array(w * h);
  for (const b of boxes) for (let y = Math.floor(b.y * h); y < Math.ceil((b.y + b.h) * h); y++) for (let x = Math.floor(b.x * w); x < Math.ceil((b.x + b.w) * w); x++) g[y * w + x] = 1;
  return g;
};
const px = (...colors) => Uint8ClampedArray.from(colors.flatMap((c) => [...c, 255]));

test('keyGreen makes the green screen transparent and keeps the character', () => {
  const d = px([0, 255, 0], [20, 230, 30], [200, 150, 120], [0, 0, 0], [255, 255, 255], [60, 110, 50]);
  const share = S.keyGreen(d);
  assert.deepEqual([3, 7, 11, 15, 19, 23].map((i) => d[i]), [0, 0, 255, 255, 255, 255]);
  assert.deepEqual([...d.slice(8, 11)], [255, 255, 255]);
  assert.ok(Math.abs(share - 4 / 6) < 1e-9);
});

test('keyGreen has a soft edge between green and character, and empty data is safe', () => {
  const d = px([0, 90, 0], [0, 105, 0], [0, 130, 0]);
  S.keyGreen(d);
  assert.ok(d[3] > d[7] && d[7] > d[11] && d[11] > 0 && d[3] < 255);
  assert.equal(S.keyGreen(new Uint8ClampedArray(0)), 0);
});

test('maskOk rejects an empty mask, a full mask and a broken number', () => {
  assert.deepEqual([0, 0.004, 0.72001, 1, NaN].map(S.maskOk), [false, false, false, false, false]);
  assert.deepEqual([0.008, 0.3, 0.72].map(S.maskOk), [true, true, true]);
});

test('covered measures the filled share and stays inside the grid', () => {
  const g = gridOf([{ x: 0, y: 0, w: 0.5, h: 1 }]);
  assert.equal(S.covered(g, GW, GH, { x: 0, y: 0, w: 0.5, h: 1 }), 1);
  assert.equal(S.covered(g, GW, GH, { x: 0.5, y: 0, w: 0.5, h: 1 }), 0);
  assert.equal(S.covered(g, GW, GH, { x: 0, y: 0, w: 1, h: 1 }), 0.5);
  for (const b of [{ x: -1, y: -1, w: 0.2, h: 0.2 }, { x: 2, y: 2, w: 0.5, h: 0.5 }, { x: 0.3, y: 0.3, w: 0, h: 0 }, { x: -1, y: -1, w: 9, h: 9 }]) {
    const c = S.covered(g, GW, GH, b);
    assert.ok(c >= 0 && c <= 1, JSON.stringify(b));
  }
});

test('every spot is inside the canvas; Shorts spots stay clear of the app buttons', () => {
  for (const tall of [false, true]) for (const b of S.spotsOf(tall)) assert.ok(b.x >= 0.04 && b.y >= 0.04 && b.x + b.w <= 0.96 && b.y + b.h <= 0.94);
  for (const b of S.spotsOf(true)) assert.ok(b.y >= 0.12 && b.y + b.h <= 0.75);
  assert.equal(S.spotsOf(false).length, 7);
});

test('bestSpot runs away from the character and takes the first spot on a free picture', () => {
  for (const tall of [false, true]) assert.equal(S.bestSpot(gridOf([]), GW, GH, tall), 0);
  const right = S.spotsOf(false)[S.bestSpot(gridOf([{ x: 0.6, y: 0, w: 0.4, h: 1 }]), GW, GH, false)];
  assert.ok(right.x + right.w <= 0.62);
  const left = S.spotsOf(false)[S.bestSpot(gridOf([{ x: 0, y: 0, w: 0.4, h: 1 }]), GW, GH, false)];
  assert.ok(left.x >= 0.38);
  const top = S.spotsOf(true)[S.bestSpot(gridOf([{ x: 0, y: 0, w: 1, h: 0.45 }], 64, 114), 64, 114, true)];
  assert.equal(top.y, 0.5);
});

test('cornerAt keeps the piece inside the canvas', () => {
  for (const [W, H] of [[1280, 720], [1080, 1920]]) for (const pos of ['lt', 'rt', 'lb', 'rb']) {
    const c = S.cornerAt(pos, 200, 100, W, H);
    assert.ok(c.x > 0 && c.y > 0 && c.x + c.w < W && c.y + c.h < H);
    assert.equal(c.x < W / 2, pos[0] === 'l');
    assert.equal(c.y < H / 2, pos[1] === 't');
  }
});

test('bestCorner avoids the text and the character, bottom right only as a last resort', () => {
  const W = 1280, H = 720, at = (boxes, sub) => S.bestCorner(200, 100, W, H, boxes, sub).pos;
  const sub = (boxes) => ({ grid: gridOf(boxes), gw: GW, gh: GH });
  assert.equal(at([]), 'lt');
  assert.equal(at([null, { x: 0, y: 0, w: 0, h: 0 }]), 'lt');
  assert.equal(at([{ x: 0, y: 0, w: 640, h: 300 }]), 'rt');
  assert.equal(at([{ x: 0, y: 0, w: W, h: 300 }]), 'lb');
  assert.equal(at([], sub([{ x: 0, y: 0, w: 0.4, h: 1 }])), 'rt');
  assert.equal(at([{ x: 0, y: 0, w: W, h: 300 }, { x: 0, y: 400, w: 640, h: 320 }]), 'rb');
  assert.ok(Math.abs(S.bestCorner(200, 100, W, H, [], sub([{ x: 0, y: 0, w: 1, h: 1 }])).hid - 1) < 1e-6);
});

test('materialOf: known name, own colour, broken values fall back to gold', () => {
  assert.equal(S.materialOf('buz'), S.MATERIALS.buz);
  for (const hex of ['', null, 'kirmizi', '#12', '#GGGGGG', undefined]) assert.equal(S.materialOf('yok', hex), S.MATERIALS.altin);
  const own = S.materialOf('altin', '#3366cc'), hex = /^#[0-9A-F]{6}$/i;
  assert.ok(own.face.every(([, c]) => hex.test(c)) && own.side.every((c) => hex.test(c)) && hex.test(own.edge) && hex.test(own.light));
  for (const m of [own, ...Object.values(S.MATERIALS)]) {
    assert.equal(m.side.length, 3);
    assert.deepEqual([m.face[0][0], m.face[m.face.length - 1][0]], [0, 1]);
    m.face.reduce((a, [k]) => { assert.ok(k >= a); return k; }, 0);
  }
});

test('the head of the character is found and the small piece never lands on it', () => {
  const gw = 64, gh = 36, grid = new Float32Array(gw * gh);
  for (let y = 4; y < 36; y++) for (let x = y < 11 ? 4 : 1; x < (y < 11 ? 12 : 18); x++) grid[y * gw + x] = 1;   // solda duran karakter
  const sub = { alpha: true, grid, gw, gh }, h = S.headOf(sub);
  assert.ok(h.y === 4 / 36 && h.x <= 4 / 64 && h.x + h.w >= 12 / 64);
  assert.equal(S.headOf({ alpha: null, grid, gw, gh }), null);
  assert.ok(S.onHead(sub, { x: 0, y: 0, w: 400, h: 300 }, 1280, 720) > 0.5);
  assert.equal(S.onHead(sub, { x: 700, y: 0, w: 400, h: 300 }, 1280, 720), 0);
  assert.ok(!S.bestCorner(300, 140, 1280, 720, [], sub).pos.startsWith('lt'));
});
