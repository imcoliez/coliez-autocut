'use strict';
// En iyi anlar listesi: oyun adi duzeltilince yanlis adla yazilmis liste yeniden kullanilmaz, ayni adla model bir kez calisir
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '../js/moments.js'), 'utf8');

test('moments are made again only when they were written for another game', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anlar_')), games = [];
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const P = { llama: () => 'l', llm: () => 'm', mainPy: () => 'p', script: (x) => x };
  const win = { ACF: { T: (x) => x, log() {}, outDir: () => dir }, ACTOOLS: { momentLines: () => [{ s: 0, e: 2 }, { s: 3, e: 5 }, { s: 6, e: 8 }] },
    ACSTUDIO: { P, run: async (py, a) => { games.push(JSON.parse(fs.readFileSync(a[2], 'utf8')).game); fs.writeFileSync(a[4], JSON.stringify({ items: [{ ilk: 0, vurus: 1, son: 2, puan: 90, olay: 'o', tur: 't' }] })); } } };
  const sb = { window: win, document: { getElementById: () => null }, require };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const find = (game) => win.ACMOMENTS.find({ words: [{ s: 0, e: 1, text: 'bir' }], clips: [{ media: 'v', start: 0, end: 20, inPoint: 0 }], game });
  await find('Warband'); await find('Warband');
  assert.deepStrictEqual(games, ['Warband']);
  await find('Moon Sweepers');
  assert.deepStrictEqual(games, ['Warband', 'Moon Sweepers']);
  await find('');
  await find('Moon Sweepers');   // adsiz liste kimseyi yanlis anlatmaz: yeniden kullanilir
  assert.deepStrictEqual(games, ['Warband', 'Moon Sweepers', '']);
});
test('a crash of the text model is remembered as failed until a search works again', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anlar_'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let crash = true;
  const win = { ACF: { T: (x) => x, log() {}, outDir: () => dir }, ACTOOLS: { momentLines: () => [{ s: 0, e: 2 }] },
    ACSTUDIO: { P: { llama: () => 'l', llm: () => 'm', mainPy: () => 'p', script: (x) => x }, run: async (py, a) => { if (crash) throw new Error('çöktü'); fs.writeFileSync(a[4], JSON.stringify({ items: [{ ilk: 0, vurus: 0, son: 0, puan: 90, olay: 'o', tur: 't' }] })); } } };
  const sb = { window: win, document: { getElementById: () => null }, require };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const find = () => win.ACMOMENTS.find({ words: [{ s: 0, e: 1, text: 'bir' }], clips: [{ media: 'v', start: 0, end: 20, inPoint: 0 }], game: '' });
  assert.strictEqual(await find(), null);
  assert.strictEqual(win.ACMOMENTS.failed(), true);
  crash = false;
  assert.strictEqual((await find()).length, 1);
  assert.strictEqual(win.ACMOMENTS.failed(), false);
});
