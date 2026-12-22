// Coliez AutoCut - Oyun logosu bulucu (yalnizca Node; DOM yok, node ile test edilir).
// Kaynaklar, anahtarsiz: Steam magaza aramasi + Steam CDN (eski ve yeni logo yollari), SteamCMD bilgi servisi,
// Wikidata "logo resmi" (P154) ve Wikipedia/Commons dosya aramasi. Her aday indirilip PNG/boyut olarak dogrulanir.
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
  const resolveName = (g) => ALIAS[trLow(String(g).trim()).replace(/\s+/g, ' ')] || ALIAS[norm(g)] || String(g).trim();

  // Bu adlar istenen oyun degil (muzik, demo, sunucu ...)
  const JUNK = /\b(soundtrack|ost|demo|playtest|prologue|dedicated server|server|sdk|editor|artbook|art book|wallpaper|season pass|upgrade|pack|bundle|benchmark|test branch|beta|dlc|vr)\b/;
  // Ayni oyunun surum adlari: fazladan kelime sayilmaz
  const EDITION = new Set(['enhanced', 'remastered', 'remaster', 'definitive', 'edition', 'special', 'goty', 'game', 'of', 'the', 'year', 'legendary',
    'complete', 'anniversary', 'deluxe', 'ultimate', 'reforged', 'classic', 'legacy', 'tm', 'r']);
  const MATCH_MIN = 0.8;
  // Yazim hatasi payi: 5+ harfli kelimede 1, 8+ harflide 2 harf (yer degistiren iki harf tek hata sayilir)
  function typo(a, b) {
    const max = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0;
    if (!max || Math.abs(a.length - b.length) > max || /\d/.test(a + b)) return false;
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
    return p[b.length] <= max;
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
  function request(url, redirects) {
    return new Promise((resolve, reject) => {
      const req = https.get(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, timeout: TIMEOUT }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if ((redirects || 0) >= MAX_REDIRECT) return reject(new Error('çok fazla yönlendirme'));
          return resolve(request(new URL(res.headers.location, url).toString(), (redirects || 0) + 1));
        }
        // govde siniri: beklenmedik dev yanit bellegi doldurmasin
        const chunks = [];
        let size = 0;
        res.on('data', (c) => {
          size += c.length;
          if (size > BODY_MAX) { req.destroy(new Error('yanıt çok büyük')); return; }
          chunks.push(c);
        });
        res.on('end', () => resolve({ status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(chunks) }));
        res.on('error', reject);
      });
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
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
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.part', r.body);
    fs.renameSync(file + '.part', file);
    return { file, hash, ...info };
  }

  // ---------- Steam ----------
  async function steamSearch(term) {
    const d = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=english`);
    return (d.items || []).filter((x) => x.type === 'app').map((x) => ({ id: x.id, name: x.name }));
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
            if (img) out.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${img}`);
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

  // Yanlis yazilan ad: once bilinen oyunlar, sonra Wikipedia'nin yazim onerisi. Bulunamazsa ''
  async function fixName(text) {
    const n = norm(text), near = n.length >= 5 && !ALIAS[n] && Object.values(KNOWN).find((k) => { const x = norm(k); return x !== n && nameScore(text, k) >= MATCH_MIN && x.split(' ').length === n.split(' ').length; });
    if (near) return near;
    try {
      const d = await getJson('https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srinfo=suggestion&srlimit=1&srsearch=' + encodeURIComponent(text));
      const s = d.query && d.query.searchinfo && d.query.searchinfo.suggestion;
      return s && nameScore(text, s) >= MATCH_MIN ? s : '';
    } catch (e) { return ''; }
  }
  // Yazarken oneri: yazilana benzeyen oyun adlari (Steam magaza aramasi; muzik / demo gibi ekler elenir)
  async function suggestGames(text, max) {
    const name = resolveName(text), known = name !== String(text).trim() ? [name] : [];
    let items = await steamSearch(name);
    if (!items.length && !known.length) {
      const fix = await fixName(name);
      if (fix) { known.push(fix); items = await steamSearch(fix); }
    }
    const names = items.map((x) => x.name).filter((n) => !JUNK.test(norm(n)) || JUNK.test(norm(name)));
    const seen = new Set();
    return known.concat(names).filter((n) => { const k = norm(n); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, max || 6);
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
  // Turkce ek: GTA 5'TE, MINECRAFT'TA, CS2'DE, LOL'DE ...
  const SUFFIX = /['’`´]\s*(?:t[aeı]|d[aeı]|n[dt][ae]|[iıuü]n|[iıuü]|y[ae]|[ae]|l[ae]r[iı]?)(?![\p{L}])/iu;
  const SKIP_NAME = /^(desktop|masaustu|videos?|videolar|captures?|recordings?|kayitlar|replays?|clips?|obs|radeon relive|nvidia|shadowplay|downloads?|indirilenler|edit|test|yeni|new|sequence|sekans|dizi|kayit|video|untitled|basliksiz|autocut test)( \d+)?$/i;
  // Bir addan oyunu bulur: bilinen ad > Turkce ekten onceki kisim > kisa temiz ad. Bulamazsa ''.
  function gameFromName(raw, knownOnly) {
    const s = String(raw || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').trim();
    if (!s) return '';
    const n = ' ' + norm(s.replace(SUFFIX, ' ')) + ' ';
    let best = '';
    for (const k of Object.keys(KNOWN)) {
      const nk = norm(k);
      if (nk.length >= 2 && n.includes(' ' + nk + ' ') && nk.length > best.length) best = nk;
    }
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

  const api = { shortNames, findLogos, suggestGames, nameScore, MATCH_MIN, gameFromName, norm, resolveName, gameKey, pngInfo, ALIAS };
  root.ACLOGO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
