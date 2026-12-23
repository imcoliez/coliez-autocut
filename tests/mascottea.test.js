const test = require('node:test'), assert = require('node:assert/strict'), T = require('../js/mascottea.js'), Q = require('../js/botquick.js'), L = require('../js/mascotlife.js');
test('the desk fills with glasses and butts but never overflows', () => {
  const n = (s, re) => (s.match(re) || []).length;
  assert.equal(n(T.desk(0, 0), /translate/g), 0); assert.equal(n(T.desk(3, 2), /translate/g), 3); assert.equal(n(T.desk(99, 99), /translate/g), 5);
  assert.ok(!/undefined|NaN/.test(T.desk(99, 99)));
});
test('tea and smoke fill half of the breaks, and tea talk is answered at once', () => {
  const b = L.BREAKS.filter((x) => !['telefon', 'olay'].includes(x));
  assert.ok(b.filter((x) => ['molada', 'keyif'].includes(x)).length * 2 >= b.length);
  for (const q of ['çay içer misin', 'sigara içiyor musun', 'çay var mı', 'aga çay molası']) assert.ok(Q.reply(q, 'tr', 0), q);
  assert.equal(Q.reply('çay nasıl demlenir', 'tr', 0), '');
});
