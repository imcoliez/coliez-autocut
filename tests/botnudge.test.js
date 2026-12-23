const test = require('node:test'), assert = require('node:assert');
const N = require('../js/botnudge.js');
const now = 1800000000, vid = (days, views, name) => ({ baslik: name || 'x', t: now - days * 86400, izlenme: views });
test('the news of the day follows the numbers of the channel', () => {
  const old = Array.from({ length: 10 }, (_, i) => vid(5 + i, 100));
  assert.equal(N.news({ uzun: [vid(1, 200)].concat(old) }, now).key, 'good');
  assert.equal(N.news({ uzun: [vid(3, 20)].concat(old) }, now).key, 'weak');
  assert.equal(N.news({ uzun: [vid(1, 20)].concat(old) }, now).key, 'hello');   // daha yeni: erken yargi yok
  assert.equal(N.news({ uzun: [vid(9, 200)].concat(old) }, now).key, 'gap');
  assert.equal(N.news({ uzun: [] }, now), null);
  assert.equal(N.news(null, now), null);
});
test('a title with braces or dollar signs is written as it is', () => {
  assert.equal(N.put('"{V}" {N}', { V: '$& {N} 100$', N: 5 }), '"$& {N} 100$" 5');
});
test('every message has an English version', () => {
  const dict = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'i18n.js'), 'utf8');
  const all = Object.values(N.NEWS).concat(Object.values(N.DONE).flatMap((d) => d.t), Object.values(N.DO));
  assert.deepEqual(all.filter((t) => !dict.includes(JSON.stringify(t) + ':') && !dict.includes("'" + t + "':")), []);
});
