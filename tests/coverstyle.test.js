// Kapak tarzi: secimlerin kaydi, sonraki kapaklara dagitilmasi, bozuk kayda dayaniklilik
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/coverstyle.js');
const { MATERIALS } = require('../js/scenetext.js');

const pick = (v, look, fx, spot) => ({ v, look, fx, ...(spot === undefined ? {} : { spot }) });
const styles = (list) => list.map((p) => p.look + '|' + p.fx);
const count = (list, key) => styles(list).filter((k) => k === key).length;

test('parse survives broken storage and drops unknown styles', () => {
  for (const t of ['', null, undefined, '{bozuk', 'null', '5', '{}', '"x"', '[null,3,"a",{}]']) assert.deepEqual(C.parse(t), []);
  const good = pick('a', 'gece', 'buz');
  assert.deepEqual(C.parse(JSON.stringify([good, pick('b', 'eskitarz', 'buz'), pick('c', 'gece', 'yokboyle')])), [good]);
  assert.equal(C.parse(JSON.stringify(Array.from({ length: 80 }, (_, i) => pick('v' + i, 'gece', 'buz')))).length, 30);
});

test('record keeps only the last pick of a video and never changes the old list', () => {
  const a = C.record([], 'v1', { look: 'gece', fx: 'buz' }), frozen = JSON.stringify(a);
  const b = C.record(C.record(a, 'v2', { look: 'film', fx: 'kan' }), 'v1', { look: 'destan', fx: 'altin', spot: 2 });
  assert.equal(JSON.stringify(a), frozen);
  assert.deepEqual(b, [pick('v2', 'film', 'kan'), pick('v1', 'destan', 'altin', 2)]);
});

test('record ignores unknown styles and an automatic spot, and stays bounded', () => {
  assert.deepEqual(C.record([], 'v', { look: 'olmaz', fx: 'buz' }), []);
  assert.deepEqual(C.record([], 'v', { look: 'gece', fx: 'olmaz' }), []);
  for (const spot of [-1, undefined, null, 1.5, '2']) assert.ok(!('spot' in C.record([], 'v', { look: 'gece', fx: 'buz', spot })[0]));
  assert.equal(C.record([], 'v', { look: C.RAW, fx: 'buz' })[0].look, C.RAW);
  let p = [];
  for (let i = 0; i < 50; i++) p = C.record(p, 'v' + i, { look: 'gece', fx: 'buz' });
  assert.equal(p.length, 30);
  assert.equal(p[29].v, 'v49');
});

test('without any pick the covers are all different', () => {
  const p = C.plan(10, []);
  assert.equal(new Set(styles(p)).size, 10);
  assert.ok(new Set(p.map((x) => x.look)).size >= 5 && p.every((x) => x.spot === -1 && C.okLook(x.look) && C.okFx(x.fx)));
});

test('after one pick all ten covers use that style', () => {
  const p = C.plan(10, C.record([], 'v', { look: 'film', fx: 'neon', spot: 3 }));
  assert.equal(count(p, 'film|neon'), 10);
  assert.ok(p.every((x) => x.spot === 3));
});

test('two styles are shared by weight and nothing else appears', () => {
  const p = C.plan(10, [pick('a', 'film', 'neon'), pick('b', 'gece', 'buz'), pick('c', 'gece', 'buz')]);
  const film = count(p, 'film|neon'), gece = count(p, 'gece|buz');
  assert.equal(film + gece, 10);
  assert.ok(gece > film && film >= 1);
  const even = C.plan(10, [pick('a', 'film', 'neon'), pick('b', 'gece', 'buz')]);
  assert.ok(count(even, 'gece|buz') >= 5 && count(even, 'film|neon') >= 4);
});

test('a style left behind long ago fades out', () => {
  const p = [pick('eski', 'film', 'neon')].concat(Array.from({ length: 12 }, (_, i) => pick('v' + i, 'gece', 'buz')));
  assert.equal(count(C.plan(10, p), 'gece|buz'), 10);
});

