const test = require('node:test');
const assert = require('node:assert');
const { applyFixes, pickByAudio, lineTexts } = require('../js/subcheck.js');
const seg = (...ws) => ({ s: 0, e: 9, words: ws.map((w, i) => ({ s: i, e: i + 0.5, w, p: 0.5 })) });

test('replaces a word without touching its time', () => {
  const r = applyFixes([seg('bir', 'kırgız', 'aldım')], [{ seg: 0, k: 1, n: 1, to: 'kılıç' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['bir', 'kılıç', 'aldım']);
  assert.deepStrictEqual([r[0].words[1].s, r[0].words[1].e], [1, 1.5]);
});
test('joined words keep the last end time, the rest stay', () => {
  const r = applyFixes([seg('hoş', 'gel', 'diniz', 'arkadaşlar')], [{ seg: 0, k: 1, n: 2, to: 'geldiniz' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['hoş', 'geldiniz', 'arkadaşlar']);
  assert.strictEqual(r[0].words[1].e, 2.5);
});
test('a fix outside the line is ignored and the input is not changed', () => {
  const src = [seg('tek')];
  const r = applyFixes(src, [{ seg: 0, k: 0, n: 3, to: 'x' }, { seg: 5, k: 0, n: 1, to: 'y' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['tek']);
  assert.strictEqual(src[0].words[0].w, 'tek');
});

test('the audio decides: unfitting ideas are dropped, best one wins a place', () => {
  const f = (k, to, fark) => ({ seg: 0, k, n: 1, to, fark });
  const list = [f(1, 'zırhı', 0.2), f(1, 'zorlu', 0.4), f(3, 'dodo', 0.6), f(4, 'navi', 0.4)];
  const got = pickByAudio(list, [[-8, -12.8], [-8, -10.5], [-4, -32], [-18, -22.7]]);
  assert.deepStrictEqual(got.map((x) => x.to), ['zorlu']);
  assert.deepStrictEqual(pickByAudio(list.slice(0, 1), [[-8, -12.8]]).map((x) => x.to), ['zırhı']);
  assert.deepStrictEqual(pickByAudio(list, []), []);
});
test('lineTexts gives the line with and without the fix', () => {
  assert.deepStrictEqual(lineTexts(seg('bir', 'tü', 'gördüm'), { k: 1, n: 2, to: 'tükürdüm' }), ['bir tü gördüm', 'bir tükürdüm']);
});
