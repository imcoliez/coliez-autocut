const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/gamefind.js');
const at = (h, m, s) => new Date(2026, 11, 23, h, m, s || 0).getTime();
const LOG = `
[2026-12-23 19:51:14] Client version: 1797911173
[2026-12-23 20:05:24] AppID 3949040 adding PID 19412 as a tracked process ""C:\\x\\Ride.exe""
[2026-12-23 20:06:04] AppID 5335510 adding PID 20860 as a tracked process ""C:\\x\\MoonSweepers.exe""
[2026-12-23 20:06:35] AppID 3949040 no longer tracking PID 19412, exit code 0
[2026-12-23 20:06:35] Remove 3949040 from running list
[2026-12-23 20:11:19] Remove 5335510 from running list
[2026-12-23 20:14:54] AppID 5335510 adding PID 14360 as a tracked process ""C:\\x\\MoonSweepers.exe""
[2026-12-23 20:14:55] AppID 5335510 adding PID 24404 as a tracked process ""C:\\x\\UnityCrashHandler64.exe""
[2026-12-23 20:14:56] AppID 480 adding PID 14360 as a tracked process ""C:\\x\\MoonSweepers.exe""
[2026-12-23 22:19:07] Remove 480 from running list
[2026-12-23 22:19:08] Remove 5335510 from running list
`;
test('OBS adındaki saat başlangıç, dosyanın son yazılması bitiştir', () => {
  assert.deepStrictEqual(G.recordedAt('2026-12-23 20-23-13.mp4', { mtimeMs: at(20, 56) }), [at(20, 23, 13), at(20, 56)]);
  assert.deepStrictEqual(G.recordedAt('montaj.mp4', { mtimeMs: at(20, 56) }, 600), [at(20, 46), at(20, 56)]);
  // sonradan yeniden yazilmis dosya: saat adindan, uzunluk videodan
  assert.deepStrictEqual(G.recordedAt('Replay 2026.12.23 - 20.23.13.mp4', { mtimeMs: at(20, 23, 13) + 9e8 }, 100), [at(20, 23, 13), at(20, 24, 53)]);
  // ReLive: addaki saat kaydin bittigi andir
  assert.deepStrictEqual(G.recordedAt('Oyun_2026.12.23-20.23.13.mp4', { mtimeMs: at(20, 23, 14) }, 60), [at(20, 22, 13), at(20, 23, 13)]);
});
test('kayıt sırasında açık olan oyun bulunur, yardımcı programlar sayılmaz', () => {
  const s = G.sessions(LOG, at(23, 0));
  assert.strictEqual(G.during(s, [at(20, 23, 13), at(20, 56)]), '5335510');
  assert.ok(!s.some((x) => x.id === '480'));
});
test('kayıt sırasında hiçbir oyun açık değilse ad da yok', () => {
  assert.strictEqual(G.during(G.sessions(LOG, at(23, 0)), [at(22, 30), at(22, 50)]), '');
  assert.strictEqual(G.during(G.sessions('', 0), [0, 10]), '');
});
test('iki oyun birden açıksa emin olunmaz', () => {
  assert.strictEqual(G.during([{ id: '1', s: 0, e: 100 }, { id: '2', s: 10, e: 100 }], [0, 100]), '');
  assert.strictEqual(G.during([{ id: '1', s: 0, e: 100 }, { id: '2', s: 0, e: 10 }], [0, 100]), '1');
});
test('Steam çökerse açık kalan oyun son satırda biter; hâlâ açık oyun şu ana kadar sayılır', () => {
  const s = G.sessions('[2026-12-23 10:00:00] AppID 7 adding PID 1 as\n[2026-12-23 10:30:00] AppID 7 adding PID 2 as\n[2026-12-23 15:00:00] Client version: 1\n[2026-12-23 16:00:00] AppID 8 adding PID 3 as', at(17, 0));
  assert.deepStrictEqual(s, [{ id: '7', s: at(10, 0), e: at(10, 30) }, { id: '8', s: at(16, 0), e: at(17, 0) }]);
});
test('öneri yalnızca kaydın ardından oynanmış görünen oyundur', () => {
  const g = [{ id: '1', name: 'Eski', played: at(10, 0) }, { id: '2', name: 'Yeni', played: at(22, 0) }];
  assert.strictEqual(G.maybe(g, [at(20, 0), at(21, 0)]), 'Yeni');
  assert.strictEqual(G.maybe(g.slice(0, 1), [at(20, 0), at(21, 0)]), '');
});
test('Steam yardımcı programları oyun sayılmaz', () => {
  for (const n of ['OBS Studio', 'Lossless Scaling', 'Soundpad', 'VTube Studio']) assert.ok(G.isTool(n), n);
  for (const n of ['Moon Sweepers', 'Mount & Blade: Warband', 'PEAK']) assert.ok(!G.isTool(n), n);
});
