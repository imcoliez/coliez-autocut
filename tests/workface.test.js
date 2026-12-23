const test = require('node:test'), assert = require('node:assert/strict'), W = require('../js/workface.js');
test('the job window names what Chat Coliez is doing right now', () => {
  for (const [step, title, want] of [['Başlık ve açıklama yazılıyor', 'Açıklama ve etiketler', 'yazıyor'], ['Yazı modeli yükleniyor', '', 'hazırlanıyor'], ['Kare alınıyor 3/10', 'Kapaklar hazırlanıyor', 'kapak çiziyor'], ['yazıya dökülüyor', '', 'dinliyor'], ['', 'Kesim yapılıyor', 'kesiyor'], ['', '', 'çalışıyor']])
    assert.equal(W.head(step, title), 'Chat Coliez ' + want, step);
  assert.equal(W.head('Writing title and description', ''), 'Chat Coliez yazıyor');
});
test('every kind of work has its own lines in both languages', () => {
  for (const w of W.WORK) { assert.ok(w[3].length >= 3, w[0]); for (const [tr, en] of w[3]) { assert.ok(en && tr.length < 60, tr); assert.equal(W.EN[tr], en); assert.ok(!/\p{Extended_Pictographic}/u.test(tr)); } }
  assert.ok(W.lines('Başlık yazılıyor').length > 4);
});
