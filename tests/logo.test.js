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
  for (const t of ['Desktop', 'Ekran Kaydı', 'Screen Recording', 'bandicam', 'Google Chrome', 'Discord', 'Kayıt 1', 'AutoCut Test', '']) assert.strictEqual(L.gameFromName(t), '', t);
  assert.strictEqual(L.gameFromName("Manor Lords'ta köy", true), '', 'known-only skips unknown games');
});

test('nameScore forgives a small typo but not a different game', () => {
  assert.ok(L.nameScore('Minecarft', 'Minecraft') >= L.MATCH_MIN);
  assert.ok(L.nameScore('Supermarket Simulatr', 'Supermarket Simulator') >= L.MATCH_MIN);
  assert.ok(L.nameScore('Far Cry 5', 'Far Cry 6') < L.MATCH_MIN);
  assert.ok(L.nameScore('Portal', 'Mortal') < L.MATCH_MIN || L.nameScore('Portal', 'Portal') === 1);
});

// ---------- "bunu mu demek istediniz" ----------
const EXAMPLES = {
  mincraft: 'Minecraft', gta5: 'Grand Theft Auto V', 'gta bes': 'Grand Theft Auto V', 'GTA BEŞ': 'Grand Theft Auto V',
  warband: 'Mount & Blade: Warband', 'mount blade': 'Mount & Blade: Warband', 'cs 2': 'Counter-Strike 2', pubg: 'PUBG: BATTLEGROUNDS',
  valorantt: 'VALORANT', fortnayt: 'Fortnite', zomboid: 'Project Zomboid', 'euro truck': 'Euro Truck Simulator 2', roblks: 'Roblox',
  banerlord: 'Mount & Blade II: Bannerlord', 'phasmofobia': 'Phasmophobia', 'stardew': 'Stardew Valley', rocketleague: 'Rocket League',
  'market simülatörü': 'Supermarket Simulator', 'red ded redemption 2': 'Red Dead Redemption 2', 'supermarket sim': 'Supermarket Simulator'
};

test('suggest returns the intended game first for misspelled, short and Turkish-ised names', () => {
  for (const [q, want] of Object.entries(EXAMPLES)) {
    const got = L.suggest(q);
    assert.strictEqual(got[0] && got[0].name, want, `${q} -> ${JSON.stringify(got.slice(0, 3))}`);
    assert.ok(got[0].score >= L.SUGGEST_MIN && got[0].score <= 1, q);
  }
});

test('suggest stays silent for correct names and weak matches', () => {
  const none = ['Minecraft', 'minecraft', 'VALORANT', 'Counter Strike 2', 'Grand Theft Auto 5', 'Euro Truck Simulator 2', 'R.E.P.O.', 'Rust',
    'PUBG: Battlegrounds', 'Far Cry 5', '', 'a', 'xq', 'simulator', 'oyun', 'the', 'qwertyuiop', 'Far Cry 9', 'dust'];
  for (const q of none) assert.deepStrictEqual(L.suggest(q), [], q);
});

test('suggest ranks by score, never repeats a name and honours max', () => {
  const got = L.suggest('mount blade');
  assert.ok(got.some((x) => x.name === 'Mount & Blade II: Bannerlord'));
  assert.deepStrictEqual(got.map((x) => x.score), got.map((x) => x.score).slice().sort((a, b) => b - a));
  assert.strictEqual(new Set(got.map((x) => x.name)).size, got.length);
  assert.strictEqual(L.suggest('mount blade', 1).length, 1);
  assert.ok(!L.suggest('far cry').some((x) => !/^Far Cry/.test(x.name)));
});

