// Kanal istatistikleri: buyume, ortalamalar ve oyun gruplari
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/chstats.js');
const DAY = 86400, NOW = 1000 * DAY;

test('growth compares with the record at least a week old, else the oldest', () => {
  const h = [['2026-12-01', 90], ['2026-12-10', 100], ['2026-12-18', 110], ['2026-12-20', 115]].map(([g, a]) => ({ g, abone: a, izlenme: a * 10 }));
  assert.deepEqual(C.growth(h), { days: 10, subs: 15, views: 150 });
  assert.deepEqual(C.growth(h.slice(2)), { days: 2, subs: 5, views: 50 });
  assert.equal(C.growth(h.slice(0, 1)), null);
  assert.equal(C.growth(undefined), null);
});

test('summary leaves the newest video out of its own average', () => {
  const v = (i, n) => ({ id: 'v' + i, baslik: i % 2 ? 'GTA 5 x' : 'PUBG y', t: NOW - i * 10 * DAY, izlenme: n });
  const s = C.summary({ uzun: [v(0, 500), v(1, 100), v(2, 200), v(3, 300), v(4, null)], shorts: [] }, NOW, (t) => t.split(' ')[0]);
  assert.deepEqual([s.last.id, s.avgLong, s.month, s.lastShort], ['v0', 200, 3, null]);
  assert.deepEqual(s.top.map((x) => x.izlenme), [500, 300, 200, 100]);
  assert.deepEqual(s.games, [{ game: 'PUBG', n: 2, avg: 350, best: 'v0' }, { game: 'GTA', n: 2, avg: 200, best: 'v3' }]);
});

test('an empty channel does not break the screen', () => {
  const s = C.summary({}, NOW, () => '');
  assert.deepEqual([s.last, s.month, s.avgLong, s.games.length, s.growth], [null, 0, 0, 0, null]);
});

test('numbers of the previous channel are never used for another or no channel', () => {
  const d = { id: 'UC1' };
  assert.equal(C.ofChannel(d, { id: 'UC1' }), d);
  assert.equal(C.ofChannel(d, { id: 'UC2' }), null);
  assert.equal(C.ofChannel(d, null), null);
});
