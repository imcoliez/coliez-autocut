// Videoda oynanan oyunun adini KANITLA bulur: Steam'in kendi kaydindan, kayit sirasinda hangi oyunun acik oldugu.
// Kural: kanit yoksa ad da yok. Son oynanan oyun hicbir zaman tahmin olarak kullanilmaz (yanlis oyunun adi butun metinlere yaziliyordu).
// Internet gerekmez, hicbir yere veri gitmez, yalnizca okunur. Steam yoksa ya da kaydin bicimi degistiyse bos doner ve panel sorar.
(function (root) {
  'use strict';
  const DAY = 24 * 3600e3, MAX_REC = 14 * 3600e3, SHARE_MIN = 0.5, RIVAL = 0.5, TAIL = 24e6;
  const HELPERS = new Set(['480', '228980', '250820', '431960']);   // Spacewar, ortak dosyalar, SteamVR, Wallpaper Engine: oyun degil
  // Steam'den acilip kayit boyunca acik kalan yardimci programlar: adi videoya oyun diye yazilmaz
  const isTool = (name) => /^(?:obs studio|streamlabs.*|lossless scaling|soundpad|vtube studio|crosshair x|borderless gaming|wallpaper engine|voicemod|steamvr|3dmark.*|fps monitor.*|aseprite|blender)$/i.test(String(name).trim());
  const NAME_AT = /(20\d\d)[-._ ](\d\d)[-._ ](\d\d)[ _T.-]{1,5}(\d\d)[-._:](\d\d)[-._:](\d\d)/;
  const local = (m) => new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();

  // Kaydin yapildigi aralik [bas, son] ms. OBS / ShadowPlay dosya adindaki saat baslangictir (ReLive'da bitis olabilir), dosyanin son yazilma ani bitistir.
  // Kopyalanan dosyada da son yazilma ani korunur.
  function recordedAt(name, stat, dur) {
    const m = String(name || '').match(NAME_AT), at = m ? local(m) : NaN, end = +stat.mtimeMs || 0, len = (+dur || 0) * 1000;
    if (at) return end - at > 60e3 && end - at < MAX_REC ? [at, len ? Math.min(end, at + len) : end] : Math.abs(end - at) <= 60e3 && len ? [at - len, at] : [at, at + (len || 60e3)];
    if (!end) return null;
    const born = +stat.birthtimeMs || 0;
    return [len ? end - len : born && born < end && end - born < MAX_REC ? born : end - 60e3, end];
  }

  // gameprocess_log.txt -> [{id, s, e}]. Kapanisi yazilmamis oyun hala acik sayilir (now)
  function sessions(text, now) {
    const open = new Map(), out = [], rx = /^\[(20\d\d)-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\] (?:AppID (\d+) adding PID|Remove (\d+) from running list|(Client version))/gm;
    const close = (id, e) => { if (open.has(id)) { out.push({ id, s: open.get(id), e }); open.delete(id); } };
    let m, last = 0;
    while ((m = rx.exec(String(text || '')))) {
      const t = local(m);
      if (m[7]) { if (!open.has(m[7])) open.set(m[7], t); } else if (m[8]) close(m[8], t);
      else [...open.keys()].forEach((id) => close(id, Math.max(open.get(id), last)));   // Steam yeniden acildi: once acik kalanlar bitmistir
      last = t;
    }
    [...open.keys()].forEach((id) => close(id, now));
    return out.filter((x) => !HELPERS.has(x.id));
  }

  // Kayit suresince en cok acik kalan oyun. Iki oyun birden aciksa ve fark net degilse bos: panel sorar
  function during(list, span) {
    const sum = new Map(), len = Math.max(1, span[1] - span[0]);
    for (const x of list) { const o = Math.min(x.e, span[1]) - Math.max(x.s, span[0]); if (o > 0) sum.set(x.id, (sum.get(x.id) || 0) + o); }
    const top = [...sum].sort((a, b) => b[1] - a[1]);
    return top[0] && top[0][1] / len >= SHARE_MIN && (!top[1] || top[1][1] < top[0][1] * RIVAL) ? top[0][0] : '';
  }
  const field = (s, k) => { const m = String(s).match(new RegExp('"' + k + '"\\s+"([^"]*)"', 'i')); return m ? m[1].replace(/\\\\/g, '\\') : ''; };
  // Emin olunamayinca gosterilecek ONERI (kendiliginden yazilmaz): kayittan sonraki bir gun icinde en erken 'son oynanan'
  const maybe = (games, span) => (games.filter((g) => !HELPERS.has(g.id) && g.played >= span[0] - 600e3 && g.played <= span[1] + DAY).sort((a, b) => a.played - b.played)[0] || { name: '' }).name;

  const api = { isTool, recordedAt, sessions, during, maybe, field };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document) return;

  const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
  let steam;   // bir kez aranir
  function steamDir() {
    if (steam !== undefined) return steam;
    const list = [];
    try {
      const out = String(execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }));
      const m = out.match(/REG_SZ\s+(.+)/);
      if (m) list.push(m[1].trim());
    } catch (e) { /* Steam kurulu degil */ }
    [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).forEach((d) => list.push(path.join(d, 'Steam')));
    steam = list.find((d) => fs.existsSync(path.join(d, 'steamapps'))) || '';
    return steam;
  }
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
  function tail(file) {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const size = fs.fstatSync(fd).size, n = Math.min(size, TAIL), b = Buffer.alloc(n);
      fs.readSync(fd, b, 0, n, size - n);
      return b.toString('utf8');
    } catch (e) { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  // Kurulu oyunlar: [{id, name, played}]
  function installed(dir) {
    const libs = [dir].concat((read(path.join(dir, 'steamapps', 'libraryfolders.vdf')).match(/"path"\s+"[^"]*"/g) || []).map((x) => field(x, 'path'))), seen = new Set(), out = [];
    for (const l of libs) {
      const at = path.join(l, 'steamapps');
      let files = [];
      try { files = fs.readdirSync(at).filter((f) => /^appmanifest_\d+\.acf$/i.test(f)); } catch (e) { continue; }
      for (const f of files) {
        const s = read(path.join(at, f)), id = field(s, 'appid'), name = field(s, 'name').replace(/[™®©]/g, '').trim();
        if (id && !seen.has(id) && name && !/^appid_/.test(name)) { seen.add(id); out.push({ id, name, played: (+field(s, 'LastPlayed') || 0) * 1000 }); }
      }
    }
    return out;
  }
  const cache = new Map();
  // Donus {sure: kesin ad ya da '', maybe: soruda gosterilecek oneri ya da ''}
  function find(media, dur) {
    const none = { sure: '', maybe: '' };
    if (!media) return none;
    if (cache.has(media)) return cache.get(media);
    let got = none;
    try {
      const dir = steamDir(), span = recordedAt(path.basename(media), fs.statSync(media), dur);
      if (dir && span) {
        const all = installed(dir), tools = new Set(all.filter((g) => isTool(g.name)).map((g) => g.id)), games = all.filter((g) => !tools.has(g.id)), log = ['gameprocess_log.previous.txt', 'gameprocess_log.txt'].map((f) => tail(path.join(dir, 'logs', f))).join('\n');
        const id = during(sessions(log, Date.now()).filter((x) => !tools.has(x.id)), span), g = games.find((x) => x.id === id);
        // Steam oyunun acik oldugunu soyluyor ama adi bilinmiyorsa (kaldirilmis oyun) baska ad onerilmez
        // adinda tarih olmayan dosya kayit degil disa aktarilmis video olabilir: o sirada acik olan oyun yalnizca onerilir
        const sure = !!g && NAME_AT.test(path.basename(media));
        got = { sure: sure ? g.name : '', maybe: g ? (sure ? '' : g.name) : id ? '' : maybe(games, span) };
      }
    } catch (e) { /* okunamadi: panel sorar */ }
    cache.set(media, got);
    return got;
  }
  root.ACGAMEFIND = Object.assign({ find }, api);
})(typeof window !== 'undefined' ? window : globalThis);