test('plan always returns exactly n valid covers', () => {
  const looks = C.LOOKS.map((x) => x[0]).concat(C.RAW), fxs = C.FXS.map((x) => x[0]);
  for (let k = 0; k <= 30; k++) {
    const picks = Array.from({ length: k }, (_, i) => pick('v' + i, looks[(i * 5) % looks.length], fxs[(i * 3 + k) % fxs.length]));
    for (let n = 0; n <= 25; n++) {
      const p = C.plan(n, picks);
      assert.equal(p.length, n, `${k} secim, ${n} kapak`);
      assert.ok(p.every((x) => C.okLook(x.look) && C.okFx(x.fx)));
    }
  }
});

test('the text place is copied only when the last three picks agree', () => {
  const a = pick('a', 'gece', 'buz', 2), b = pick('b', 'gece', 'buz', 2);
  assert.equal(C.plan(1, [pick('x', 'gece', 'buz', 5), a, b, pick('c', 'gece', 'buz', 2)])[0].spot, 2);
  assert.equal(C.plan(1, [a, b, pick('c', 'gece', 'buz', 1)])[0].spot, -1);
  assert.equal(C.plan(1, [a, b, pick('c', 'gece', 'buz')])[0].spot, -1);
  assert.equal(C.plan(1, [pick('c', 'gece', 'buz')])[0].spot, -1);
});

test('shares add up to one, biggest first', () => {
  const s = C.shares([pick('a', 'film', 'neon'), pick('b', 'gece', 'buz'), pick('c', 'gece', 'kan')], (p) => p.look);
  assert.equal(s[0].key, 'gece');
  assert.ok(Math.abs(s.reduce((a, x) => a + x.share, 0) - 1) < 1e-9);
});

test('momentCount never asks for more moments than covers', () => {
  assert.deepEqual([1, 3, 5, 6, 10].map(C.momentCount), [1, 3, 5, 5, 6]);
  for (let n = 1; n <= 40; n++) { const m = C.momentCount(n); assert.ok(Number.isInteger(m) && m >= 1 && m <= n); }
});

test('summary names the favourite style', () => {
  assert.equal(C.summary([]), null);
  assert.deepEqual(C.summary([pick('a', 'film', 'neon'), pick('b', 'gece', 'buz'), pick('c', 'gece', 'buz')]), { look: 'gece', fx: 'buz', n: 3 });
});

test('every text style has a material and every look has a name and a crop', () => {
  for (const [id] of C.FXS) assert.ok(MATERIALS[id], id);
  for (const [id] of C.LOOKS) { assert.notEqual(C.nameOf(C.LOOKS, id), id); assert.ok(C.zoomOf(id) >= 1); }
  assert.equal(C.nameOf(C.LOOKS, 'yok'), 'yok');
});

test('coverstyle: the plain video frame never becomes a learnt style, every suggestion is drawn', () => {
  const raw = { video: 'a', look: C.RAW, fx: 'altin' }, look = C.LOOKS[0][0];
  assert.ok(C.plan(10, [raw, raw, raw]).every((p) => p.look !== C.RAW));
  assert.ok(C.plan(10, [raw, { video: 'b', look, fx: 'altin' }, raw]).every((p) => p.look === look));
  assert.equal(C.summary([raw]), null);
});

test('a style picked in one game never spreads to another game', () => {
  const p = C.record([], 'v1', { look: 'destan', fx: 'kan', game: 'Mount & Blade: Warband' });
  assert.equal(count(C.plan(10, p, 'mount & blade: warband '), 'destan|kan'), 10);
  for (const game of ['Moon Sweepers', '']) assert.equal(new Set(styles(C.plan(10, p, game))).size, 10, game);
  assert.equal(C.summary(p, 'Moon Sweepers'), null);
});
