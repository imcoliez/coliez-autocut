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

test('shorts cover: a sharp well-exposed frame beats a blurry or dark one', () => {
  const W = 40, H = 40;
  const img = (fn) => { const a = new Uint8ClampedArray(W * H * 4); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = fn(i, j); a.set([v, v * 0.8, v * 0.5, 255], (j * W + i) * 4); } return a; };
  const sharp = img((i, j) => ((i >> 1) + (j >> 1)) % 2 ? 210 : 60);
  const blurry = img(() => 130);
  const dark = img((i, j) => ((i >> 1) + (j >> 1)) % 2 ? 14 : 4);
  assert.ok(C.frameScore(sharp, W, H) > C.frameScore(blurry, W, H));
  assert.ok(C.frameScore(sharp, W, H) > C.frameScore(dark, W, H));
});

test('cover: a menu screen that does not move is penalised, moving gameplay is not', () => {
  const pic = (f) => { const a = new Uint8ClampedArray(400 * 4); for (let i = 0; i < 400; i++) a.fill(f(i), i * 4, i * 4 + 4); return a; };
  const menu = pic((i) => (i % 7) * 30);
  const p = C.stillPenalties([{ t: 1, data: menu }, { t: 2, data: menu }, { t: 10, data: pic((i) => i % 200) }, { t: 11, data: pic((i) => (i * 3 + 50) % 200) }, { t: 30, data: menu }]);
  assert.ok(p[0] > 0 && p[1] > 0);
  assert.deepEqual(p.slice(2), [0, 0, 0]);
  assert.ok(C.stillPenalties([{ t: 5, data: menu, probe: menu }])[0] > 0);
  assert.equal(C.stillPenalties([{ t: 5, data: menu, probe: pic((i) => i % 200) }])[0], 0);
});

test('shorts cover: text goes to the emptiest band, not over the busy subject', () => {
  const W = 20, H = 100;
  const a = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const busy = j < 50 && (i + j) % 2;          // ust yari (ilk iki bant) cok ayrintili
    const v = busy ? 230 : 90;
    a.set([v, v, v, 255], (j * W + i) * 4);
  }
  assert.equal(C.textSpot(a, W, H), 0.62);
});

test('shorts cover: saved cover info is validated and clamped', () => {
  assert.equal(C.readMeta(null), null);
  assert.equal(C.readMeta({ text: ['A'] }), null);
  const m = C.readMeta({ frame: 'k.jpg', text: ['POLİSTEN KAÇTIK'], size: 999, alts: [['A', 'B'], 'x'], tOff: { x: 5 } });
  assert.deepEqual(m.text, ['POLİSTEN KAÇTIK', '']);
  assert.equal(m.size, 160);
  assert.deepEqual(m.alts, [['A', 'B']]);
  assert.deepEqual(m.tOff, { x: 5, y: 0 });
});

test('shorts cover: cedilla on the first line widens the gap, plain text does not', () => {
  assert.equal(C.lineGap('ATLI', 'KALDI'), 0);
  assert.ok(C.lineGap('TEK BAŞINA', 'OK YEDİK') > C.lineGap('ATLI', 'GERİ'));
  assert.equal(C.lineGap('BAŞINA', ''), 0);
});

test('shorts cover: saved logo position and game come back, old files still open', () => {
  assert.deepEqual(C.readMeta({ frame: 'a.jpg', lOff: { x: 5, y: -3 }, game: 'GTA 5' }).lOff, { x: 5, y: -3 });
  const old = C.readMeta({ frame: 'a.jpg' });
  assert.deepEqual([old.lOff, old.game], [{ x: 0, y: 0 }, '']);
});

test('coverDir: finds the covers from the Shorts, video or root folder', () => {
  const fs = require('fs'), path = require('path'), root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'kd-'));
  const dir = require('../js/shortcover.js').coverDir, mk = (v, t) => { const d = path.join(root, v, 'Shorts'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'viral_1_50_kapak.json'), '{}'); fs.utimesSync(d, t, t); return d; };
  const old = mk('eski', 1000), last = mk('yeni', 2000);
  fs.mkdirSync(path.join(root, 'eski', 'Kapak'));
  assert.strictEqual(dir(fs, path, old), old);
  assert.strictEqual(dir(fs, path, path.join(root, 'eski')), old);
  assert.strictEqual(dir(fs, path, path.join(root, 'eski', 'Kapak')), old);
  assert.strictEqual(dir(fs, path, root), last);
  fs.rmSync(root, { recursive: true });
});
