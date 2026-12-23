// Coliez AutoCut - Oyun logosu bulucu (yalnizca Node; DOM yok, node ile test edilir).
// Kaynaklar, anahtarsiz: Steam magaza aramasi + Steam CDN (eski ve yeni logo yollari), SteamCMD bilgi servisi,
// Wikidata "logo resmi" (P154) ve Wikipedia/Commons dosya aramasi. Her aday indirilip PNG/boyut olarak dogrulanir.
// "Bunu mu demek istediniz": once gomulu liste (internetsiz), sonra Steam + Wikidata + Wikipedia yazim onerisi.
(function (root) {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const https = require('https');

  // Wikimedia aciklayici bir tarayici kimligi ister; yoksa istekleri kisar (HTTP 429)
  const UA = 'ColiezAutoCut/1.4 (Premiere Pro panel; https://github.com/imcoliez/coliez-studio)';
  const RETRY_429 = 2, RETRY_WAIT = 1500;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const TIMEOUT = 15000, MAX_REDIRECT = 5, MIN_BYTES = 1500, MIN_W = 200, MIN_H = 40, MAX_TALL = 1.5;
  const crypto = require('crypto');

  // Yaygin kisaltmalar / Turkce adlar -> resmi ad
  const ALIAS = {
    'gta 5': 'Grand Theft Auto V', 'gta v': 'Grand Theft Auto V', 'gta5': 'Grand Theft Auto V', 'gta': 'Grand Theft Auto V',
    'gta 4': 'Grand Theft Auto IV', 'gta iv': 'Grand Theft Auto IV', 'gta sa': 'Grand Theft Auto: San Andreas', 'gta san andreas': 'Grand Theft Auto: San Andreas',
    'gta vice city': 'Grand Theft Auto: Vice City', 'vice city': 'Grand Theft Auto: Vice City',
    'cs2': 'Counter-Strike 2', 'cs 2': 'Counter-Strike 2', 'csgo': 'Counter-Strike 2', 'cs go': 'Counter-Strike 2', 'cs': 'Counter-Strike 2',
    'pz': 'Project Zomboid', 'zomboid': 'Project Zomboid',
    'bannerlord': 'Mount & Blade II: Bannerlord', 'warband': 'Mount & Blade: Warband', 'mount and blade': 'Mount & Blade: Warband',
    'viking conquest': 'Mount & Blade: Warband - Viking Conquest Reforged Edition',
    'rdr2': 'Red Dead Redemption 2', 'rdr 2': 'Red Dead Redemption 2', 'ets2': 'Euro Truck Simulator 2', 'ets 2': 'Euro Truck Simulator 2',
    'ats': 'American Truck Simulator', 'pubg': 'PUBG: BATTLEGROUNDS', 'aoh3': 'Age of History 3', 'aoh 3': 'Age of History 3',
    'skyrim': 'The Elder Scrolls V: Skyrim Special Edition', 'mc': 'Minecraft', 'lol': 'League of Legends', 'valo': 'VALORANT',
    'iyi pizza': 'Good Pizza, Great Pizza', 'iyi pizza harika pizza': 'Good Pizza, Great Pizza', 'good pizza': 'Good Pizza, Great Pizza',
    'sls2': 'Streamer Life Simulator 2', 'sls 2': 'Streamer Life Simulator 2', 'dbd': 'Dead by Daylight', 'r6': "Tom Clancy's Rainbow Six Siege",
    'rainbow six': "Tom Clancy's Rainbow Six Siege", 'cod': 'Call of Duty', 'apex': 'Apex Legends', 'fh5': 'Forza Horizon 5',
    'cyberpunk': 'Cyberpunk 2077', 'elden ring': 'ELDEN RING', 'repo': 'R.E.P.O.', 'hoi4': 'Hearts of Iron IV', 'ck3': 'Crusader Kings III',
    'eu4': 'Europa Universalis IV', 'ets': 'Euro Truck Simulator 2', 'sons of the forest': 'Sons Of The Forest', 'the forest': 'The Forest'
  };
  // Yalnizca yazilan ad icin ek kisaltmalar / Turkce soylenisler. ALIAS'a konmaz: ALIAS konusmada ve
  // dosya adinda da aranir, bu kelimeler orada yanlis oyun buldurur.
  const TYPED = {
    'maynkraft': 'Minecraft', 'maincraft': 'Minecraft', 'maynkraf': 'Minecraft', 'fortnayt': 'Fortnite', 'fortnayit': 'Fortnite', 'fornite': 'Fortnite',
    'robloks': 'Roblox', 'pubg mobil': 'PUBG MOBILE', 'pabg': 'PUBG: BATTLEGROUNDS', 'gta bes': 'Grand Theft Auto V', 'gta dort': 'Grand Theft Auto IV',
    'kingdom come': 'Kingdom Come: Deliverance', 'rdr': 'Red Dead Redemption', 'fc 24': 'EA SPORTS FC 24', 'fc 25': 'EA SPORTS FC 25', 'fc 26': 'EA SPORTS FC 26',
    'mlbb': 'Mobile Legends: Bang Bang', 'mobile legends': 'Mobile Legends: Bang Bang', 'coc': 'Clash of Clans', 'wot': 'World of Tanks',
    'wow': 'World of Warcraft', 'tf2': 'Team Fortress 2', 'l4d2': 'Left 4 Dead 2', 'gmod': 'Garry\'s Mod', 'fnaf': 'Five Nights at Freddy\'s',
    'r6 siege': "Tom Clancy's Rainbow Six Siege", 'bf6': 'Battlefield 6', 'kcd': 'Kingdom Come: Deliverance', 'kcd 2': 'Kingdom Come: Deliverance II',
    'tlou': 'The Last of Us Part I', 'witcher 3': 'The Witcher 3: Wild Hunt', 'skyrim se': 'The Elder Scrolls V: Skyrim Special Edition',
    'civ 6': "Sid Meier's Civilization VI", 'civ 7': "Sid Meier's Civilization VII", 'aoe 2': 'Age of Empires II: Definitive Edition',
    'aoe 4': 'Age of Empires IV', 'cod mobile': 'Call of Duty: Mobile', 'warzone': 'Call of Duty: Warzone', 'tft': 'Teamfight Tactics',
    'sims 4': 'The Sims 4', 'sims': 'The Sims 4', 'poe 2': 'Path of Exile 2', 'eu5': 'Europa Universalis V', 'vic3': 'Victoria 3', 'beamng': 'BeamNG.drive',
    'wild rift': 'League of Legends: Wild Rift', 'market simulator': 'Supermarket Simulator', 'yayinci simulator': 'Streamer Life Simulator 2',
    'internet kafe simulator': 'Internet Cafe Simulator 2', 'ciftlik simulator': 'Farming Simulator 25', 'tir simulator': 'Euro Truck Simulator 2',
    'benzinlik simulator': 'Gas Station Simulator', 'euro truk': 'Euro Truck Simulator 2', 'metin 2': 'Metin2', 'stalker 2': 'S.T.A.L.K.E.R. 2: Heart of Chornobyl'
  };
  // Oneri listesi (resmi yazim); siralama esitliginde ustte olan one gecer
  const CATALOG = [
    'Minecraft|Grand Theft Auto V|Counter-Strike 2|VALORANT|Roblox|Fortnite|League of Legends|PUBG: BATTLEGROUNDS|PUBG MOBILE',
    'Mobile Legends: Bang Bang|Brawl Stars|Clash of Clans|Clash Royale|Free Fire|Call of Duty|Call of Duty: Warzone|Call of Duty: Mobile',
    'Apex Legends|Among Us|Rocket League|EA SPORTS FC 26|EA SPORTS FC 25|EA SPORTS FC 24|FIFA 23|FIFA 22|eFootball|Football Manager 26',
    'Football Manager 2024|NBA 2K26|NBA 2K25|Grand Theft Auto: San Andreas|Grand Theft Auto: Vice City|Grand Theft Auto IV|Grand Theft Auto III',
    'Red Dead Redemption 2|Red Dead Redemption|Euro Truck Simulator 2|Euro Truck Simulator|American Truck Simulator|Project Zomboid',
    'Mount & Blade: Warband|Mount & Blade II: Bannerlord|Mount & Blade: With Fire & Sword|Mount & Blade: Warband - Viking Conquest Reforged Edition',
    'Age of History 3|Age of History II|Supermarket Simulator|Good Pizza, Great Pizza|Streamer Life Simulator 2|Streamer Life Simulator',
    'Internet Cafe Simulator 2|Internet Cafe Simulator|Gas Station Simulator|TCG Card Shop Simulator|Schedule I|PowerWash Simulator',
    'House Flipper 2|House Flipper|Car Mechanic Simulator 2021|Farming Simulator 25|Farming Simulator 22|Cooking Simulator|Thief Simulator',
    'Bus Simulator 21|Microsoft Flight Simulator|Goat Simulator 3|Goat Simulator|BeamNG.drive|Assetto Corsa|Forza Horizon 5|Forza Horizon 4',
    'Need for Speed Heat|Need for Speed Unbound|Need for Speed: Most Wanted|F1 25|Dead by Daylight|Phasmophobia|Lethal Company|Content Warning',
    'R.E.P.O.|PEAK|Sons Of The Forest|The Forest|Rust|Raft|Terraria|Stardew Valley|Subnautica|Subnautica: Below Zero|ARK: Survival Ascended',
    'ARK: Survival Evolved|Valheim|7 Days to Die|DayZ|SCUM|Green Hell|The Long Dark|Unturned|Palworld|Enshrouded|Satisfactory|Factorio|RimWorld',
    'Cities: Skylines II|Cities: Skylines|The Sims 4|Hearts of Iron IV|Crusader Kings III|Europa Universalis V|Europa Universalis IV|Victoria 3',
    "Stellaris|Sid Meier's Civilization VI|Sid Meier's Civilization VII|Total War: WARHAMMER III|Total War: ROME II",
    'Age of Empires II: Definitive Edition|Age of Empires IV|Manor Lords|Kingdom Come: Deliverance II|Kingdom Come: Deliverance',
    'The Elder Scrolls V: Skyrim Special Edition|Fallout 4|Fallout: New Vegas|The Witcher 3: Wild Hunt|Cyberpunk 2077|ELDEN RING',
    'ELDEN RING NIGHTREIGN|Dark Souls III|Sekiro: Shadows Die Twice|Black Myth: Wukong|Hogwarts Legacy|Marvel Rivals',
    "Marvel's Spider-Man Remastered|God of War Ragnarök|God of War|The Last of Us Part I|Assassin's Creed Shadows|Assassin's Creed Mirage",
    "Assassin's Creed Valhalla|Far Cry 6|Far Cry 5|Far Cry 3|Resident Evil 4|Resident Evil Village|The Outlast Trials|Outlast",
    "Five Nights at Freddy's|Poppy Playtime|Garry's Mod|Left 4 Dead 2|Half-Life 2|Portal 2|Team Fortress 2|Dota 2|Overwatch 2",
    "Tom Clancy's Rainbow Six Siege|Battlefield 6|Battlefield 2042|Battlefield V|Delta Force|ARC Raiders|HELLDIVERS 2|War Thunder",
    'World of Tanks|World of Warcraft|Genshin Impact|Honkai: Star Rail|Zula|Wolfteam|Knight Online|Metin2|Point Blank|CrossFire|Fall Guys',
    'Stumble Guys|Subway Surfers|Geometry Dash|Hollow Knight: Silksong|Hollow Knight|Cuphead|It Takes Two|Split Fiction|A Way Out',
    'Chained Together|Only Up!|Getting Over It with Bennett Foddy|Human: Fall Flat|Gang Beasts|Sea of Thieves|No Man\'s Sky|Starfield',
    'Diablo IV|Path of Exile 2|Warframe|Destiny 2|Escape from Tarkov|Hunt: Showdown 1896|THE FINALS|Deadlock|Teamfight Tactics|Hearthstone',
    'League of Legends: Wild Rift|Mafia: The Old Country|Mafia: Definitive Edition|Sleeping Dogs|Watch Dogs 2|Just Cause 3|Saints Row',
    'Bully: Scholarship Edition|L.A. Noire|Max Payne 3|Metro Exodus|S.T.A.L.K.E.R. 2: Heart of Chornobyl|Teardown|People Playground',
    'Totally Accurate Battle Simulator|Bloons TD 6|Plants vs. Zombies|Vampire Survivors|Balatro|Hades II|Mortal Kombat 1|Tekken 8',
    'Street Fighter 6|Angry Birds|Candy Crush Saga|Pokémon GO|8 Ball Pool|Hay Day|Toca Life World|Arma Reforger|Arma 3|Squad',
    // tek basina da gercek oyun olan seri adlari (yazilinca oneri cikmasin)
    'Portal|Half-Life|Left 4 Dead|Far Cry|Fallout|Resident Evil|Diablo|Overwatch|Hades|Watch Dogs|Max Payne|Just Cause|Total War'
  ].join('|').split('|');
  const ROMAN = { 1: 'i', 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v', 6: 'vi', 7: 'vii', 8: 'viii', 9: 'ix', 10: 'x' };
  const DE_ROMAN = Object.fromEntries(Object.entries(ROMAN).map(([k, v]) => [v, k]));

  const trLow = (s) => String(s || '').replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
  const fold = (s) => trLow(s).replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '');
  // Karsilastirma icin: kucuk harf, noktalama yok, "&" -> and, roma rakamlari -> sayi
  function norm(s) {
    return fold(s).replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
      .split(' ').map((w) => DE_ROMAN[w] || w).join(' ');
  }
  const gameKey = (g) => norm(g);
  function resolveName(g) {
    const raw = String(g).trim(), low = trLow(raw).replace(/\s+/g, ' '), n = norm(g);
    const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : '');   // "constructor" gibi bir oyun adi da duz ad kalsin
    return own(ALIAS, low) || own(ALIAS, n) || own(TYPED, low) || own(TYPED, n) || raw;
  }

  // Bu adlar istenen oyun degil (muzik, demo, sunucu ...)
  const JUNK = /\b(soundtrack|ost|demo|playtest|prologue|dedicated server|server|sdk|editor|artbook|art book|wallpaper|season pass|upgrade|pack|bundle|benchmark|test branch|beta|dlc|vr)\b/;
  // Ayni oyunun surum adlari: fazladan kelime sayilmaz
  const EDITION = new Set(['enhanced', 'remastered', 'remaster', 'definitive', 'edition', 'special', 'goty', 'game', 'of', 'the', 'year', 'legendary',
    'complete', 'anniversary', 'deluxe', 'ultimate', 'reforged', 'classic', 'legacy', 'tm', 'r']);
  const MATCH_MIN = 0.8;
  // Damerau-Levenshtein (yer degistiren iki harf tek hata)
  function distance(a, b) {
    let p2 = [], p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      }
      p2 = p; p = c;
    }
    return p[b.length];
  }
  // Yazim hatasi payi: 5+ harfli kelimede 1, 8+ harflide 2 harf
  function typo(a, b) {
    const max = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0;
    return !!max && Math.abs(a.length - b.length) <= max && !/\d/.test(a + b) && distance(a, b) <= max;
  }
  // Ad benzerligi 0..1. Tum aranan kelimeler olmali; fazladan her kelime (surum adi degilse) puan dusurur.
  function nameScore(query, name) {
    const q = norm(query), n = norm(name);
    if (!q || !n) return 0;
    if (q === n) return 1;
    // "Good Pizza, Great Pizza - Cozy Cooking Simulator": tireden onceki ana ad tam esitse
    const main = norm(String(name).split(/\s[-–—]\s/)[0]);
    if (main === q) return JUNK.test(n) && !JUNK.test(q) ? 0.3 : 0.95;
    const na = n.split(' ');
    let slips = 0;
    const qa = q.split(' ').map((w) => { const f = na.includes(w) ? w : na.find((x) => typo(w, x)); if (f && f !== w) slips++; return f || w; });
    const miss = qa.filter((w) => !na.includes(w)).length;
    if (miss) return Math.max(0, 0.7 * (1 - miss / qa.length));
    const extra = na.filter((w) => !qa.includes(w) && !EDITION.has(w)).length;
    let sc = 1 - 0.25 * extra - (extra ? 0 : 0.02) - 0.08 * slips;
    if (JUNK.test(n) && !JUNK.test(q)) sc -= 0.6;
    return Math.max(0, Math.min(0.99, sc));
  }

  // ---------- ag ----------
  const BODY_MAX = 10 * 1024 * 1024;
  const DEADLINE = 30000; // yavas ama hic susmayan sunucu icin toplam sure
  function request(url, redirects) {
    return new Promise((resolve, reject) => {
      let timer = null;
      const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
      const ok = done(resolve), fail = done(reject);
      const req = https.get(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, timeout: TIMEOUT }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if ((redirects || 0) >= MAX_REDIRECT) return fail(new Error('çok fazla yönlendirme'));
          let next;
          try { next = new URL(res.headers.location, url).toString(); } catch (e) { return fail(e); }
          return ok(request(next, (redirects || 0) + 1));
        }
        // govde siniri: beklenmedik dev yanit bellegi doldurmasin
        const chunks = [];
        let size = 0;
        res.on('data', (c) => {
          size += c.length;
          if (size > BODY_MAX) { req.destroy(new Error('yanıt çok büyük')); return; }
          chunks.push(c);
        });
        res.on('end', () => ok({ status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(chunks) }));
        res.on('error', fail);
      });
      req.on('error', fail);
      req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
      timer = setTimeout(() => req.destroy(new Error('zaman aşımı')), DEADLINE);
    });
  }
  async function getJson(url) {
    let r = await request(url);
    for (let i = 0; i < RETRY_429 && r.status === 429; i++) { await wait(RETRY_WAIT * (i + 1)); r = await request(url); }
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    return JSON.parse(r.body.toString('utf8'));
  }
  // PNG boyutu (IHDR) ve seffaflik destegi; PNG degilse null
  function pngInfo(buf) {
    if (!buf || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), ct = buf[25];
    const alpha = ct === 4 || ct === 6 || buf.indexOf('tRNS') > 0;
    return { w, h, alpha };
  }
  // Indirir, dogrular ve kaydeder. Gecerli degilse null
  async function fetchImage(url, file) {
    let r;
    try { r = await request(url); } catch (e) { return null; }
    if (r.status !== 200 || r.body.length < MIN_BYTES) return null;
    const info = pngInfo(r.body);
    // cok kucuk ya da dikey (afis / ikon) gorseller logo degildir
    if (!info || info.w < MIN_W || info.h < MIN_H || info.h > info.w * MAX_TALL) return null;
    const hash = crypto.createHash('sha1').update(r.body).digest('hex');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.part', r.body);
      fs.renameSync(file + '.part', file);
    } catch (e) { return null; } // diske yazilamayan aday atlanir
    return { file, hash, ...info };
  }

  // ---------- Steam ----------
  async function steamSearch(term) {
    const d = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=english`);
    return ((d && Array.isArray(d.items) && d.items) || []).filter((x) => x && x.type === 'app' && typeof x.name === 'string')
      .map((x) => ({ id: x.id, name: x.name }));
  }
  // Steam inceleme sayilari (populerlik). Hata olursa bos
  async function steamReviews(ids) {
    if (!ids.length) return {};
    try {
      const input = { ids: ids.map((appid) => ({ appid })), context: { language: 'english', country_code: 'US' }, data_request: { include_reviews: true } };
      const d = await getJson('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify(input)));
      const out = {};
      for (const it of (d.response && d.response.store_items) || []) {
        const r = it.reviews && (it.reviews.summary_filtered || it.reviews.summary_language_specific);
        out[it.appid || it.id] = { reviews: (r && r.review_count) || 0, name: it.name || '' };
      }
      return out;
    } catch (e) { return {}; }
  }
  // Ada en uygun Steam oyunlari (puanli, en iyisi once)
  // extraIds: Wikidata'nin verdigi Steam kimlikleri (adlari GetItems'tan okunur, ayni kurallarla puanlanir)
  async function steamApps(name, extraIds) {
    const terms = [name];
    const n = norm(name);
    // "gta 5" / "gta v" gibi farkli yazimlar da aranir
    const withRoman = n.split(' ').map((w) => ROMAN[w] || w).join(' ');
    if (withRoman !== n) terms.push(withRoman);
    const seen = new Map();
    for (const t of terms) {
      let items = [];
      try { items = await steamSearch(t); } catch (e) { continue; }
      for (const it of items) if (!seen.has(it.id)) seen.set(it.id, { ...it, score: nameScore(name, it.name) });
    }
    // ayni adli ikinci uygulama (baska gelistiricinin kopyasi) alinmaz; esitlikte en cok incelemesi olan asil oyundur
    const names = new Set();
    const extra = (extraIds || []).filter((id) => !seen.has(id));
    const pre = [...seen.values()].filter((x) => x.score >= MATCH_MIN);
    const rev = await steamReviews(pre.slice(0, 8).map((x) => x.id).concat(extra));
    for (const id of extra) if (rev[id] && rev[id].name) seen.set(id, { id, name: rev[id].name, score: nameScore(name, rev[id].name) });
    const ok = [...seen.values()].map((x, i) => ({ ...x, rank: i })).filter((x) => x.score >= MATCH_MIN);
    return ok.map((x) => ({ ...x, reviews: (rev[x.id] && rev[x.id].reviews) || 0 }))
      .sort((a, b) => b.score - a.score || b.reviews - a.reviews || a.rank - b.rank)
      .filter((x) => { const k = norm(x.name); if (names.has(k)) return false; names.add(k); return true; });
  }
  // Steam'in logo adresleri: eski sabit yol, buyuk boyut, yeni oyunlarda karma (hash) klasoru (SteamCMD bilgisinden)
  async function steamLogoUrls(id) {
    const urls = [
      `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/logo_2x.png`,
      `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/logo.png`,
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/logo.png`
    ];
    return {
      fixed: urls,
      async hashed() {
        try {
          const d = await getJson(`https://api.steamcmd.net/v1/info/${id}`);
          const c = d && d.data && d.data[id] && d.data[id].common;
          const la = c && (c.library_assets_full || {}).library_logo;
          const out = [];
          for (const k of ['image2x', 'image']) {
            const img = la && la[k] && (la[k].english || Object.values(la[k])[0]);
            if (typeof img === 'string' && /^[\w./-]+$/.test(img) && !img.includes('..')) out.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${img}`);
          }
          return out;
        } catch (e) { return []; }
      }
    };
  }

  // ---------- Wikidata / Wikipedia ----------
  const GAME_DESC = /video game|computer game|game series|video game series|esports|online game|mmo/i;
  const commonsUrl = (fileName, w) => `https://commons.wikimedia.org/w/index.php?title=Special:FilePath/${encodeURIComponent(fileName)}&width=${w || 900}`;
  // Wikidata'da oyun ogesi -> P154 logo dosyasi (ve varsa Steam kimligi P1733)
  async function wikidataGame(name) {
    const s = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=${encodeURIComponent(name)}`);
    const cands = (s.search || []).filter((x) => GAME_DESC.test(x.description || '')).map((x) => ({ id: x.id, label: x.label, score: nameScore(name, x.label) }))
      .filter((x) => x.score >= MATCH_MIN).sort((a, b) => b.score - a.score);
    if (!cands.length) return null;
    const ids = cands.slice(0, 3).map((x) => x.id).join('|');
    const e = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${ids}`);
    for (const c of cands.slice(0, 3)) {
      const cl = (e.entities[c.id] || {}).claims || {};
      const val = (p) => (cl[p] || []).map((x) => x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value).filter(Boolean);
      const logos = val('P154'), steam = val('P1733');
      if (logos.length || steam.length) return { label: c.label, score: c.score, logos, steam: steam.map(Number).filter(Boolean) };
    }
    return null;
  }
  const WIKI_BAD = /shirt|lego|pel[ií]cula|movie|film|marketplace|series|tv|anime|soundtrack|comic/i;
  async function wikiFileSearch(name) {
    const words = norm(name).split(' ').filter((w) => w.length > 1);
    const d = await getJson('https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10' +
      `&gsrsearch=${encodeURIComponent(name + ' logo')}&prop=imageinfo&iiprop=url&iiurlwidth=900`);
    const pages = Object.values((d.query && d.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    const out = [];
    for (const pg of pages) {
      const t = String(pg.title), ii = pg.imageinfo && pg.imageinfo[0];
      if (!ii || !/logo/i.test(t) || WIKI_BAD.test(t) || !/\.(svg|png)$/i.test(t)) continue;
      const nt = norm(t);
      if (!words.every((w) => nt.includes(w))) continue;
      out.push(ii.thumburl || ii.url);
    }
    return out;
  }

  // ---------- "bunu mu demek istediniz" ----------
  const SUGGEST_MIN = 0.75, SURE = 0.9, SUGGEST_MAX = 6, SUGGEST_WAIT = 6000;
  const TR_NUM = { bir: '1', iki: '2', uc: '3', dort: '4', bes: '5', alti: '6', yedi: '7', sekiz: '8', dokuz: '9', on: '10' };
  const TR_WORD = { simulatoru: 'simulator', simulasyonu: 'simulator', simulasyon: 'simulator' };
  const SHORT_WORD = { gta: 'grand theft auto', rdr: 'red dead redemption', nfs: 'need for speed', cod: 'call of duty', cs: 'counter strike', aoe: 'age of empires' };
  // Tek basina hicbir oyunu gostermeyen kelimeler
  const GENERIC = new Set(('simulator sim game games oyun oyunu the of and a an in to with world war city dead life super last battle car truck farming ' +
    'cooking bus house call age total dark black grand red sea day days out new online mobile edition legends story king kings need speed').split(' '));
  // Eslestirme bicimi: norm + rakam harften ayrilir ("gta5"), "and" atilir, Turkce ekler sadelesir
  function looseWords(s, turkishNumbers) {
    return norm(s).replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(' ')
      .filter((w) => w && w !== 'and').map((w, i) => (turkishNumbers && i && TR_NUM[w]) || TR_WORD[w] || w);
  }
  function form(s, turkishNumbers) {
    const words = looseWords(s, turkishNumbers);
    return { words, compact: words.join(''), digits: words.filter((w) => /^\d+$/.test(w)).join(' ') };
  }
  // Butun aranan kelimeler adayda ayni sirayla olmali (tam, on ek ya da tek harf hatasi). 0 = eslesmedi
  function partScore(words, cand) {
    const free = cand.words.slice();
    let chars = 0, soft = 0, first = false, solid = false, last = -1;
    for (const w of words) {
      let i = free.indexOf(w);
      if (i < 0 && !/^\d+$/.test(w)) {
        i = w.length >= 3 ? free.findIndex((x) => x.startsWith(w)) : -1;
        if (i < 0 && w.length >= (words.length > 1 ? 4 : 6)) i = free.findIndex((x) => Math.abs(x.length - w.length) <= 1 && distance(w, x) === 1);
        if (i >= 0) soft++;
      }
      if (i <= last) return 0;
      last = i;
      if (free[i] === cand.words[0]) first = true;
      if (!GENERIC.has(w) && !/^\d+$/.test(w)) solid = true;
      chars += Math.min(w.length, free[i].length);
      free[i] = '';
    }
    if (!solid) return 0;
    // tek kelime: adin ilk kelimesi ya da ayirt edici uzun bir kelimesi olmali
    if (words.length === 1 && (words[0].length < 4 || (!first && (words[0].length < 5 || soft)))) return 0;
    return 0.76 + (0.12 * chars) / cand.compact.length - 0.005 * soft + (first ? 0.01 : 0);
  }
  // Yazilan (q) ile aday ad arasindaki benzerlik 0..1. isAlias: kisaltmalarda kelime eslestirme yapilmaz
  function likeness(q, cand, isAlias) {
    if (q.compact === cand.compact) return isAlias ? 0.98 : 0.97;
    const len = q.compact.length;
    if (len < 4) return 0;
    let best = 0;
    const max = len >= 15 ? 3 : len >= 9 ? 2 : len >= 5 ? 1 : 0;
    if (max && q.digits === cand.digits && q.compact[0] === cand.compact[0]) {
      // Turkce okunus: x -> ks, w -> v
      for (const c of [cand.compact, cand.compact.replace(/x/g, 'ks').replace(/w/g, 'v')]) {
        if (Math.abs(c.length - len) > max) continue;
        const d = distance(q.compact, c);
        if (d <= max) best = Math.max(best, 0.96 - (0.5 * d) / len - (isAlias ? 0.01 : 0));
      }
    }
    if (isAlias) return best;
    const long = q.words.flatMap((w) => (SHORT_WORD[w] ? SHORT_WORD[w].split(' ') : [w]));
    return Math.max(best, partScore(q.words, cand), partScore(long, cand));
  }
  let pool = null;
  function candidates() {
    if (!pool) {
      pool = CATALOG.map((name, i) => ({ name, order: i, alias: false, ...form(name) }))
        .concat(Object.entries({ ...ALIAS, ...TYPED }).map(([k, name]) => ({ name, order: CATALOG.indexOf(name), alias: true, ...form(k) })));
    }
    return pool;
  }
  const bestLikeness = (queries, c) => Math.max(...queries.map((q) => likeness(q, c, c.alias)));
  const queryForms = (text) => [form(text), form(text, true)];
  const isListed = (text) => { const n = norm(text); return CATALOG.some((name) => norm(name) === n); };
  // Internetsiz oneri: [{ name, score }] en iyisi once. Ad zaten dogruysa ya da eslesme zayifsa bos
  function suggest(text, max) {
    const queries = queryForms(text);
    if (queries[0].compact.length < 2 || isListed(text)) return [];
    const best = new Map();
    for (const c of candidates()) {
      const score = bestLikeness(queries, c), old = best.get(c.name);
      if (score >= SUGGEST_MIN && (!old || score > old.score)) best.set(c.name, { name: c.name, score, order: c.order });
    }
    return [...best.values()].sort((a, b) => b.score - a.score || a.order - b.order)
      .slice(0, max || SUGGEST_MAX).map(({ name, score }) => ({ name, score }));
  }

  // Son cevrimici oneriler: internet yokken kullanilir
  const CACHE_KEY = 'aclogo_oneri', CACHE_MAX = 150;
  let memory = null;
  function cache() {
    if (!memory) {
      try { memory = JSON.parse(root.localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { memory = {}; }
    }
    return memory;
  }
  function remember(key, names) {
    const rest = Object.entries(cache()).filter(([k]) => k !== key);
    memory = Object.fromEntries(rest.concat([[key, names]]).slice(-CACHE_MAX));
    try { root.localStorage.setItem(CACHE_KEY, JSON.stringify(memory)); } catch (e) { /* yalnizca bellekte kalir */ }
  }
  const within = (promise, ms) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('zaman aşımı')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
  async function wikidataNames(text) {
    const s = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=${encodeURIComponent(text)}`);
    if (!s || !Array.isArray(s.search)) throw new Error('beklenmeyen yanıt');
    return s.search.filter((x) => GAME_DESC.test(x.description || '') && typeof x.label === 'string').map((x) => x.label);
  }
  async function wikiSpelling(text) {
    const d = await getJson('https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srinfo=suggestion&srlimit=1&srsearch=' + encodeURIComponent(text));
    const s = d && d.query && d.query.searchinfo && d.query.searchinfo.suggestion;
    return typeof s === 'string' ? s : '';
  }
  // Steam ve Wikidata birlikte sorulur; biri bozulursa digeri yeter. null = ikisine de ulasilamadi
  // Donus: { steam: [ad], all: [ad] }
  async function onlineNames(term) {
    const got = await Promise.allSettled([
      within(steamSearch(term).then((items) => items.map((x) => x.name)), SUGGEST_WAIT),
      within(wikidataNames(term), SUGGEST_WAIT)
    ]);
    const ok = got.filter((r) => r.status === 'fulfilled');
    if (!ok.length) return null;
    const clean = (r) => (r.status === 'fulfilled' ? r.value : [])
      .map((n) => n.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim()).filter((n) => n && n.length <= 90);
    return { steam: clean(got[0]), all: clean(got[0]).concat(clean(got[1])) };
  }
  const unique = (names) => { const seen = new Set(); return names.filter((n) => { const k = norm(n); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  // Cevrimici adlardan yalnizca gercekten benzeyenler, en iyisi once
  function closeNames(text, names) {
    const queries = queryForms(text), junkOk = JUNK.test(norm(text));
    return names.filter((n) => junkOk || !JUNK.test(norm(n)))
      .map((n) => ({ n, s: Math.max(bestLikeness(queries, { alias: false, ...form(n) }), nameScore(text, n)) }))
      .filter((x) => x.s >= SUGGEST_MIN).sort((a, b) => b.s - a.s).map((x) => x.n);
  }
  // Yazarken oneri: once gomulu liste, sonra cevrimici kaynaklar. Ad zaten dogruysa bos dizi
  async function suggestGames(text, max) {
    const typed = String(text || '').trim(), key = norm(typed);
    if (form(typed).compact.length < 2 || isListed(typed)) return [];
    const offline = suggest(typed, max), sure = !!offline.length && offline[0].score >= SURE;
    const online = await onlineNames(sure ? offline[0].name : typed);
    // kaynak bu adi aynen taniyorsa ad dogrudur. Listede benzeri varsa yalnizca magazadaki (Steam) ad sayilir:
    // Wikidata seri adlarini da ("Forza") dondurur
    const exact = online && !sure && (offline.length ? online.steam : online.all).some((n) => norm(n) === key);
    if (exact) return [];
    // onerilen oyunun ek paketi / surumu ("... - Greece", "... Enhanced") ayrica onerilmez
    const variant = (n) => offline.some((x) => norm(n).startsWith(norm(x.name) + ' '));
    let found = online ? closeNames(typed, online.all).filter((n) => !variant(n)) : cache()[key] || [];
    if (online && !offline.length && !found.length) {
      const fix = await within(wikiSpelling(typed), SUGGEST_WAIT).catch(() => '');
      if (fix && norm(fix) !== key && nameScore(typed, fix) >= MATCH_MIN) found = [fix];
    }
    if (online && found.length) remember(key, found.slice(0, SUGGEST_MAX));
    return unique(offline.map((x) => x.name).concat(found)).filter((n) => norm(n) !== key).slice(0, max || SUGGEST_MAX);
  }
  // Logo hic bulunamayinca: yanlis yazilmis adin dogrusu. Bulunamazsa ''
  async function fixName(text) {
    const near = suggest(text, 1)[0];
    if (near && near.score >= SURE) return near.name;
    try {
      const s = await wikiSpelling(text);
      return s && norm(s) !== norm(text) && nameScore(text, s) >= MATCH_MIN ? s : '';
    } catch (e) { return ''; }
  }

  // ---------- ana is ----------
  const STEAM_APPS = 5;
  // Bir oyun icin gecerli logo adaylarini sirayla bulur. opts: { dir, max (kac aday), log(fn) }
  // Donus: [{ file, w, h, alpha, source, title }] - en guvenilir once. Hic yoksa bos dizi.
  async function findLogos(game, opts) {
    const o = Object.assign({ max: 3, log: () => {} }, opts || {});
    const name = resolveName(game);
    const key = gameKey(game).replace(/\s+/g, '_') || 'oyun';
    const out = [], tried = new Set();
    const add = async (url, source, title) => {
      if (out.length >= o.max || tried.has(url)) return;
      tried.add(url);
      const file = path.join(o.dir, `${key}_${out.length + 1}_${Date.now() % 1e6}.png`);
      const r = await fetchImage(url, file);
      if (!r) return;
      if (out.some((x) => x.hash === r.hash)) { try { fs.unlinkSync(r.file); } catch (e) { /* kalabilir */ } return; }
      out.push({ ...r, source, title });
    };
    // 1) Wikidata: oyun gercekten bu mu? Steam kimligi varsa en saglam esleme budur
    let wd = null;
    try { wd = await wikidataGame(name); } catch (e) { o.log('wikidata: ' + e.message); }
    // 2) Steam: arama + (varsa) Wikidata'nin verdigi kimlik
    let apps = [];
    try { apps = await steamApps(name, wd ? wd.steam : []); } catch (e) { o.log('steam: ' + e.message); }
    for (const a of apps.slice(0, STEAM_APPS)) {
      if (out.length >= o.max) break;
      const u = await steamLogoUrls(a.id);
      const before = out.length;
      for (const url of u.fixed) { await add(url, 'Steam', a.name); if (out.length > before) break; }
      if (out.length === before) for (const url of await u.hashed()) { await add(url, 'Steam', a.name); if (out.length > before) break; }
    }
    // 3) Wikidata logo dosyasi (Minecraft, Fortnite, Valorant gibi Steam'de olmayanlar)
    if (wd) for (const f of wd.logos) await add(commonsUrl(f), 'Wikimedia', wd.label);
    // 4) Wikipedia dosya aramasi
    if (out.length < o.max) {
      try { for (const url of await wikiFileSearch(name)) await add(url, 'Wikipedia', name); } catch (e) { o.log('wikipedia: ' + e.message); }
    }
    if (!out.length && !o.noFix) {
      const fix = await fixName(name);
      if (fix) return findLogos(fix, { ...o, noFix: true });
    }
    // DLC / alt baslik (ör. "Mount & Blade: Warband - Viking Conquest"): hic yoksa ana oyunun logosu
    if (!out.length && !o.noParent) {
      const parent = String(name).split(/\s[-–—]\s|:\s/)[0].trim();
      if (parent && parent !== name && parent.length >= 3) {
        const p = await findLogos(parent, { ...o, noParent: true });
        return p.map((x) => ({ ...x, title: x.title + ' (ana oyun)' }));
      }
    }
    // seffaf logolar once (opak olanlar kapakta kutu gibi durur)
    return out.filter((x) => x.alpha).concat(out.filter((x) => !x.alpha));
  }

  // ---------- dosya / sequence adindan oyun adi ----------
  // Bilinen oyunlar (kisaltmalar dahil): adin icinde tam kelime olarak gecerse o oyun
  const KNOWN = Object.assign({
    minecraft: 'Minecraft', fortnite: 'Fortnite', valorant: 'VALORANT', roblox: 'Roblox', 'among us': 'Among Us', 'rocket league': 'Rocket League',
    'dead by daylight': 'Dead by Daylight', phasmophobia: 'Phasmophobia', terraria: 'Terraria', 'stardew valley': 'Stardew Valley',
    subnautica: 'Subnautica', 'lethal company': 'Lethal Company', 'supermarket simulator': 'Supermarket Simulator',
    'project zomboid': 'Project Zomboid', 'age of history 3': 'Age of History 3', 'streamer life simulator 2': 'Streamer Life Simulator 2',
    'streamer life simulator': 'Streamer Life Simulator', 'euro truck simulator 2': 'Euro Truck Simulator 2', 'red dead redemption 2': 'Red Dead Redemption 2',
    'counter strike 2': 'Counter-Strike 2', 'grand theft auto v': 'Grand Theft Auto V', 'league of legends': 'League of Legends', 'schedule i': 'Schedule I',
    'gas station simulator': 'Gas Station Simulator', 'hearts of iron iv': 'Hearts of Iron IV', 'crusader kings iii': 'Crusader Kings III', peak: 'PEAK'
  }, ALIAS);
  // Adi bilinen bir oyunun adini iceren BASKA oyunlar ("Subnautica: Below Zero", "PUBG MOBILE"): en uzun ad kazanir
  Object.assign(KNOWN, {
    'gta 6': 'Grand Theft Auto VI', 'gta 3': 'Grand Theft Auto III', 'cs 1.6': 'Counter-Strike', 'mount and blade 2': 'Mount & Blade II: Bannerlord',
    'minecraft dungeons': 'Minecraft Dungeons', 'minecraft legends': 'Minecraft Legends'
  });
  {
    const has = (n) => { const s = ' ' + norm(n) + ' '; return Object.keys(KNOWN).some((k) => norm(k) !== norm(n) && s.includes(' ' + norm(k) + ' ')); };
    const more = CATALOG.map((n) => [n, n]).concat(Object.entries(TYPED)).filter(([k]) => !KNOWN[k] && has(k));
    for (const [k, name] of more) KNOWN[k] = name;
  }
  // "GTA 3. bölüm": sayi oyunun degil bolumun numarasidir
  const EPISODE = /(^|\s)\d{1,4}\s*\.\s*b[öo]l[üu]m(?![\p{L}])/giu;
  // Turkce ek: GTA 5'TE, MINECRAFT'TA, CS2'DE, LOL'DE ...
  const SUFFIX = /['’`´]\s*(?:t[aeı]|d[aeı]|n[dt][ae]|[iıuü]n|[iıuü]|y[ae]|[ae]|l[ae]r[iı]?)(?![\p{L}])/iu;
  const SKIP_NAME = /^(desktop|masaustu|videos?|videolar|captures?|recordings?|kayitlar|replays?|clips?|obs|radeon relive|nvidia|shadowplay|downloads?|indirilenler|edit|test|yeni|new|sequence|sekans|dizi|kayit|video|untitled|basliksiz|autocut test|ekran kaydi|screen ?recordings?|bandicam|fraps|dxtory|streamlabs|medal|outplayed|xbox game bar|discord|(google )?chrome|(mozilla )?firefox|(microsoft |ms)edge|opera( gx)?|(file |windows )?explorer|dosya gezgini)( \d+)?$/i;
  // Bir addan oyunu bulur: bilinen ad > Turkce ekten onceki kisim > kisa temiz ad. Bulamazsa ''.
  function gameFromName(raw, knownOnly) {
    const s = String(raw || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').trim();
    if (!s) return '';
    const longest = (text) => {
      const n = ' ' + norm(text.replace(SUFFIX, ' ')) + ' ';
      let hit = '';
      for (const k of Object.keys(KNOWN)) {
        const nk = norm(k);
        if (nk.length >= 2 && n.includes(' ' + nk + ' ') && nk.length > hit.length) hit = nk;
      }
      return hit;
    };
    const best = longest(s.replace(EPISODE, ' ')) || longest(s);
    if (best) {
      const key = Object.keys(KNOWN).find((k) => norm(k) === best);
      return KNOWN[key];
    }
    if (knownOnly) return '';
    const m = s.match(SUFFIX);
    if (m && m.index >= 2 && m.index <= 40) {
      const g = s.slice(0, m.index).trim();
      if (g.split(/\s+/).length <= 5 && /\p{L}/u.test(g)) return g;
    }
    // kayit programi adlari: "Grand Theft Auto V 2026.12.09 - 21.04.33.02" -> tarih / saat atilir, oyun adinin rakamlari kalir
    const t = s.replace(/\b(replay|clip|instant|highlight)\b/gi, ' ').replace(/\b\d{2,4}[-.]\d{1,2}[-.]\d{1,2}\b/g, ' ')
      .replace(/\b\d{1,2}[-.:]\d{2}([-.:]\d{2}){0,2}\b/g, ' ').replace(/\s[-–]\s.*$/, ' ').replace(/\s+/g, ' ').trim();
    if (t.length >= 2 && /\p{L}{2}/u.test(t) && t.split(' ').length <= 4 && !SKIP_NAME.test(norm(t))) return t;
    return '';
  }

  // Oyunun arandigi kisa adlar ('Grand Theft Auto V' -> gta 5, gta v ...)
  const shortNames = (game) => { const k = norm(resolveName(game)); return Object.keys(ALIAS).filter((a) => norm(ALIAS[a]) === k && norm(a) !== k); };

  const api = { shortNames, findLogos, suggest, SUGGEST_MIN, suggestGames, nameScore, MATCH_MIN, gameFromName, norm, resolveName, gameKey, pngInfo, ALIAS };
  root.ACLOGO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
