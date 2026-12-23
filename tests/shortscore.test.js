'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/shortscore.js'), R = require('../js/remind.js');
const vs = { parts: { hook: 25, energy: 10, react: 10, pace: 15, flow: 10, length: 10 }, good: [], bad: [{ t: 'Sesi sakin' }] };

test('bars: AI notes give clarity, peak and shareability; every value stays in 0..100', () => {
  const b = C.bars({ vs, notes: { ilgi: 8, net: 7, vurus: 9, paylas: 6 } });
  assert.deepStrictEqual(b.map((x) => [x.name, x.value]), [['Kanca', 80], ['Anlaşılırlık', 70], ['Doruk', 90], ['Paylaşılma', 60], ['Enerji', 50], ['Tempo', 100]]);
  for (const x of C.bars({ vs: { parts: { hook: 99 } }, notes: { ilgi: 99 } })) assert.ok(x.value >= 0 && x.value <= 100);
});
test('bars: without the AI only measured parts are shown', () => {
  assert.deepStrictEqual(C.bars({ vs }).map((x) => x.name), ['Kanca', 'Enerji', 'Tempo']);
  assert.ok(C.bars({ vs, notes: { ilgi: 5, net: 5, vurus: 5 } }).every((x) => x.name !== 'Paylaşılma'));
});
test('tip: AI advice first, otherwise a fix for the first known weakness', () => {
  assert.strictEqual(C.fixOf({ vs, tip: 'X' }), 'X');
  assert.strictEqual(C.fixOf({ vs }), C.FIXES['Sesi sakin']);
  assert.strictEqual(C.fixOf({ vs: { bad: [] } }), '');
});
test('opening: first sentence inside the clip, long speech is shortened', () => {
  const w = (t, s) => ({ text: t, s, e: s + 0.5 });
  assert.strictEqual(C.opening([w('önce', 0), w('Kaleyi', 5), w('ele', 6), w('geçirdik!', 7), w('sonra', 8)], 5, 20), 'Kaleyi ele geçirdik!');
  assert.match(C.opening(Array.from({ length: 60 }, (_, i) => w('kelime', i)), 0, 60), /\.\.\.$/);
  assert.strictEqual(C.opening([], 0, 5), '');
});
test('reminder: disappears only when both a Short and a saved cover exist', () => {
  assert.strictEqual(R.plan({ shorts: ['a.mp4'], covers: ['kapak_3.png'] }, false), null);
  const none = R.plan({ shorts: ['a.tmp.mp4'], covers: ['_kare_1.jpg'] }, false);
  assert.ok(none.shorts && none.cover && !none.pick);
  const drafts = R.plan({ shorts: ['a.mp4'], covers: [] }, true);
  assert.ok(!drafts.shorts && drafts.cover && drafts.pick);
  assert.ok(!R.plan({ shorts: [], covers: ['kapak_1.jpg'] }, true).cover);
});
