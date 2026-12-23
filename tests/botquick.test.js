const test = require('node:test'), assert = require('node:assert/strict'), Q = require('../js/botquick.js');
test('greetings and thanks are answered at once, in the language they were written in', () => {
  for (const q of ['selam', 'Selam naber?', 'selam aga', 'naber', 'NASILSIN', 'günaydın', 'iyi geceler', 'sağ ol', 'canım sıkıldı komik bi şey söyle', 'fıkra anlat', 'beni güldür', 'teşekkürler aga', 'eyvallah']) assert.ok(Q.reply(q, 'tr', 0.3), q);
  for (const q of ['hi', 'Hello!', 'thank you', 'good night']) assert.match(Q.reply(q, 'en', 0.3), /^[\x20-\x7e]+$/, q);
});
test('anything with a real question or request goes to the model', () => {
  for (const q of ['', 'selam 10 kapak yap', 'naber warband oynadın mı', 'teşekkürler ama yanlış yazdın', 'premiere çöktü', 'canım sıkıldı', 'komik bir başlık yaz', 'hi make 5 shorts', 'sa bu video kaç dakika']) assert.equal(Q.reply(q, 'tr', 0), '', q);
});
test('the same reply never comes twice in a row, no line insults or swears', () => {
  let old = '';
  for (let i = 0; i < 60; i++) { const r = Q.reply('selam', 'tr', (i * 0.37) % 1); assert.notEqual(r, old); old = r; }
  for (const s of Q.SETS) for (const [a, b] of s.say) { assert.ok(a && b); assert.ok(!/salak|aptal|gerizekal|\p{Extended_Pictographic}/iu.test(a), a); }
});
