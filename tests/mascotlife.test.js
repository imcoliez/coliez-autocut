const test = require('node:test'), assert = require('node:assert');
const L = require('../js/mascotlife.js');
test('the mascot sleeps only when nobody touches the panel and no job runs', () => {
  assert.equal(L.mode(L.SLEEP_MS, 0, 0, false), 'uykuda');
  assert.equal(L.mode(L.SLEEP_MS * 5, 0, 0, true), '');
  assert.equal(L.mode(1000, 0, 0, false), '');
});
test('breaks alternate between tea and stretching and end by themselves', () => {
  assert.equal(L.mode(0, L.BREAK_EVERY + 1000, 0, false), 'molada');
  assert.equal(L.mode(0, L.BREAK_EVERY + 1000, 1, false), 'gerinme');
  assert.equal(L.mode(0, L.BREAK_EVERY + 1000, 2, false), 'keyif');
  assert.ok(L.over(L.BREAK_EVERY + 10000, 0) && !L.over(L.BREAK_EVERY + 9000, 0));
});
test('every line the mascot says has an English version', () => {
  const read = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'js', f), 'utf8'), dict = read('i18n.js');
  const lists = (read('mascotplay.js') + read('mascotlife.js')).match(/(?:\b[A-Z_]+ = |\b[a-z_]+: )\['[^\]]+\]/g).filter((l) => /[!?.]'/.test(l));
  const lines = lists.join(' ').match(/'[^']+'/g).map((x) => x.slice(1, -1));
  assert.ok(lines.length > 70, String(lines.length));
  assert.deepEqual(lines.filter((x) => !dict.includes(JSON.stringify(x) + ':')), []);
  assert.equal(new Set(lines).size, lines.length);
});