// Ag taklidi: route(url) -> { status, body } ya da null (baglanti hatasi)
const https = require('https');
const { EventEmitter } = require('events');
async function withNet(route, fn) {
  const real = https.get, urls = [];
  https.get = (url, opts, cb) => {
    urls.push(String(url));
    const req = new EventEmitter();
    req.destroy = (e) => req.emit('error', e || new Error('kapandi'));
    process.nextTick(() => {
      const r = route(String(url));
      if (!r) return req.emit('error', new Error('ENOTFOUND'));
      const res = new EventEmitter();
      res.statusCode = r.status || 200; res.headers = r.headers || {}; res.resume = () => {};
      cb(res);
      res.emit('data', Buffer.from(typeof r.body === 'string' ? r.body : JSON.stringify(r.body || {})));
      res.emit('end');
    });
    return req;
  };
  try { return await fn(urls); } finally { https.get = real; }
}
const steam = (...names) => ({ body: { items: names.map((name, i) => ({ type: 'app', id: i + 1, name })) } });

test('suggestGames works offline', () => withNet(() => null, async () => {
  assert.strictEqual((await L.suggestGames('mincraft'))[0], 'Minecraft');
  assert.deepStrictEqual(await L.suggestGames('Minecraft'), []);
}));

test('suggestGames adds good online names, drops weak and junk ones, survives a broken source', () => withNet(
  (u) => (u.includes('storesearch') ? steam('Manor Lords™', 'Manor Lords Soundtrack', 'Lord of the Manor Tycoon') : { status: 500, body: 'x' }),
  async () => assert.deepStrictEqual(await L.suggestGames('manor lors'), ['Manor Lords'])));

test('suggestGames says nothing when an online source knows the typed name', () => withNet(
  (u) => (u.includes('storesearch') ? steam('Dome Keeper', 'Dome Keeper 2') : { body: {} }),
  async () => assert.deepStrictEqual(await L.suggestGames('Dome Keeper'), [])));

test('suggestGames remembers online names for offline use and only sends the game name', async () => {
  await withNet((u) => (u.includes('storesearch') ? steam('Ostriv') : { body: 'bozuk' }),
    async () => assert.deepStrictEqual(await L.suggestGames('ostrv'), ['Ostriv']));
  await withNet(() => null, async (urls) => {
    assert.deepStrictEqual(await L.suggestGames('ostrv'), ['Ostriv']);
    for (const u of urls) assert.ok(/^https:\/\/(store\.steampowered\.com|www\.wikidata\.org|en\.wikipedia\.org)\//.test(u), u);
  });
});

test('suggestGames keeps partial suggestions for a series name and hides editions of a suggestion', () => withNet(
  (u) => (u.includes('storesearch') ? steam('Forza Horizon 5', 'Forza Horizon 5 Premium Edition') :
    { body: { search: [{ label: 'Forza', description: 'video game series' }] } }),
  async () => assert.deepStrictEqual(await L.suggestGames('forza'), ['Forza Horizon 5', 'Forza Horizon 4'])));

test('a redirect to a broken address does not crash', () => withNet(
  () => ({ status: 302, headers: { location: 'http://[bozuk' } }),
  async () => assert.strictEqual((await L.suggestGames('mincraft'))[0], 'Minecraft')));
test('gameFromName: a different game that contains a known name is not mistaken for it', () => {
  const cases = { 'GTA 6 2026.12.09 - 21.04.33.mp4': 'Grand Theft Auto VI', 'CS 1.6 dust2': 'Counter-Strike', 'PUBG Mobile': 'PUBG MOBILE', 'COD Mobile ranked': 'Call of Duty: Mobile',
    'Subnautica Below Zero 2026.12.09 - 21.04.33': 'Subnautica: Below Zero', "ELDEN RING NIGHTREIGN'DE": 'ELDEN RING NIGHTREIGN', 'Minecraft Dungeons': 'Minecraft Dungeons', 'Mount and Blade 2': 'Mount & Blade II: Bannerlord',
    'GTA 4': 'Grand Theft Auto IV', 'GTA 6. bölüm': 'Grand Theft Auto V', 'Age of History 3. bölüm': 'Age of History 3', 'Warband 3. BÖLÜM': 'Mount & Blade: Warband', PUBG: 'PUBG: BATTLEGROUNDS', Subnautica: 'Subnautica' };
  for (const [t, g] of Object.entries(cases)) assert.strictEqual(L.gameFromName(t, true), g, t);
  assert.strictEqual(L.gameFromName('rust gibi paslı bir gün', true), '');
});
