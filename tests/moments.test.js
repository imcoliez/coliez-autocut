// node --test tests/moments.test.js
const test = require('node:test');
const assert = require('node:assert');
const X = require('../js/tools-core.js');
const mk = (t0, texts, step = 0.4) => texts.map((text, i) => ({ s: t0 + i * step, e: t0 + i * step + step - 0.05, text }));

test('momentLines: splits on silence and sentence end, keeps every word', () => {
  const ws = mk(0, ['Selam', 'arkadaşlar', 'bugün.', 'Yeni', 'cümle']).concat(mk(10, ['uzak', 'laf']));
  const l = X.momentLines(ws, () => 0.5);
  assert.deepStrictEqual(l.map((x) => x.t), ['Selam arkadaşlar bugün.', 'Yeni cümle', 'uzak laf']);
  assert.strictEqual(l[0].loud, 0.5);
});
test('momentRange: short event gains context, long event keeps its punch line', () => {
  const a = X.momentRange({ s: 100, hit: 104, hitEnd: 106, e: 108 }, 30, 600);
  assert.ok(a.s < 100 && a.e >= 108 && a.e - a.s >= 17.9);
  const b = X.momentRange({ s: 100, hit: 150, hitEnd: 154, e: 170 }, 20, 600);
  assert.ok(b.s <= 150 && b.e >= 154 && b.e - b.s <= 26);
  const c = X.momentRange({ s: 1, hit: 2, hitEnd: 3, e: 4 }, 30, 10);
  assert.ok(c.s >= 0 && c.e <= 10);
  const d = X.momentRange({ s: 596, hit: 597, hitEnd: 599, e: 600 }, 30, 600);   // videonun son saniyeleri
  assert.ok(d.e === 600 && d.e - d.s >= 17.9);
});
test('teaserCut: contains the punch line start, brings the setup and stays within the limits', () => {
  const ws = mk(50, ['Şu', 'adama', 'bak.']).concat(mk(52, ['Atımı', 'durdurdu', 'ya!']), mk(70, ['sonra']));
  const r = X.teaserCut(ws, { s: 50, hit: 52, hitEnd: 53.2, e: 54 }, { min: 3.5, max: 8, total: 300 });
  assert.ok(r.s <= 50 && r.e >= 53.2 && r.e - r.s <= 8.01 && r.e - r.s >= 3.49, JSON.stringify(r));
});
test('hookFirst: best moment opens, the rest stay in order', () => {
  assert.deepStrictEqual(X.hookFirst([{ s: 1, score: 50 }, { s: 2, score: 60 }, { s: 3, score: 90 }]).map((x) => x.s), [3, 1, 2]);
});
test('teaserPicks: drops weak fillers and the ending', () => {
  const it = [{ s: 100, e: 106, score: 90 }, { s: 200, e: 206, score: 80 }, { s: 300, e: 306, score: 20 }, { s: 590, e: 596, score: 99 }];
  assert.deepStrictEqual(X.teaserPicks(it, { target: 30, until: 550, floor: 50 }).map((x) => x.s), [100, 200]);
});
