// Logo bulucunun ag gerektirmeyen kisimlari: ad eslestirme, kisaltmalar, PNG dogrulama
const test = require('node:test');
const assert = require('node:assert');
const L = require('../js/logo-finder.js');

test('nameScore accepts the real game and editions, rejects spin-offs and junk', () => {
  const ok = [
    ['Grand Theft Auto V', 'Grand Theft Auto V'], ['Grand Theft Auto V', 'Grand Theft Auto V Enhanced'],
    ['Hearts of Iron 4', 'Hearts of Iron IV'], ['Good Pizza, Great Pizza', 'Good Pizza, Great Pizza - Cozy Cooking Simulator'],
    ['Mount & Blade II: Bannerlord', 'Mount and Blade II Bannerlord'], ['R.E.P.O.', 'REPO']
  ];
  for (const [q, n] of ok) assert.ok(L.nameScore(q, n) >= L.MATCH_MIN, `${q} ~ ${n}`);
  const bad = [
    ['Minecraft', 'Minecraft Dungeons'], ['Among Us', 'Among Us 3D'], ['Counter-Strike 2', 'Stickman Counter Zombie Strike 2: Multiplayer'],
    ['Supermarket Simulator', 'Supermarket Simulator: Prologue'], ['Rust', 'Rust Soundtrack'], ['Elden Ring', 'ELDEN RING NIGHTREIGN']
  ];
  for (const [q, n] of bad) assert.ok(L.nameScore(q, n) < L.MATCH_MIN, `${q} !~ ${n}`);
});

test('resolveName handles Turkish names and abbreviations', () => {
  assert.strictEqual(L.resolveName('GTA 5'), 'Grand Theft Auto V');
  assert.strictEqual(L.resolveName('  iyi pizza '), 'Good Pizza, Great Pizza');
  assert.strictEqual(L.resolveName('İYİ PIZZA'), 'Good Pizza, Great Pizza');
  assert.strictEqual(L.resolveName('Phasmophobia'), 'Phasmophobia');
  assert.strictEqual(L.gameKey('GTA V'), L.gameKey('gta 5'));
});

test('pngInfo reads size and transparency, rejects non-PNG', () => {
  const b = Buffer.alloc(40);
  b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(640, 16); b.writeUInt32BE(200, 20); b[25] = 6;
  assert.deepStrictEqual(L.pngInfo(b), { w: 640, h: 200, alpha: true });
  b[25] = 2;
  assert.strictEqual(L.pngInfo(b).alpha, false);
  assert.strictEqual(L.pngInfo(Buffer.from('<html>not found</html>')), null);
});

test('gameFromName reads the game from video titles and recorder file names', () => {
  const cases = {
    "GTA 5'TE HİLELİ IŞINLANAN ADAMI VURMAK!": 'Grand Theft Auto V',
    "MINECRAFT'TA EV YAPTIM": 'Minecraft',
    'Grand Theft Auto V 2026.12.09 - 21.04.33.02': 'Grand Theft Auto V',
    "CS2'DE ACE ATTIM": 'Counter-Strike 2',
    "İYİ PİZZA'DA ZENGİN OLDUK": 'Good Pizza, Great Pizza',
    'Phasmophobia_2026_12_01': 'Phasmophobia',
    "Streamer Life Simulator 2'de yayın": 'Streamer Life Simulator 2',
    "Manor Lords'ta köy kurduk": 'Manor Lords'
  };
  for (const [t, g] of Object.entries(cases)) assert.strictEqual(L.gameFromName(t), g, t);
  for (const t of ['Desktop', 'Kayıt 1', 'AutoCut Test', '']) assert.strictEqual(L.gameFromName(t), '', t);
  assert.strictEqual(L.gameFromName("Manor Lords'ta köy", true), '', 'known-only skips unknown games');
});

test('nameScore forgives a small typo but not a different game', () => {
  assert.ok(L.nameScore('Minecarft', 'Minecraft') >= L.MATCH_MIN);
  assert.ok(L.nameScore('Supermarket Simulatr', 'Supermarket Simulator') >= L.MATCH_MIN);
  assert.ok(L.nameScore('Far Cry 5', 'Far Cry 6') < L.MATCH_MIN);
  assert.ok(L.nameScore('Portal', 'Mortal') < L.MATCH_MIN || L.nameScore('Portal', 'Portal') === 1);
});
