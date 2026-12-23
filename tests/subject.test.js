// Karedeki ana karakter, yakinlasma ve yuz secimi
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/subject.js');
const W = 96, H = 54;
const grid = (...boxes) => { const g = new Float32Array(W * H); for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * W + x] = 1; return g; };

test('ortadaki karakter secilir, kenardaki gosterge ve kucuk kisiler degil', () => {
  const p = S.main(grid([40, 20, 56, 54], [84, 46, 96, 54], [10, 25, 12, 29]), W, H);
  assert.ok(Math.abs(p.box.x0 - 40 / W) < 1e-9 && p.box.y1 === 1);
});
test('yuzu bilinen parca one gecer; karakter yoksa null', () => {
  const g = grid([40, 20, 60, 54], [5, 20, 20, 54]);
  assert.equal(S.main(g, W, H, { x: 0.1, y: 0.5 }).box.x0, 5 / W);
  assert.equal(S.main(grid(), W, H), null);
  assert.equal(S.main(grid([0, 30, 96, 54]), W, H), null);   // zemin / harita
});
test('kirpma kare icinde kalir, orani bozmaz, karakteri keser degil', () => {
  for (const b of [[40, 20, 56, 54], [0, 30, 10, 54], [86, 0, 96, 20], [45, 25, 50, 32]]) for (const a of [16 / 9, 9 / 16]) {
    const p = S.main(grid(b), W, H), c = S.crop(p, 1280, 720, a, 'aksiyon');
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1280.01 && c.y + c.h <= 720.01, JSON.stringify(c));
    assert.ok(Math.abs(c.w / c.h - a) < 0.01);
    assert.ok(c.x <= p.box.x0 * 1280 + 1 && c.x + c.w >= p.box.x1 * 1280 - 1);
  }
});
test('kareyi dolduran sahnede yakinlasma yok', () => {
  assert.equal(S.crop(S.main(grid([0, 0, 96, 54]), W, H), 1280, 720, 16 / 9), null);
  assert.equal(S.crop(null, 1280, 720, 16 / 9), null);
});
test('hep ayni yerde duran yuz yayinci kamerasidir', () => {
  const cam = { x: 0.8, y: 0.1, w: 0.1, h: 0.18 }, own = { x: 0.45, y: 0.3, w: 0.08, h: 0.14 };
  const f = [0, 60, 120, 180].map((t) => ({ t, faces: [cam] }));
  f[2].faces.push(own);
  assert.deepEqual(S.bestFaces(f), [null, null, own, null]);
  assert.deepEqual(S.bestFaces([{ t: 0, faces: [{ x: 0.5, y: 0.5, w: 0.01, h: 0.02 }] }]), [null]);
});
test('kareye yapistirilmis fotograf: yuz durur, gerisi oynar', () => {
  const w = 40, h = 24, a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4).fill(60), face = { x: 0.4, y: 0.3, w: 0.2, h: 0.3 };
  for (let y = 4; y < 22; y++) for (let x = 12; x < 28; x++) b[(y * w + x) * 4 + 1] = 0;
  assert.equal(S.pasted(a, b, w, h, face), true);
  assert.equal(S.pasted(a, new Uint8Array(w * h * 4).fill(60), w, h, face), false);
  assert.equal(S.pasted(a, a, w, h, face), false);
});
test('kiyafet renkleri: ayni renk benzer, farkli renk benzemez', () => {
  const px = (r, g, b) => { const d = new Uint8Array(400); for (let i = 0; i < 100; i++) d.set([r, g, b, 255], i * 4); return S.colors(d, () => 1); };
  assert.ok(S.alike(px(200, 30, 30), px(120, 20, 18)) > 0.8);
  assert.ok(S.alike(px(200, 30, 30), px(30, 60, 200)) < 0.1);
});
test('kamera duruyorsa konusma ekranidir; ortadaki kisi kipirdasa da', () => {
  const w = 40, h = 24, a = new Uint8Array(w * h * 4), talk = new Uint8Array(w * h * 4);
  for (let y = 5; y < 20; y++) for (let x = 14; x < 26; x++) talk[(y * w + x) * 4 + 1] = 90;
  assert.equal(S.fixedCamera(a, talk, w, h), true);
  assert.equal(S.fixedCamera(a, new Uint8Array(w * h * 4).fill(25), w, h), false);
});
test('oyuncunun karakteri: birden cok karede gorunen kiyafet', () => {
  const v = (i) => { const a = new Float32Array(13); a[i] = 1; return a; };
  assert.equal(S.ownLook([v(0), v(0), v(5)]).length, 2);
  const own = S.judge([v(0), v(0), v(5)]);
  assert.equal(own(v(0)), true); assert.equal(own(v(5)), false); assert.equal(own(null), false);
  assert.equal(S.judge([v(0), v(5)])(v(0)), false);   // kareler tutmuyor: kimse kabul edilmez
  assert.equal(S.judge([v(0)])(v(0)), true);
  assert.equal(S.judge([])(v(7)), true);            // hic gorunmedi: herkes kabul
});

test('only the places where a real person was found stay in the mask', () => {
  const S = require('../js/subject.js'), w = 20, h = 10, grid = new Float32Array(w * h).fill(0);
  for (let y = 2; y < 8; y++) { for (let x = 1; x < 4; x++) grid[y * w + x] = 1; for (let x = 14; x < 19; x++) grid[y * w + x] = 1; }   // solda kisi, sagda kova
  const only = S.onlyPeople(grid, w, h, [{ x: 0.05, y: 0.2, w: 0.15, h: 0.6 }]), part = S.main(only, w, h, null);
  assert.ok(part.box.x1 < 0.3);
  assert.equal(S.main(S.onlyPeople(grid, w, h, [{ x: 0.45, y: 0.2, w: 0.1, h: 0.6 }]), w, h, null), null);
  assert.equal(S.bigPeople([{ h: 0.05 }, { h: 0.5 }]).length, 1);
  assert.equal(S.bigPeople(null).length, 0);
});
