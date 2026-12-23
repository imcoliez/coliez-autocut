// Kapak yazi motorunun saf parcalari: stil secimi, rastgelelik, renkler ve yerlesim
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/titlefx.js');

// Sahte olcum: her harf boyun yarisi genisliginde
const measure = (t, size) => ({ left: 0, right: t.length * size * 0.5, asc: size * 0.95, desc: /[ŞÇ]/.test(t) ? size * 0.2 : 0 });
const BOX = { x: 0, y: 0, w: 900, h: 400 };
const fit = (lines, extra) => T.fitLayout(lines, measure, Object.assign({}, BOX, extra));
const inside = (block, o) => { const b = T.bounds(block, o || {}); return b.w <= BOX.w + 0.5 && b.h <= BOX.h + 0.5; };

test('same seed gives the same sequence, another seed a different one', () => {
  const take = (seed) => { const r = T.rng(seed); return [r(), r(), r()]; };
  assert.deepEqual(take(7), take(7));
  assert.notDeepEqual(take(7), take(8));
  assert.ok(take('x').every((v) => v >= 0 && v < 1));
});

test('shade mixes towards white or black', () => {
  assert.equal(T.shade('#808080', 1), '#FFFFFF');
  assert.equal(T.shade('#808080', -1), '#000000');
});

test('empty lines are safe', () => {
  assert.equal(fit(['', '']), null);
  assert.equal(fit(undefined), null);
  assert.equal(fit([null, '   ']), null);
  const one = fit(['', 'İHANET']);
  assert.equal(one.rows.length, 1);
  assert.equal(one.rows[0].slot, 1);
});

test('the block stays inside the box, including tilt, skew and outline', () => {
  for (const lines of [['TEK CAN', 'KALDI'], ['9 KİŞİ', '90 KİŞİYE KARŞI'], ['İHANET'], ['A'.repeat(60), 'B']]) {
    for (const o of [{}, { tilt: 0.2, skew: -0.2, persp: 0.3 }, { stroke: 2, align: 'left', dirX: -0.6 }]) assert.ok(inside(fit(lines, o), o), lines.join('/'));
  }
});

test('lines never overlap, even with cedillas, and line 2 may be bigger but not unbounded', () => {
  const b = fit(['GÜÇLÜ ÇIĞLIK', 'İÇİN']);
  const [a, c] = b.rows;
  assert.ok(c.base - c.asc > a.base + a.desc);
  assert.ok(c.size > a.size && c.size <= a.size * 1.56);
  const long = fit(['9 KİŞİ', '90 KİŞİYE KARŞI']).rows;
  assert.ok(long[0].size <= long[1].size * 1.21);
});

test('scale multiplies the fitted size', () => {
  const a = fit(['KALDI']).size, b = fit(['KALDI'], { scale: 0.5 }).size;
  assert.ok(Math.abs(b - a / 2) < 0.01);
});

test('align places the shorter line inside the block', () => {
  const at = (align) => fit(['AB', 'ABCDEFGH'], { align }).rows[0];
  assert.equal(at('left').x, 0);
  const r = fit(['AB', 'ABCDEFGH'], { align: 'right' });
  assert.ok(Math.abs(r.rows[0].x + r.rows[0].width - r.width) < 0.01);
});
