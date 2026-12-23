const test = require('node:test'), assert = require('node:assert');
const L = require('../js/mascotlife.js');
test('the mascot sleeps only when nobody touches the panel and no job runs', () => {
  assert.equal(L.mode(L.SLEEP_MS, 0, 0, false), 'uykuda');
  assert.equal(L.mode(L.SLEEP_MS * 5, 0, 0, true), '');
  assert.equal(L.mode(1000, 0, 0, false), '');
});
test('breaks follow each other and end by themselves', () => {
  L.BREAKS.forEach((b, i) => { assert.equal(L.mode(0, L.BREAK_EVERY + 1000, i, false), b); assert.ok(L.LASTS[b] > 0, b); });
  assert.equal(L.kind(L.BREAKS.length), L.BREAKS[0]);
  assert.ok(L.over(L.BREAK_EVERY + 10000, 0) && !L.over(L.BREAK_EVERY + 9000, 0));
});
test('he phones all the time, and no call comes back early', () => {
  assert.ok(L.BREAKS.filter((b) => b === 'telefon').length * 3 >= L.BREAKS.length);
  L.BREAKS.forEach((b, i) => assert.notEqual(b, L.BREAKS[(i + 1) % L.BREAKS.length]));
  let recent = []; const said = [];
  for (let n = 0; n < 200; n++) { const c = L.nextCall(recent, 33, (n * 0.377) % 1); recent = c.recent; assert.ok(c.i >= 0 && c.i < 33 && !said.slice(-22).includes(c.i)); said.push(c.i); }
  assert.equal(new Set(said).size, 33);
  assert.ok(L.nextCall([1, 'x', 99], 33, 0.9999).i < 33);
});
test('calls are real conversations: many lines, short bubbles, a proper goodbye', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../js/mascotlife.js'), 'utf8');
  const calls = src.match(/const CALLS = \[\n([\s\S]*?)\n  \]/)[1].split('\n').map((l) => l.match(/'[^']+'/g).map((x) => x.slice(1, -1)));
  assert.ok(calls.length >= 25);
  for (const c of calls) { assert.ok(c.length >= 5, c[0]); assert.ok(!c[c.length - 1].endsWith('...'), c[0]); c.forEach((l) => assert.ok(l.length <= 52, l)); }
  assert.ok(L.wait(3000, 'Ne demek ekmek bitti?') > L.wait(3000, 'Tamam.') && L.wait(3000, 'Tamam.') > 3000);
});
test('every line the mascot says has an English version', () => {
  const read = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'js', f), 'utf8'), dict = read('i18n.js');
  const lists = (read('mascotplay.js') + read('mascotlife.js')).match(/(?:\b[A-Z_]+ = |\b[a-z_]+: |\n    )\['[^\]]+\]/g).filter((l) => /[!?.]'/.test(l));
  const lines = lists.join(' ').match(/'[^']+'/g).map((x) => x.slice(1, -1));
  assert.ok(lines.length > 70, String(lines.length));
  assert.deepEqual(lines.filter((x) => !dict.includes(JSON.stringify(x) + ':')), []);
  assert.equal(new Set(lines).size, lines.length);
});
