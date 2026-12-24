// Kapak (thumbnail) yapici: videonun en iyi anlarindan kare alir, yerel yapay zekaya cizdirir (js/paint.js), yaziyi ve oyunun
// logosunu sahnenin icine yerlestirir (js/scenetext.js) ve 1280x720 kapak secenekleri verir. Secilen tarz ogrenilir (js/coverstyle.js).
(function () {
  'use strict';
  const A = window.ACF, X = window.ACTOOLS, U = window.ACTOOLS_UI, SC = window.ACSCENETEXT, CS = window.ACCOVERSTYLE, P = window.ACPAINT, CP = window.ACCOVERPARTS, SJ = window.ACSUBJECT;
  if (!A || !X || !U || !SC || !CS || !P) return;
  const { $, T, log, S, sourceJob } = A;
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const TW = 1280, TH = 720, N_DEF = 10, FRAME_STEP = 1.5, YT_MAX_BYTES = 2 * 1024 * 1024, JPG_QUALITY = 0.92;
  const BORDER = 14, BORDER_IN = 3, BORDER_COLOR = '#FFD600';
  const CAND_KEY = 'coliezautocut_logocands2', CAND_MAX = 8, CAND_DAYS = 30;
  const SET_KEY = 'coliezautocut_thumb', GAME_KEY = 'coliezautocut_game', LOGO_KEY = 'coliezautocut_logos', LOGO_SIZE_KEY = 'coliezautocut_logosize';
  const LOGO_SIZE_MIN = 40, LOGO_SIZE_MAX = 200, LOGO_SIZE_DEF = 100;
  const logoDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'ColiezAutoCut', 'logos');

  // ---------- oyun adi + logo ----------
  const L = window.ACLOGO;
  const ALIAS = (L && L.ALIAS) || {};
  const logoMap = () => { try { return JSON.parse(localStorage.getItem(LOGO_KEY) || '{}'); } catch (e) { return {}; } };
  const gameKey = (g) => (L ? L.gameKey(g) : String(g || '').trim().toLocaleLowerCase('tr'));

  // Kayit programinin dosya adina yazdigi oyun ("Grand Theft Auto V 2026.12.09 - 21.04.33.mp4"). Baska adlar ("ayda temizlik.mp4") oyun
  // sayilmaz: emin olunmayan ad hicbir yere yazilmaz.
  const RECORDED = /^\s*([^\d\s].{1,60}?)[ _.-]+20\d\d[._-]\d\d[._-]\d\d[ _.-]+\d\d[._-]\d\d/;
  function guessGame(media) {
    const m = media ? path.basename(media).match(RECORDED) : null;
    return L && m ? L.gameFromName(m[1]) : '';
  }
  U.guessGame = guessGame;
  // Her videonun oyunu ayri bulunur. Sira: bu video icin elle yazilan, kaydin dosya adindaki bilinen oyun, kayit sirasinda acik olan oyun
  // (js/gamefind.js), kayit programinin yazdigi ad, sequence / klasor adindaki bilinen oyun. Hicbiri yoksa BOS: baska videonun oyunu asla
  // yazilmaz. Konusmada gecen oyun adi kanit degildir (baska oyundan soz edilmis olabilir): yalnizca soruda onerilir.
  const OWN_KEY = 'coliezautocut_gameown', OWN_MAX = 40;
  const ownGames = () => { try { const a = JSON.parse(localStorage.getItem(OWN_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const videoKey = (media, seqName) => String(media || seqName || '').toLowerCase();
  let typedGame = null;   // kutu henuz hicbir videoyu gostermiyorken yazildi: ilk kullanilan videonun olur
  let shown = null;       // kutunun gosterdigi video {key, name, media}: elle yazilan ad ona aittir, sonra acilan baska videoya gecmez
  let typing = false;     // kisi su an kutuya yaziyor: yazdigi silinmez
  function keepGame(key, name) {
    const rest = ownGames().filter((x) => x[0] !== key);
    localStorage.setItem(OWN_KEY, JSON.stringify([[key, name]].concat(rest).slice(0, OWN_MAX)));
  }
  function gameOf(media, seqName, words) {
    if (!media && !seqName) return '';
    if (!media && shown && shown.name === seqName) media = shown.media;   // yalnizca adi verilen, az once dosyasiyla sorulan video
    const box = $('th_game'), key = videoKey(media, seqName);
    if (typedGame !== null) { keepGame(key, typedGame); typedGame = null; }
    const own = ownGames().find((x) => x[0] === key);
    if (words && words.length) spoken.set(key, spokenGame(words) || '');
    const known = (n) => (L && n ? L.gameFromName(n, true) : '');
    const game = own ? own[1] : known(media && path.basename(media, path.extname(media))) || (window.ACGAMEFIND ? window.ACGAMEFIND.find(media).sure : '') || guessGame(media) || known(seqName) || known(media && path.basename(path.dirname(media))) || '';
    shown = { key, name: String(seqName || ''), media: media || '' };
    if (!typing && box.value.trim() !== game) { box.value = game; logoState = null; $('th_logos').textContent = ''; }   // eski oyunun logo dugmeleri kalmasin
    if (coversShown()) curVideo.game = game;
    return game;
  }
  // Kisinin bu video icin soyledigi ad ('' = ad yazilmasin): bir daha sorulmaz
  function setGame(media, seqName, name) {
    if (!media && !seqName) return '';
    typedGame = null;
    const before = gameKey(curVideo.game);
    keepGame(videoKey(media, seqName), String(name || '').trim());
    const game = gameOf(media, seqName);
    // ekrandaki kapaklar bu videonun: logolari da yeni ada gore degisir (kutuya yazilinca oldugu gibi)
    if (thumbs.length && coversShown() && gameKey(game) !== before && !A.isBusy()) { if (game) searchNow(false); else dropLogo(); }
    return game;
  }
  // Kutudaki ad ekrandaki kapaklarin videosuna mi ait? Baska video acilinca kutu degisir, kapaklar eski videonun kalir.
  // Ad tek basina yetmez (iki projede de "Sequence 01" olabilir): dosya da bu videonun dosyalarindan biri olmali.
  const coversShown = () => !shown || !curVideo.key || shown.key === curVideo.key || (A.baseVideoName(shown.name) === A.baseVideoName(curVideo.name) && (!shown.media || curVideo.files.includes(shown.key)));
  const coverGame = () => (coversShown() ? $('th_game').value.trim() : curVideo.game || '');
  // Sorudaki oneri (kendiliginden yazilmaz)
  const spoken = new Map();
  const hintGame = (media, seqName) => spoken.get(String(media || seqName || '').toLowerCase()) || (window.ACGAMEFIND ? window.ACGAMEFIND.find(media).maybe : '');
  const askedGame = (media, seqName) => ownGames().some((x) => x[0] === String(media || seqName || '').toLowerCase());
  // Konusmada en az 2 kez gecen bilinen oyun adi
  const SPOKEN = Object.assign({ minecraft: 'Minecraft', fortnite: 'Fortnite', valorant: 'VALORANT', roblox: 'Roblox', 'among us': 'Among Us',
    'rocket league': 'Rocket League', 'elden ring': 'ELDEN RING', 'dead by daylight': 'Dead by Daylight', 'phasmophobia': 'Phasmophobia',
    'rust': 'Rust', 'terraria': 'Terraria', 'stardew': 'Stardew Valley', 'subnautica': 'Subnautica', 'cyberpunk': 'Cyberpunk 2077',
    'supermarket simulator': 'Supermarket Simulator', 'repo': 'R.E.P.O.', 'lethal company': 'Lethal Company', 'euro truck': 'Euro Truck Simulator 2' },
  ALIAS);
  function spokenGame(words) {
    const text = ' ' + words.map((w) => String(w.text).toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')).join(' ') + ' ';
    let best = null, bn = 1;
    for (const k of Object.keys(SPOKEN)) {
      const n = text.split(' ' + k + ' ').length - 1;
      if (n > bn) { bn = n; best = SPOKEN[k]; }
    }
    return best;
  }
  // Logo adaylari (internetten bulunan dosyalar) oyun basina saklanir; "Baska logo" ile aralarinda gezilir
  const candMap = () => { try { return JSON.parse(localStorage.getItem(CAND_KEY) || '{}'); } catch (e) { return {}; } };
  const saveCand = (m) => localStorage.setItem(CAND_KEY, JSON.stringify(m));
  // Donus: { files: [yol...], idx } - kullanicinin sectigi dosya her zaman ilk
  async function logoCands(game, fresh) {
    const k = gameKey(game);
    if (!k) return { files: [], idx: 0 };
    const own = logoMap()[k];
    const m = candMap();
    let c = m[k];
    const ok = c && !fresh && Date.now() - c.at < CAND_DAYS * 864e5 && c.files.every((f) => fs.existsSync(f));
    if (!ok) {
      let found = [];
      if (L) {
        try {
          found = await L.findLogos(game, { dir: logoDir, max: CAND_MAX, log: (t) => log('ℹ logo ' + t) });
        } catch (e) { log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message); }
      }
      const old = c && c.files.filter((f) => fs.existsSync(f)).length ? c : null;
      c = !found.length && old ? old : { files: found.map((x) => x.file), src: found.map((x) => `${x.source}: ${x.title}`), idx: (c && c.idx) || 0, at: Date.now() };
      if (c.idx >= c.files.length) c.idx = 0;
      if (found.length) { m[k] = c; saveCand(m); }
    }
    const files = (own && fs.existsSync(own) ? [own] : []).concat(c.files);
    return { files, src: (own ? [T('senin seçtiğin')] : []).concat(c.src || []), idx: Math.min(c.idx || 0, files.length) };
  }
  // Hicbir kaynakta logo yoksa: oyunun adindan yazi logosu (her zaman bir logo olur)
  function textLogo(game) {
    const cv = document.createElement('canvas');
    const name = String(game).trim(), words = (/[çğıöşüÇĞİÖŞÜ]/.test(name) ? name.toLocaleUpperCase('tr') : name.toUpperCase()).split(/\s+/);   // Minecraft -> MINECRAFT (noktali İ olmaz)
    const lines = words.length > 2 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [words.join(' ')];
    const size = 110, pad = 24, g0 = cv.getContext('2d');
    g0.font = `${size}px Impact, 'Arial Black', sans-serif`;
    const w = Math.max(...lines.map((l) => g0.measureText(l).width));
    cv.width = Math.ceil(w + pad * 2); cv.height = Math.ceil(lines.length * size * 1.02 + pad * 2);
    const g = cv.getContext('2d');
    g.font = `${size}px Impact, 'Arial Black', sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
    lines.forEach((l, i) => {
      const y = pad + i * size * 1.02;
      g.lineWidth = size * 0.18; g.strokeStyle = '#000'; g.strokeText(l, cv.width / 2, y);
      g.fillStyle = i ? '#FFD600' : '#FFFFFF'; g.fillText(l, cv.width / 2, y);
    });
    cv.isText = true;
    return cv;
  }

  // ---------- kapak yazisi ----------
  const MAX_LINE = 18;
  const trimWords = X.trimWords;
  // Yerel model yoksa: anin konusmasindan en vurucu kisa cumle (kufurlu satirlar alinmaz), iki satira bolunur
  function textFor(item, vr) {
    const l = U.momentLine(vr, item.s, item.e, MAX_LINE * 2);
    if (!l) return ['', ''];
    const parts = window.ACSHCOVER ? window.ACSHCOVER.splitLines(l) : [l];
    return [trimWords(parts[0] || '', MAX_LINE), trimWords(parts[1] || '', MAX_LINE)];
  }

  // ---------- kare ----------
  function loudestAt(item, vr) {
    if (item.hit != null) item = { s: item.hit - 1.5, e: item.hitEnd + 2.5 };   // vurucu cumlenin cevresi
    const lv = vr.lv, step = 1 / A.WIN;
    let bi = Math.floor((item.s + (item.e - item.s) / 2) * step), bv = -Infinity;
    for (let i = Math.floor((item.s + 1) * step); i < Math.min(lv.length, Math.floor((item.e - 1) * step)); i += 10) {
      if (lv[i] > bv) { bv = lv[i]; bi = i; }
    }
    return bi / step + 0.25; // tepkiden hemen sonraki kare
  }
  // Yatay kaynak: tam kare doldurulur (kirpilir). Dikey kaynak (telefon kaydi): ortadan kirpmak kafayi / yaziyi keserdi,
  // goruntunun tamami bulanik arka planin ortasina oturtulur.
  async function frameFilter(media, input, outLabel) {
    const pr = await A.probeMedia(media);
    const portrait = !!(pr && pr.video && pr.video.h > pr.video.w);
    if (!portrait) return `[${input}]scale=${TW}:${TH}:force_original_aspect_ratio=increase,crop=${TW}:${TH}[${outLabel}]`;
    return `[${input}]split[${outLabel}b][${outLabel}f];[${outLabel}b]scale=${TW}:${TH}:force_original_aspect_ratio=increase,crop=${TW}:${TH},boxblur=20:2,eq=brightness=-0.08[${outLabel}g];` +
      `[${outLabel}f]scale=-2:${TH}[${outLabel}p];[${outLabel}g][${outLabel}p]overlay=(W-w)/2:0[${outLabel}]`;
  }
  async function grabFrame(vr, t, file, later) {
    const p = U.piecesOf(vr.pic || vr.f.clips, t, t + 0.1)[0];
    if (!p) throw new Error(T('Bu aralıkta klip yok.'));
    try { fs.unlinkSync(file); } catch (e) { /* yok */ }   // ffmpeg bos donerse onceki karenin dosyasi bu kare sanilmasin
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-ss', Math.max(0, p.m0 + (later || 0)).toFixed(3), '-i', p.media,
      '-filter_complex', await frameFilter(p.media, '0:v', 'o'), '-map', '[o]', '-frames:v', '1', '-q:v', '2', file]);
    if (r.code !== 0 || !fs.existsSync(file)) throw new Error(T('Kare alınamadı: ') + String(r.text).slice(-200));
    return file;
  }
  // Ayni anin cevresindeki adaylar TEK ffmpeg sureciyle (her aday ayri giris ve cikis): aday basina surec acmaktan hizli.
  // Donus: alinabilen dosyalar (sirasi korunur, alinamayan null)
  async function grabFrames(vr, times, base) {
    const ins = [], fc = [], outs = [], files = times.map(() => null), idx = [];
    for (let i = 0; i < times.length; i++) {
      const p = U.piecesOf(vr.pic || vr.f.clips, times[i], times[i] + 0.1)[0];
      if (!p) continue;
      const k = idx.length, file = `${base}_${i}.jpg`;
      try { fs.unlinkSync(file); } catch (e) { /* yok: yarida kalan calismanin karesi bu kare sanilmasin */ }
      ins.push('-ss', p.m0.toFixed(3), '-i', p.media);
      fc.push(await frameFilter(p.media, `${k}:v`, `o${k}`));
      outs.push('-map', `[o${k}]`, '-frames:v', '1', '-q:v', '2', file);
      idx.push([i, file]);
    }
    if (!idx.length) return files;
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', ...ins, '-filter_complex', fc.join(';'), ...outs]);
    if (r.code !== 0) { // bir aday bozuksa tek tek (eski yol)
      for (const [i, file] of idx) { try { files[i] = await grabFrame(vr, times[i], file); } catch (e) { /* aday atlanir */ } }
      return files;
    }
    for (const [i, file] of idx) if (fs.existsSync(file)) files[i] = file;
    return files;
  }
  // Karenin canliligi: parlaklik ve kontrast (karanlik / bulanik / duz kareler elenir)
  function liveliness(img) {
    const c = document.createElement('canvas'), W = 64, H = 36;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    let sum = 0, sq = 0, n = 0, sat = 0;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      sum += y; sq += y * y; n++;
      sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    }
    const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
    return sd + 0.35 * Math.min(mean, 150) + 0.25 * (sat / n);
  }
  // Netlik + pozlama + ortadaki ayrinti (Shorts kapagiyla ayni olcu); yoksa eski canlilik olcusu
  function framePixels(img) {
    const c = document.createElement('canvas'), W = 192, H = 108;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    return { data: g.getImageData(0, 0, W, H).data, W, H };
  }
  // tepki aninin cevresinde 6 + anin geneline yayilmis 6 aday: aksiyonun en net, en iyi kadrajli karesi secilir.
  // Yakindaki karelerin hepsi harita / menu ise genis adaylardan gercek oyun goruntusu bulunur.
  const FRAME_OFFSETS = [-2.0, -1.0, -0.4, 0.3, 1.0, 1.8];
  const PROBE_SEC = 0.5, PROBE_MAX = 8, SECOND_GAP = 1.2;
  const WIDE = 6, WIDE_COST = 6, WIDE_MIN_GAP = 2.2;
  const wideTimes = (item, t) => Array.from({ length: WIDE }, (_, i) => item.s + ((item.e - item.s) * (i + 0.5)) / WIDE).filter((x) => Math.abs(x - t) > WIDE_MIN_GAP);
  async function bestFrame(vr, t, base, item) {
    const C = window.ACSHCOVER, cands = [];
    const times = FRAME_OFFSETS.map((o) => Math.max(0, t + o)).concat(item ? wideTimes(item, t) : []);
    const files = await grabFrames(vr, times, base);
    for (let i = 0; i < times.length; i++) {
      if (!files[i]) continue;
      try {
        const img = await loadImg(files[i]);
        cands.push(Object.assign({ img, file: files[i], t: times[i], cost: i < FRAME_OFFSETS.length ? 0 : WIDE_COST }, framePixels(img)));
      } catch (e) { /* bu aday atlanir */ }
    }
    if (!cands.length) throw new Error(T('Kare alınamadı: ') + path.basename(base));
    const still = C && C.stillPenalties ? C.stillPenalties(cands) : cands.map(() => 0);
    const pts = cands.map((c, i) => (C && C.frameScore ? C.frameScore(c.data, c.W, c.H) : liveliness(c.img)) - still[i] - c.cost);
    // en iyi kareden baslayarak: yarim saniye once ya da sonra goruntu hic degismediyse menu / harita ekranidir, siradakine gecilir
    const order = cands.map((c, i) => i).sort((a, b) => pts[b] - pts[a]);
    // ayni an icin ikinci kapak baska kareden yapilir
    const pick = (i) => { const o = order.find((j) => Math.abs(cands[j].t - cands[i].t) > SECOND_GAP && !still[j]); return { img: cands[i].img, t: cands[i].t, cands: cands.map((c, j) => ({ img: c.img, file: c.file, t: c.t, data: c.data, W: c.W, H: c.H, pts: pts[j], bad: !!still[j] })), second: o === undefined ? null : { img: cands[o].img, t: cands[o].t } }; };
    if (C && C.stillPenalties) {
      let calm = -1;   // kamerasi duran ilk aday (konusma ekrani): oyun surerken cekilmis kare yoksa o kullanilir
      for (const i of order.slice(0, PROBE_MAX)) {
        checkCancel();
        const c = cands[i], file = `${base}_s.jpg`;
        let still1 = false;
        for (const sec of [PROBE_SEC, -PROBE_SEC]) {
          try { c.probe = framePixels(await loadImg(await grabFrame(vr, c.t, file, sec))).data; } catch (e) { continue; }
          if (C.stillPenalties([c])[0]) { still1 = true; break; }
        }
        if (still1) continue;
        if (!c.probe || !SJ.fixedCamera(c.data, c.probe, c.W, c.H)) return pick(i);
        if (calm < 0) calm = i;
      }
      if (calm >= 0) return pick(calm);
    }
    return Object.assign(pick(order[0]), { still: !!(C && C.stillPenalties) });   // butun adaylar durgun: menu / harita ekrani
  }
  // ---------- karakterin onden gorundugu anlar ----------
  // Once anin kendi karelerine, sonra butun videoya bakilir. Yuz, Windows'un yuz bulucusuyla bulunur; yoksa kareler oldugu gibi kalir.
  const SCAN = 36, SCAN_BATCH = 12, FACE_GAP = 12, FACE_TRIES = 14, FACE_PTS = 60, FACE_FULL = 0.12;
  async function scanVideo(vr, base, used) {
    const end = vr.end || 0, out = [];
    if (end < 20) return out;
    const times = Array.from({ length: SCAN }, (_, i) => end * (SPARE_FROM + (SPARE_TO - SPARE_FROM) * (i + 0.5) / SCAN)).filter((t) => used.every((u) => Math.abs(u - t) > SECOND_GAP));
    for (let k = 0; k < times.length; k += SCAN_BATCH) {
      checkCancel();
      const part = times.slice(k, k + SCAN_BATCH), files = await grabFrames(vr, part, `${base}_${k}`);
      for (let i = 0; i < part.length; i++) if (files[i]) out.push({ file: files[i], t: part[i] });
    }
    return out;
  }
  // Donus: her anin kendi yuzlu karesi (s.front) ve butun videodan yedekler; ikisi de placeFaces'te 'ayni karakter mi' denetiminden gecer
  async function preferFaces(vr, shots, base) {
    const own = shots.flatMap((s, k) => (s.cands || []).filter((c) => !c.bad).map((c) => Object.assign({ shot: k }, c)));
    const pool = own.concat(await scanVideo(vr, base, own.map((c) => c.t))), seen = await P.faces(pool.map((c) => c.file));
    const best = SJ.bestFaces(pool.map((c, i) => ({ t: c.t, faces: seen[i] })));
    const plain = pool.filter((c, i) => !best[i] && !(seen[i] || []).length && c.shot === undefined), views = [];   // yuzsuz kareler: oyuncunun arkadan gorunusu
    for (let i = 0; i < Math.min(VIEWS, plain.length); i++) {
      const c = plain[Math.floor(i * plain.length / Math.min(VIEWS, plain.length))];
      try { views.push({ img: c.img || await loadImg(c.file), t: c.t }); } catch (e) { /* bu kare atlanir */ }
    }
    // menu / harita ekrani karakterin gorunusu sayilmaz
    const alive = [];
    for (const c of views) {
      checkCancel();
      try { Object.assign(c, framePixels(c.img), { probe: framePixels(await loadImg(await grabFrame(vr, c.t, `${base}_p.jpg`, PROBE_SEC))).data }); } catch (e) { continue; }
      if (!(window.ACSHCOVER && window.ACSHCOVER.stillPenalties([c])[0])) alive.push(c);
    }
    const list = [];
    for (let i = 0; i < pool.length; i++) {
      if (!best[i]) continue;
      const c = pool[i];
      try {
        if (!c.img) Object.assign(c, { img: await loadImg(c.file) });
        if (!c.data) { Object.assign(c, framePixels(c.img)); c.pts = window.ACSHCOVER ? window.ACSHCOVER.frameScore(c.data, c.W, c.H) : 0; }
        list.push(Object.assign(c, { face: best[i], rank: c.pts + FACE_PTS * Math.min(1, best[i].w / FACE_FULL) }));
      } catch (e) { /* bu kare atlanir */ }
    }
    list.sort((a, b) => b.rank - a.rank);
    // menu / harita ekrani ve kareye yapistirilmis fotograf elenir
    const real = async (c) => {
      try { c.probe = framePixels(await loadImg(await grabFrame(vr, c.t, `${base}_p.jpg`, PROBE_SEC))).data; } catch (e) { return true; }
      return !(window.ACSHCOVER && window.ACSHCOVER.stillPenalties([c])[0]) && !SJ.pasted(c.data, c.probe, c.W, c.H, c.face);
    };
    const used = [], free = (c) => used.every((t) => Math.abs(t - c.t) > SECOND_GAP);
    for (let k = 0; k < shots.length; k++) {
      for (const c of list.filter((x) => x.shot === k).slice(0, 3)) {
        checkCancel();
        if (!(await real(c))) continue;
        shots[k].front = c; used.push(c.t);
        break;
      }
    }
    const alts = [];
    let tries = 0;
    for (const c of list) {
      if (alts.length >= shots.length || tries >= FACE_TRIES) break;
      if (!free(c) || alts.some((a) => Math.abs(a.t - c.t) < FACE_GAP)) continue;
      checkCancel(); tries++;
      if (await real(c)) alts.push(c);
    }
    return { alts, views: alive };
  }
  const VIEWS = 8, SAME_GAP = 0.3;   // sn: bundan yakin iki kare ayni gorseldir
  // Baska andan gelen yuz, oyuncunun kendi karakteri mi: kiyafet renkleri videodaki karakterle karsilastirilir (konusulan kisi kapaga gecmesin)
  async function placeFaces(shots, { alts, views }) {
    const fronts = shots.map((s) => s.front).filter(Boolean), all = fronts.concat(alts), isFace = (c) => all.some((f) => Math.abs(f.t - c.t) < 0.3);
    const frames = shots.flatMap((s) => [s, s.second]).filter((c) => c && c.img), faceless = frames.filter((c) => !isFace(c));
    const colorsOf = (img) => { const f = P.located(img); return f && f.colors; }, find = (list) => P.locate(list.map((c) => ({ img: c.img, face: c.face })), 'th_stat');
    // oyuncunun karakteri: yuzu gorunmeyen (arkadan / yandan) karelerde ortada duran kisi. Anlarin kendi kareleri yetmezse videonun her yerinden ornek alinir
    await find(faceless.concat(all));
    const looksOf = (list) => list.map((c) => colorsOf(c.img)).filter(Boolean);
    let looks = looksOf(faceless), extra = [];
    if (SJ.ownLook(looks).length < Math.max(2, faceless.length)) { extra = views; await find(extra); looks = looks.concat(looksOf(extra)); }
    const me = SJ.ownLook(looks), own = SJ.judge(looks), ok = (c) => own(colorsOf(c.img));
    if (window.__ACF_DEBUG) window.__yuz = { faceless: faceless.concat(extra), all, me, colorsOf };
    // eski kare ikinci kapaga kalir; yeni kareyle ayni anin karesiyse kalmaz (ayni gorsel iki kapakta olmasin)
    const far = (a, b) => Math.abs(a.t - b.t) > SECOND_GAP, taken = (c, s) => shots.some((o) => o !== s && [o, o.second].some((f) => f && !far(f, c)));
    const put = (s, c) => Object.assign(s, { second: far(s, c) ? { img: s.img, t: s.t } : s.second && far(s.second, c) ? s.second : null, img: c.img, t: c.t, face: c.face, still: false });
    shots.forEach((s) => { if (s.front && ok(s.front)) put(s, s.front); });
    const rest = alts.filter(ok);
    shots.filter((s) => !s.face).forEach((s) => { const k = rest.findIndex((c) => !taken(c, s)); if (k >= 0) put(s, rest.splice(k, 1)[0]); });
    // karakterin hic gorunmedigi kare (harita, manzara, baska biri): yerine karakterin gorundugu en yakin an
    if (me.length < 2) return;
    const seen = extra.filter(ok).filter((c) => !frames.some((f) => Math.abs(f.t - c.t) < SECOND_GAP));
    const swap = (f) => { if (!f || f.face || ok(f) || !seen.length) return; const c = seen.reduce((x, y) => (Math.abs(y.t - f.t) < Math.abs(x.t - f.t) ? y : x)); seen.splice(seen.indexOf(c), 1); Object.assign(f, { img: c.img, t: c.t, still: false }); };
    shots.forEach(swap); shots.forEach((s) => swap(s.second));
  }
  // Anin kendisi hep menude gectiyse (ya da ikinci kare yoksa) videonun baska yerlerinden hareketli kareler: iyiden kotuye, birbirinden uzak
  const SPARES = 12, SPARE_FROM = 0.04, SPARE_TO = 0.94;
  async function spareFrames(vr, base, used) {
    const C = window.ACSHCOVER, end = vr.end || 0, out = [];
    if (!C || !C.frameScore || end < 20) return out;
    const times = Array.from({ length: SPARES }, (_, i) => end * (SPARE_FROM + (SPARE_TO - SPARE_FROM) * (i + 0.5) / SPARES)).filter((t) => used.every((u) => Math.abs(u - t) > SECOND_GAP));
    const files = await grabFrames(vr, times.flatMap((t) => [t, t + PROBE_SEC]), base);
    for (let i = 0; i < times.length; i++) {
      if (!files[2 * i] || !files[2 * i + 1]) continue;
      try {
        const img = await loadImg(files[2 * i]), c = Object.assign({ img, t: times[i], probe: framePixels(await loadImg(files[2 * i + 1])).data }, framePixels(img));
        if (!C.stillPenalties([c])[0]) out.push({ img, t: c.t, pts: C.frameScore(c.data, c.W, c.H) });
      } catch (e) { /* aday atlanir */ }
    }
    return out.sort((a, b) => b.pts - a.pts);
  }
  const loadImg = (file) => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error(T('Görsel açılamadı: ') + path.basename(file)));
    im.src = A.fileUrlOf(file) + '?' + Date.now();
  });

  // ---------- ayarlar (butun kapaklara uygulanir, hatirlanir) ----------
  const FONTS = {
    impact: 'Impact, "Arial Black", sans-serif',
    arialblack: '"Arial Black", Impact, sans-serif',
    bahnschrift: '"Bahnschrift SemiBold Condensed", Bahnschrift, Impact, sans-serif',
    segoe: '"Segoe UI Black", "Arial Black", sans-serif'
  };
  const SET_IDS = ['th_n', 'th_ai', 'th_font', 'th_tsize', 'th_own', 'th_owncol', 'th_fog', 'th_tilt', 'th_upper', 'th_bright', 'th_contrast', 'th_sat', 'th_zoom', 'th_vigs', 'th_tint',
    'th_ep', 'th_epno', 'th_eppre', 'th_eppos', 'th_epsize',
    'th_glow', 'th_glowcol', 'th_glowk', 'th_mark', 'th_mcol', 'th_msize', 'th_logosize', 'th_logoalpha', 'th_frame', 'th_fcol', 'th_fw', 'th_fmt'];
  const num = (id, def) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : def; };
  let ST = null;
  function readSettings() {
    ST = {
      font: FONTS[$('th_font').value] || FONTS.segoe,
      ts: num('th_tsize', 100) / 100,
      own: $('th_own').checked ? $('th_owncol').value : '', fog: num('th_fog', 100) / 100,
      tilt: (num('th_tilt', 0) * Math.PI) / 180,
      bright: num('th_bright', 100), contrast: num('th_contrast', 100), sat: num('th_sat', 100),
      zoom: num('th_zoom', 100) / 100, vig: num('th_vigs', 15) / 100, tint: num('th_tint', 0) / 100,
      upper: $('th_upper').checked,
      mark: $('th_mark').value, mcol: $('th_mcol').value || '#FF2A2A', msize: num('th_msize', 100) / 100,
      logoAlpha: num('th_logoalpha', 100) / 100,
      ep: $('th_ep').checked, epPos: $('th_eppos').value, epSize: num('th_epsize', 100) / 100, epPre: $('th_eppre').value,
      frame: $('th_frame').checked, fcol: $('th_fcol').value || BORDER_COLOR, fw: num('th_fw', BORDER)
    };
    return ST;
  }

  // Paneldeki kaydiricilar; videodaki ham kareye ek olarak otomatik canlandirma (yapay zekanin cizdigi resim zaten islenmis gelir)
  const RAW_CONTRAST = 1.1, RAW_SAT = 1.2;
  function filterOf(d) {
    if (d.pic) return `brightness(${ST.bright}%) contrast(${ST.contrast}%) saturate(${ST.sat}%)`;
    if (!d.grade) d.grade = window.ACSHCOVER ? window.ACSHCOVER.autoGrade(framePixels(d.frame).data) : { b: 100, c: 100, s: 100 };
    return `brightness(${ST.bright}%) contrast(${ST.contrast * RAW_CONTRAST}%) saturate(${ST.sat * RAW_SAT}%) brightness(${d.grade.b}%) contrast(${d.grade.c}%) saturate(${d.grade.s}%)`;
  }

  // ---------- cizim ----------
  const HUD_ZOOM = 1.2, CROP_X = 0.62, CROP_Y = 0.25;
  // Logo boyutu (%): paneldeki kaydiricidan, butun kapaklara uygulanir
  const logoScale = () => {
    const v = Number($('th_logosize') && $('th_logosize').value) || LOGO_SIZE_DEF;
    return Math.min(LOGO_SIZE_MAX, Math.max(LOGO_SIZE_MIN, v)) / 100;
  };
  function drawFrame(g) {
    const B = ST.fw;
    if (!(B > 0)) return;
    g.lineWidth = B; g.strokeStyle = ST.fcol;
    g.strokeRect(B / 2, B / 2, TW - B, TH - B);
    g.lineWidth = BORDER_IN; g.strokeStyle = '#000';
    g.strokeRect(B + BORDER_IN / 2, B + BORDER_IN / 2, TW - 2 * B - BORDER_IN, TH - 2 * B - BORDER_IN);
  }
  function drawVignette(g, k) {
    const gr = g.createRadialGradient(TW / 2, TH / 2, TH * 0.35, TW / 2, TH / 2, TW * 0.62);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${(0.5 * k).toFixed(2)})`);
    g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
  }
  // Sicak (+) / soguk (-) renk tonu
  function drawTint(g, k) {
    g.save();
    g.globalCompositeOperation = 'soft-light';
    g.fillStyle = k > 0 ? `rgba(255,140,0,${(0.7 * k).toFixed(2)})` : `rgba(0,110,255,${(-0.7 * k).toFixed(2)})`;
    g.fillRect(0, 0, TW, TH);
    g.restore();
  }
  // Isaret: kirmizi daire ya da ok (suruklenebilir, d.mOff). Kutusu d.mBox
  const MARK_X = TW * 0.5, MARK_Y = TH * 0.45, MARK_R = 95;
  function drawMark(g, d) {
    d.mBox = null;
    if (ST.mark === 'none') return;
    const cx = MARK_X + d.mOff.x, cy = MARK_Y + d.mOff.y, r = MARK_R * ST.msize;
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 10;
    if (ST.mark === 'circle') {
      for (const [col, lw] of [['#000', 22 * ST.msize], [ST.mcol, 13 * ST.msize]]) {
        g.lineWidth = lw; g.strokeStyle = col;
        g.beginPath(); g.ellipse(cx, cy, r * 1.25, r, -0.08, 0, Math.PI * 2); g.stroke();
      }
      d.mBox = { x: cx - r * 1.3, y: cy - r * 1.05, w: r * 2.6, h: r * 2.1 };
    } else {
      // ok: sag usten hedefe (cx, cy) dogru
      const L = r * 2.2, a = Math.PI * 0.75, tx = cx, ty = cy;
      const sx = tx - Math.cos(a) * L, sy = ty + Math.sin(a) * L * -1;
      const head = r * 0.75, ang = Math.atan2(ty - sy, tx - sx);
      const hp = (s2) => [tx - head * Math.cos(ang + s2), ty - head * Math.sin(ang + s2)];
      for (const [col, lw] of [['#000', 34 * ST.msize], [ST.mcol, 22 * ST.msize]]) {
        g.lineWidth = lw; g.strokeStyle = col;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty);
        const [h1x, h1y] = hp(0.5), [h2x, h2y] = hp(-0.5);
        g.moveTo(h1x, h1y); g.lineTo(tx, ty); g.lineTo(h2x, h2y);
        g.stroke();
      }
      d.mBox = { x: Math.min(sx, tx) - 30, y: Math.min(sy, ty) - 30, w: Math.abs(tx - sx) + 60, h: Math.abs(ty - sy) + 60 };
    }
    g.restore();
  }
  const caseOf = (t) => {
    const v = String(t || '').trim();
    if (ST.upper) return v.toLocaleUpperCase('tr');
    const low = v.toLocaleLowerCase('tr');
    return low.charAt(0).toLocaleUpperCase('tr') + low.slice(1);
  };
  // Kapak: resim + renk ayarlari, sonra logo ve yazi sahnenin icine (karakterin arkasina), en ustte numara ve cerceve
  function render(cv, d) {
    const g = cv.getContext('2d'), src = d.pic || d.frame;
    if (!ST) readSettings();
    g.clearRect(0, 0, TW, TH);
    // ham karede hafif yakinlastirma: oyunun alt kosedeki yazilari / haritasi kadrajdan cikar
    const zoom = (d.pic ? 1 : HUD_ZOOM) * ST.zoom, sw = src.width / zoom, sh = src.height / zoom;
    g.save();
    g.filter = filterOf(d);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, (src.width - sw) * (d.pic ? 0.5 : CROP_X), (src.height - sh) * (d.pic ? 0.5 : CROP_Y), sw, sh, 0, 0, TW, TH);
    g.restore();
    if (ST.tint) drawTint(g, ST.tint);
    if (ST.vig > 0) drawVignette(g, ST.vig);
    drawMark(g, d);
    const res = SC.draw(g, { img: src, W: TW, H: TH, subject: P.subjectFor(d, TW, TH, zoom), glow: P.glowOf(d), lines: d.text.map(caseOf), parts: d.parts, style: d.fx, color: ST.own, font: ST.font, scale: ST.ts, tilt: ST.tilt,
      spot: d.spot >= 0 ? d.spot : undefined, off: d.tOff, seed: d.seed, fog: ST.fog, logo: d.logo ? { img: d.logo, scale: logoScale() * CP.get(d, 'logo').s, alpha: ST.logoAlpha, off: d.lOff } : null });
    d.lBox = res.lBox; d.rBoxes = res.rows; d.at = res.spot;
    drawEpisode(g, d, res);
    if (ST.frame) drawFrame(g);
  }
  // Bolum numarasi rozeti (#3): kose secilir ya da en bos koseye gider; logoyla cakisirsa altina / ustune kayar
  const EP_SIZE = 118;
  let autoEp = { name: '', n: 0 }, curVideo = { name: '', media: '' };
  const epFromName = (s) => { const m = /(?<!\p{L})(?:b[öo]l[üu]m|episode|ep|part|#)[\s._-]*(\d{1,4})(?!\d)/iu.exec(String(s || '')); return m ? +m[1] : 0; };
  function episodeNo() {
    const own = Math.floor(num('th_epno', 0)) || Math.floor(+($('m_episode') && $('m_episode').value) || 0);
    return own || (autoEp.name && autoEp.name === curVideo.name && autoEp.n) || epFromName(path.basename(curVideo.media || '')) || epFromName(curVideo.name);
  }
  function drawEpisode(g, d, res) {
    d.eBox = null;
    const no = ST.ep ? episodeNo() : 0, q = CP.get(d, 'no'), t = q.t.trim() || (no ? ST.epPre + no : '');
    if (!ST.ep || !t) return;
    const o = { img: d.pic || d.frame, W: TW, H: TH, text: t, size: Math.round(EP_SIZE * ST.epSize * q.s), tilt: (q.tilt * Math.PI) / 180, font: ST.font, style: q.fx || d.fx, color: q.col || (q.fx ? '' : ST.own), seed: d.seed }, off = d.eOff || { x: 0, y: 0 };
    const { w, h } = SC.tagSize(g, o);
    const c0 = ST.epPos === 'auto' ? SC.bestCorner(w, h, TW, TH, [res.box, res.lBox], res.subject) : Object.assign(SC.cornerAt(ST.epPos, w, h, TW, TH), { pos: ST.epPos }), pos = c0.pos, x = c0.x;
    let y = c0.y;
    const b = d.lBox;
    if (b && x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y) y = pos[1] === 't' ? b.y + b.h + 14 : b.y - h - 14;
    SC.tag(g, o, x + off.x, y + off.y);
    d.eBox = { x: x + off.x - 8, y: y + off.y - 8, w: w + 16, h: h + 16 };
  }
  // Baslik ve aciklama adimi kanaldan siradaki numarayi bulunca kapaklar da yenilenir
  function setEpisode(name, n) {
    autoEp = { name: String(name || ''), n: +n || 0 };
    if (ST && ST.ep && thumbs.length && autoEp.name === curVideo.name) rerenderAll();
  }
  // ---------- arayuz ----------
  let thumbs = [], selected = 0, thDir = null, lastVr = null;
  const N_SPOTS = SC.spotsOf(false).length;
  function renderList() {
    const box = $('th_list');
    box.textContent = '';
    thumbs.forEach((d, k) => {
      const cv = document.createElement('canvas');
      cv.width = TW; cv.height = TH; cv.className = 'thumb' + (k === selected ? ' on' : '');
      render(cv, d);
      cv.title = `${T('Öneri')} ${k + 1} · ${A.ytTime(d.t)}`;
      cv.onmousedown = (ev) => startDrag(ev, k);
      d.cv = cv;
      const cell = document.createElement('div'), tick = document.createElement('label'), cb = document.createElement('input');
      cell.className = 'thpick'; tick.className = 'thtick'; cb.type = 'checkbox'; cb.checked = !!d.exp;
      tick.title = T('Dışa aktarılacaklara ekle ya da çıkar');
      cb.onchange = () => { d.exp = cb.checked; pickUi(); };
      d.tick = cb;
      tick.append(cb, document.createTextNode(String(k + 1)));
      cell.append(cv, tick);
      box.appendChild(cell);
    });
    pickUi();
    $('th_edit').style.display = thumbs.length ? 'block' : 'none';
  }
  // Yalnizca isaretlenen kapaklar dosyaya cikar
  function pickUi() {
    const n = thumbs.filter((d) => d.exp).length;
    thumbs.forEach((d) => { if (d.tick) { d.tick.checked = !!d.exp; d.tick.closest('.thpick').classList.toggle('sel', !!d.exp); } });
    $('th_save').textContent = n ? `${T('Seçtiklerimi kaydet')} (${n})` : T('Seçtiklerimi kaydet');
    $('th_save').disabled = !n && !thumbs.some((d) => d.saved);   // son isaret kalkinca kayitli dosya da silinebilsin
  }
  function select(k) {
    selected = k;
    const d = thumbs[k];
    $('th_l1').value = d.text[0]; $('th_l2').value = d.text[1];
    renderAlts(d);
    ed.sync();
    thumbs.forEach((x, i) => x.cv && x.cv.classList.toggle('on', i === k));
  }
  // yerel modelin yazdigi diger secenekler: tikla, kapaga gelsin
  function renderAlts(d) {
    const box = $('th_alts');
    if (!box) return;
    box.textContent = '';
    for (const o of d.alts || []) {
      const b = document.createElement('button');
      b.className = 'sec';
      b.textContent = o.filter(Boolean).join(' / ');
      b.onclick = () => { d.text = [o[0] || '', o[1] || '']; $('th_l1').value = d.text[0]; $('th_l2').value = d.text[1]; render(d.cv, d); saveThumb(d); };
      box.appendChild(b);
    }
    box.style.display = (d.alts || []).length ? '' : 'none';
  }
  // Kapagin ustunde surukle: logoya basilirsa logo, baska yere basilirsa yazi tasinir
  function startDrag(ev, k) {
    ev.preventDefault();
    select(k);
    thumbs[k].exp = true; pickUi();
    P.learn(curVideo.media || curVideo.name, thumbs[k], coverGame());   // tiklanan kapagin tarzi ogrenilir
    const d = thumbs[k], cv = d.cv, r = cv.getBoundingClientRect(), sc = TW / r.width;
    const px = (ev.clientX - r.left) * sc, py = (ev.clientY - r.top) * sc;
    const b = d.lBox;
    const inBox = (q) => q && px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h;
    const key = inBox(d.mBox) ? 'mOff' : inBox(d.eBox) ? 'eOff' : inBox(b) ? 'lOff' : 'tOff', line = key === 'tOff' ? ed.grab(d, px, py) : '';
    if (key === 'eOff') ed.part('no'); else if (key === 'lOff') ed.part('logo');
    const o0 = Object.assign({ x: 0, y: 0 }, line ? CP.get(d, line) : d[key]), x0 = ev.clientX, y0 = ev.clientY;
    let moved = false;
    const move = (e) => {
      const dx = (e.clientX - x0) * sc, dy = (e.clientY - y0) * sc;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      const at = { x: Math.max(-TW, Math.min(TW, o0.x + dx)), y: Math.max(-TH, Math.min(TH, o0.y + dy)) };
      if (line) CP.set(d, line, at); else d[key] = at;
      render(cv, d);
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if (moved) saveThumb(d);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }
  // PNG ya da JPG; YouTube kapak siniri 2 MB
  // Bir kez disa aktarilan kapak sonraki degisikliklerde kendiliginden yenilenir; aktarilmayanlar dosyaya yazilmaz
  function saveThumb(d) {
    if (!d.saved || !d.exp) return '';
    try { return writeThumb(d); } catch (e) { log('⚠ ' + T('Kapak dosyaya yazılamadı') + ': ' + e.message); return ''; }
  }
  // Kapagin dosya numarasi ilk kayitta verilir ve degismez: onceki turda kaydedilen kapagin ustune yazilmaz
  const fileOf = (d, ext) => path.join(d.dir, `kapak_${d.no}.${ext}`);
  function numberOf(d) {
    const taken = (n) => thumbs.some((x) => x !== d && x.no === n && x.dir === d.dir) || ['png', 'jpg'].some((x) => fs.existsSync(path.join(d.dir, `kapak_${n}.${x}`)));
    let n = Math.max(1, thumbs.indexOf(d) + 1);
    while (taken(n)) n++;
    return n;
  }
  function writeThumb(d) {
    fs.mkdirSync(d.dir, { recursive: true });   // klasor bu arada silinmis olabilir
    if (!d.no) d.no = numberOf(d);
    const jpg = $('th_fmt').value === 'jpg';
    const url = jpg ? d.cv.toDataURL('image/jpeg', JPG_QUALITY) : d.cv.toDataURL('image/png');
    const file = fileOf(d, jpg ? 'jpg' : 'png');
    const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    fs.writeFileSync(file, buf);
    const other = fileOf(d, jpg ? 'png' : 'jpg');
    if (fs.existsSync(other)) { try { fs.unlinkSync(other); } catch (e) { /* kalabilir */ } }
    d.big = buf.length > YT_MAX_BYTES;
    return file;
  }
  function saveAll() {
    if (!thDir || !thumbs.length) return [];
    const files = thumbs.map(saveThumb).filter(Boolean);
    if (thumbs.some((d) => d.big)) log('⚠ ' + T('Bazı kapaklar 2 MB\'tan büyük (YouTube sınırı): Kayıt biçimini JPG yap.'));
    return files;
  }
  function exportPicked() {
    if (!thDir) return [];
    thumbs.forEach((d) => {
      if (d.exp) { writeThumb(d); d.saved = true; return; }
      if (!d.saved) return;
      d.saved = false;   // secimden cikarilan: bu calismada yazilan dosyasi da kalkar
      for (const x of ['png', 'jpg']) { try { fs.unlinkSync(fileOf(d, x)); } catch (e) { /* yok */ } }
    });
    pickUi();
    return saveAll();
  }
  let saveTimer = null;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveAll, 700); };
  // Kaydirici surerken yalnizca secili kapak cizilir, digerleri durunca: 10 kapak her adimda bastan cizilmez
  let restTimer = null;
  const REST_WAIT = 160;
  const rerenderAll = () => {
    readSettings();
    if (thumbs[selected]) render(thumbs[selected].cv, thumbs[selected]);
    clearTimeout(restTimer);
    restTimer = setTimeout(() => { thumbs.forEach((d, k) => { if (k !== selected) render(d.cv, d); }); saveSoon(); }, REST_WAIT);
  };
  // step: 0 = kayitli secim, 1 = siradaki aday. Son secenek her zaman yazi logosu.
  let logoState = null;
  async function setLogo(game, step, fresh, pick) {
    if (!logoState || logoState.game !== gameKey(game) || fresh) {
      $('th_logo').textContent = T('aranıyor...');
      const found = await logoCands(game, fresh);
      logoState = Object.assign({ game: gameKey(game) }, found);
    }
    const st = logoState, n = st.files.length + 1; // + yazi logosu
    if (step) st.idx = (st.idx + step) % n;
    if (pick != null) st.idx = Math.min(pick, n - 1);
    try { return await currentLogo(game, st, n, !step && pick == null); } finally { renderLogos(game); }
  }
  // logoState: bu arada baska oyuna gecilirse degisir, o yuzden kendi kopyasiyla calisir
  async function currentLogo(game, logoState, n, auto) {
    for (let tries = 0; tries < n; tries++) {
      const i = logoState.idx;
      if (i >= logoState.files.length) {
        $('th_logo').textContent = logoState.files.length ? T('yazı logosu') : T('bulunamadı, yazı logosu kullanılıyor');
        rememberIdx(game, i);
        return textLogo(game);
      }
      try {
        const img = await loadImg(logoState.files[i]);
        // otomatik secimde arka plani dolu (seffaf olmayan) logo atlanir; elle gezilirken gosterilir
        const mine = i === 0 && logoState.files[0] === logoMap()[gameKey(game)];   // kendi sectigi dosya oldugu gibi kullanilir
        if (auto && !mine && tries < n - 2 && i + 1 < logoState.files.length && opaqueCorners(img)) { logoState.idx = i + 1; continue; }
        $('th_logo').textContent = `${i + 1}/${n} · ${logoState.src[i] || T('bulundu')}`;
        rememberIdx(game, i);
        return img;
      } catch (e) { logoState.idx = (i + 1) % n; }
    }
    return textLogo(game);
  }
  // Bulunan logolar resimli liste: tiklanan butun kapaklara (Shorts dahil) gecer. En sonda oyun adindan yazi logosu.
  function renderLogos(game) {
    const box = $('th_logos');
    if (gameKey($('th_game').value) !== gameKey(game)) return;   // kutuda baska oyun yaziyor
    box.textContent = '';
    if (!logoState || logoState.game !== gameKey(game)) return;
    const add = (el, i, title) => {
      const b = document.createElement('button');
      b.className = 'sec' + (i === logoState.idx ? ' on' : ''); b.title = title;
      b.appendChild(el); b.onclick = () => applyLogo(0, false, i);
      box.appendChild(b);
    };
    logoState.files.forEach((f, i) => { const im = new Image(); im.src = A.fileUrlOf(f); add(im, i, logoState.src[i] || T('bulundu')); });
    const own = document.createElement('span'); own.textContent = T('yazı logosu');
    add(own, logoState.files.length, T('yazı logosu'));
  }
  // Oyun adi yazilirken: benzer oyun adlari onerilir, logolar kendiliginden aranir
  const TYPE_WAIT = 800, TYPE_MIN = 3;
  let typeTimer = null, typeNo = 0;
  function renderSuggest(names) {
    const box = $('th_suggest'), cur = gameKey($('th_game').value);
    box.textContent = '';
    names.filter((n) => gameKey(n) !== cur).forEach((n) => {
      const b = document.createElement('button');
      b.className = 'sec tiny'; b.textContent = n;
      b.onclick = () => { $('th_game').value = n; box.textContent = ''; $('th_game').dispatchEvent(new Event('change')); };
      box.appendChild(b);
    });
  }
  async function autoSearch(withNames) {
    const game = $('th_game').value.trim(), no = ++typeNo;
    if (A.isBusy() || gameKey(game).length < TYPE_MIN - 1) return;
    if (withNames && L && L.suggestGames) L.suggestGames(game).then((n) => { if (no === typeNo) renderSuggest(n); }, () => renderSuggest([]));
    const found = await logoCands(game);
    if (no !== typeNo || A.isBusy()) return;   // bu arada baska ad yazildi ya da is basladi
    logoState = Object.assign({ game: gameKey(game) }, found);
    await applyLogo(0);
  }

  // Dort kose de tamamen opaksa logonun arka plani doludur
  function opaqueCorners(img) {
    try {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const pts = [[1, 1], [img.width - 2, 1], [1, img.height - 2], [img.width - 2, img.height - 2]];
      return pts.every(([x, y]) => g.getImageData(x, y, 1, 1).data[3] > 250);
    } catch (e) { return false; }
  }
  function rememberIdx(game, i) {
    const k = gameKey(game), m = candMap();
    if (m[k]) { m[k].idx = i; saveCand(m); }
  }
  async function applyLogo(step, fresh, pick) {
    const game = $('th_game').value.trim();
    if (!game) { log('⚠ ' + T('Önce oyunun adını yaz.')); return; }
    const logo = await setLogo(game, step, fresh, pick);
    if (gameKey(coverGame()) === gameKey(game)) thumbs.forEach((d) => { d.logo = logo; render(d.cv, d); });   // baska videonun kapaklarina dokunulmaz
    if (window.ACSHCOVER) await window.ACSHCOVER.setLogo(logo, game);
    if (thumbs.length) saveSoon();
  }

  const checkCancel = () => { if (A.isCancelled()) throw new Error(T('İptal edildi.')); };
  const TH_LEN = 30; // kapak anlari 30 sn'lik pencerelerle aranir
  let coverVr = null; // kapak anlari kendi durumunda: Shorts sekmesindeki an listesi degistirilmez
  let workDir = null;
  const dropFrames = () => { if (workDir && fs.existsSync(workDir)) for (const n of fs.readdirSync(workDir)) if (/^_kare_/.test(n)) { try { fs.unlinkSync(path.join(workDir, n)); } catch (e) { /* kalabilir */ } } };
  $('th_go').onclick = () => sourceJob(async (f) => { try { return await makeCovers(f); } finally { dropFrames(); } }, 'th_stat', null, T('Kapaklar hazırlanıyor'));
  // Kapaklari guzellestiren ama sart olmayan adim: hata verirse eldeki karelerle devam edilir, kapaklar kaybolmaz
  async function optional(step, none) {
    try { return await step(); } catch (e) {
      checkCancel();
      if (e && e.cancelled) throw e;
      log('⚠ ' + T('Ek kare aranırken sorun çıktı, alınan karelerle devam ediliyor: ') + e.message);
      return none;
    }
  }
  // Elle yazilan bolum numarasi yazildigi videonundur: ayni numara sonraki videonun kapaklarina gecmez
  const EP_KEY = 'coliezautocut_epvideo';
  let epFor = null, epAsk = 0;   // numara yazilirken acik olan video ('' = okunamadi); null = son kapaklardan beri yazilmadi
  $('th_epno').addEventListener('input', async () => {
    const my = ++epAsk;
    epFor = num('th_epno', 0) > 0 ? '' : null;
    if (epFor === null) return;
    let name = '';
    try { name = JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name || ''; } catch (e) { /* okunamadi: numara oldugu gibi kalir */ }
    if (my === epAsk && epFor !== null) epFor = A.baseVideoName(name);
  });
  function ownEpisode(key, name) {
    let was = null;
    try { was = JSON.parse(localStorage.getItem(EP_KEY) || 'null'); } catch (e) { /* bozuk kayit */ }
    const box = $('th_epno'), no = num('th_epno', 0);
    const other = epFor !== null ? epFor && epFor !== A.baseVideoName(name) : was && was.key !== key && was.no === no;
    if (no > 0 && other) { box.value = '0'; box.dispatchEvent(new Event('input')); clearTimeout(restTimer); }
    epFor = null; epAsk++;
    try { localStorage.setItem(EP_KEY, JSON.stringify({ key, no: num('th_epno', 0) })); } catch (e) { /* dolu: kapaklar yine cikar */ }
  }
  async function makeCovers(f) {
    const count = +$('th_n').value || N_DEF, N = count;   // her kapak ayri bir andan: ayni gorsel iki kapakta kullanilmaz
    // eski an listesi yalnizca ayni sequence, ayni klip uzunlugu (fragman 6 sn'lik anlarla arar), yeterli sayi ve
    // degismemis timeline icin kullanilir; yoksa yeniden hesaplanir
    const end = parseFloat(String(await A.evalJSX('getSeqEnd()'))) || 0;
    const media = (f.clips[0] && f.clips[0].media) || '';
    // anlar yanlis oyun adiyla secildiyse yazilari da o oyundan soz eder
    const sameGame = (v) => !v.game || gameKey(v.game) === gameKey(gameOf(media, v.name, v.words));
    const fresh = (v) => !!v && v.seqId === f.info.seqId && v.items.length >= N && v.len === TH_LEN && (v.n || 0) >= N &&
      (!U.clipSig || v.sig === U.clipSig(f.clips)) && Math.abs((v.end || 0) - end) <= 0.05 && sameGame(v);
    let vr = fresh(coverVr) ? coverVr : (fresh(U.getVr()) ? U.getVr() : null);
    if (!vr) vr = await U.findVr(f, { n: N, len: TH_LEN, detached: true, covers: N });
    if (!vr) return false;
    coverVr = vr;
    readSettings();
    const game = gameOf(media, vr.name, vr.words);
    $('info').textContent = T('Oyun logosu aranıyor...');
    const logo = game ? await setLogo(game, 0).catch((e) => { log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message); return null; }) : null;
    // yeni kapaklar hazir olana kadar ekrandakilerin videosu, klasoru ve oyunu degismez (iptalde yarim durum kalmaz)
    const dir = workDir = A.videoDir(vr.name, 'Kapak', (f.clips || []).map((c) => c.media).find(Boolean));
    const next = [];   // hazir olana kadar ekrandaki eski kapaklar calismaya devam eder
    const items = vr.items.slice(0, N);
    // yazilar: her anin konusmasindan yerel model (olaya dayali); olmazsa eski yontem
    const opts = window.ACCOVERTEXT ? await window.ACCOVERTEXT.write(vr, items.map((it, k) => ({ id: k, s: it.s, e: it.e, it })), game) : null;
    const zero = () => ({ x: 0, y: 0 }), plan = CS.plan(count, P.picks(), game), shots = [];
    let failed = null;
    for (let k = 0; k < items.length; k++) {
      $('info').textContent = `${T('Kare alınıyor')} ${k + 1}/${items.length}`;
      checkCancel();
      try { shots.push(Object.assign(await bestFrame(vr, loudestAt(items[k], vr), path.join(dir, `_kare_${k + 1}`), items[k]), { item: k })); } catch (e) {
        checkCancel();
        failed = e; log('⚠ ' + e.message);   // bir anin karesi alinamazsa digerleri devam eder
      }
    }
    if (!shots.length && failed) throw failed;
    let spare = [];
    if (shots.some((s) => s.still || (count > shots.length && !s.second)) || count > shots.length * 2) {
      checkCancel();
      spare = await optional(() => spareFrames(vr, path.join(dir, '_kare_y'), shots.flatMap((s) => [s, s.second]).filter(Boolean).map((s) => s.t)), []);
      // yedek kare durgun anlardan az olabilir: yetmeyen an kendi karesiyle kalir
      for (const s of shots) if (s.still && spare.length) { const x = spare.shift(); s.img = x.img; s.t = x.t; s.second = null; }
      if (count > shots.length) for (const s of shots) if (!s.second && spare.length) s.second = spare.shift();
    }
    checkCancel();
    if ($('th_ai').checked && P.ready()) {
      $('info').textContent = T('Yüzün göründüğü anlar aranıyor');
      await optional(async () => placeFaces(shots, await preferFaces(vr, shots, path.join(dir, '_kare_f'))));
    }
    shots.forEach((s) => { delete s.cands; delete s.front; });
    checkCancel();
    // her an bir kez; video kisaysa ve an yetmediyse kalan kapaklar baska kare ve baska yaziyla
    // baska kare kalmadiysa ayni gorsel ikinci kez kullanilmaz, kapak sayisi az kalir
    const apart = (t) => shots.every((s) => [s, s.second].every((c) => !c || Math.abs(c.t - t) > SECOND_GAP));
    spare = spare.filter((c) => apart(c.t));
    const used = [], free = (c) => !!c && used.every((t) => Math.abs(t - c.t) > SAME_GAP);
    for (let k = 0; k < count && shots.length; k++) {
      const at = shots[k % shots.length], m = at.item, again = Math.floor(k / shots.length), s = (again ? [again === 1 && at.second] : [at, at.second]).concat(spare).find(free), alts = opts ? opts.get(String(m)) || [] : [];
      if (!s) continue;
      used.push(s.t);
      next.push(Object.assign({ dir, t: s.t, frame: s.img, face: s.face, pic: null, mask: null, logo, alts, text: alts.length ? alts[again % alts.length].slice() : textFor(items[m], vr), seed: 101 + k * 37, wide: true, tOff: zero(), lOff: zero(), mOff: zero() }, plan[k]));
    }
    if (!next.length) return false;
    thumbs = []; ownEpisode(videoKey(media, vr.name), vr.name);
    if (window.ACMETA && window.ACMETA.ownEpisode) window.ACMETA.ownEpisode(vr.name);   // Yayin sekmesindeki eski bolum numarasi da bu kapaga gecmesin
    thumbs = next; selected = 0; thDir = dir; lastVr = vr;
    curVideo = { name: vr.name, media, key: videoKey(media, vr.name), files: f.clips.map((c) => videoKey(c.media)), game };
    $('th_l1').value = thumbs[0].text[0]; $('th_l2').value = thumbs[0].text[1];
    renderList();
    select(0);
    const painted = await paintAll(game);
    if (ST.ep && !episodeNo()) log('ℹ ' + T('Bölüm numarası bulunamadı: Kapak > Bölüm numarası bölümüne elle yaz.'));
    log(`✔ ${thumbs.length} ${T('kapak önerisi hazır')} (1280x720${painted ? `, ${painted} ${T('yapay zekâ çizimi')}` : ''}). ${T('Beğendiklerine tıkla, sonra Seçtiklerimi kaydet\'e bas.')}`);
    if (window.ACNUDGE) window.ACNUDGE.done('kapak');
    return `${thumbs.length} ${T('kapak önerisi hazır')} · ${T('beğendiklerine tıkla ve kaydet')}`;
  }

  // Secili kapagin yapay zeka satirlari: resim tarzi, yazi malzemesi, istek kutusu, yeniden ciz, geri al
  const ed = P.editor('th_', { cur: () => thumbs[selected], redraw: (d) => render(d.cv, d), save: saveThumb, game: coverGame, tall: false,
    video: () => curVideo.media || curVideo.name, texts: (d) => { $('th_l1').value = d.text[0]; $('th_l2').value = d.text[1]; } });
  // Kapaklari sirayla cizdirir; biten kapak listede hemen degisir
  async function paintAll(game) {
    const list = thumbs.filter((d) => d.look !== CS.RAW);
    if (!$('th_ai').checked || !list.length) return 0;
    if (!P.ready()) { log('ℹ ' + T('Kapak yapay zekâsı kurulu değil: kapaklar videodaki karelerle yapıldı.')); return 0; }
    const waiting = (d, on) => { const c = d.cv && d.cv.parentElement; if (c) { c.classList.toggle('wait', on); c.dataset.wait = T('Yapay zekâ çiziyor'); } };
    const frames = list.map((d) => d.frame);
    list.forEach((d) => waiting(d, true));
    try {
      return await P.paint(list.map((d) => ({ img: d.frame, face: d.face, look: d.look, seed: d.seed })), { game, statId: 'th_stat', onDone: (i, pic, mask) => {
      const d = list[i];
      waiting(d, false);
      if (d.frame !== frames[i]) return;   // cizilirken baska kareye gecildi: eski karenin resmi konmaz
      Object.assign(d, { pic, mask, subject: undefined });
      render(d.cv, d); saveThumb(d);
      if (thumbs[selected] === d) ed.sync();
      } });
    } finally { list.forEach((d) => waiting(d, false)); }
  }

  const applyEdit = () => {
    const d = thumbs[selected];
    if (!d) return;
    d.text = [$('th_l1').value, $('th_l2').value];
    render(d.cv, d);
    saveSoon();
  };
  $('th_l1').oninput = applyEdit;
  $('th_l2').oninput = applyEdit;
  $('th_layout').onclick = () => {
    const d = thumbs[selected];
    if (d) { d.spot = ((d.at || 0) + 1) % N_SPOTS; CP.unmove(d); d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; render(d.cv, d); saveSoon(); P.learn(curVideo.media || curVideo.name, d, coverGame()); }
  };
  $('th_posreset').onclick = () => {
    const d = thumbs[selected];
    if (d) { d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; d.mOff = { x: 0, y: 0 }; d.eOff = { x: 0, y: 0 }; CP.unmove(d); render(d.cv, d); saveThumb(d); }
  };
  // 1.1.0'daki tek logo boyutu ayari yeni ayar kaydina tasinir
  if (!localStorage.getItem(SET_KEY) && localStorage.getItem(LOGO_SIZE_KEY)) $('th_logosize').value = localStorage.getItem(LOGO_SIZE_KEY);
  // Yapay zekali kapaga geciste eski varsayilanlar (sayi, font, renk guclendirme, koyu kenar) bir kez yenilenir
  if (!localStorage.getItem('coliezautocut_thumb3')) {
    try {
      const o = JSON.parse(localStorage.getItem(SET_KEY) || 'null');
      if (o) { for (const [k, v] of [['th_n', '5'], ['th_font', 'impact'], ['th_contrast', '110'], ['th_sat', '125'], ['th_vigs', '35']]) if (String(o[k]) === v) delete o[k]; localStorage.setItem(SET_KEY, JSON.stringify(o)); }
    } catch (e) { /* bozuk ayar: varsayilanlar gecerli */ }
    localStorage.setItem('coliezautocut_thumb3', '1');
  }
  U.bindPrefs(SET_KEY, SET_IDS, rerenderAll);
  const pct = (v) => v + '%';
  ['th_tsize', 'th_fog', 'th_bright', 'th_contrast', 'th_sat', 'th_zoom', 'th_logosize', 'th_logoalpha'].forEach((id) => U.showVal(id, pct));
  U.showVal('th_tilt', (v) => v + '°');
  U.showVal('th_fw', (v) => v + ' px');
  U.showVal('th_vigs', pct);
  U.showVal('th_msize', pct);
  U.showVal('th_glowk', pct);
  U.showVal('th_epsize', pct);
  U.showVal('th_tint', (v) => (+v > 0 ? T('sıcak') + ' ' : +v < 0 ? T('soğuk') + ' ' : '') + Math.abs(+v));
  readSettings();
  $('th_setreset').onclick = () => {
    for (const id of SET_IDS) {
      const e = $(id);
      if (e.type === 'checkbox') e.checked = e.defaultChecked;
      else if (e.tagName === 'SELECT') e.value = [...e.options].find((o) => o.defaultSelected) ? [...e.options].find((o) => o.defaultSelected).value : e.options[0].value;
      else e.value = e.defaultValue;
      e.dispatchEvent(new Event(e.type === 'checkbox' || e.tagName === 'SELECT' ? 'change' : 'input'));
    }
  };
  // Secili kapagin karesini ileri / geri al
  let shifting = false;   // art arda basinca iki is ayni dosyaya yazmasin
  async function shiftFrame(dir) {
    const d = thumbs[selected];
    if (!d || !lastVr || !thDir || shifting) return;
    shifting = true;
    const t = Math.max(0, d.t + dir * FRAME_STEP);
    const tmp = path.join(thDir, `_kare_kaydir_${selected + 1}.jpg`);
    try {
      const img = await loadImg(await grabFrame(lastVr, t, tmp));
      if (d.pic) d.past = (d.past || []).concat({ pic: d.pic, mask: d.mask, look: d.look }).slice(-6);
      Object.assign(d, { frame: img, face: null, pic: null, mask: null, subject: undefined, grade: null });   // yuzun yeri eski karenindi
      d.t = t;
      render(d.cv, d);
      saveThumb(d);
      $('th_stat').className = 'jobstat ok'; $('th_stat').textContent = `${T('Kare')}: ${A.ytTime(t)}` + ($('th_ai').checked && P.ready() ? ' · ' + T('Beğendiysen Yeniden çiz\'e bas.') : '');
      ed.sync();
    } catch (e) {
      log('⚠ ' + e.message);
    } finally {
      shifting = false;
      try { fs.unlinkSync(tmp); } catch (e) { /* yok */ }
    }
  }
  $('th_prev').onclick = () => shiftFrame(-1);
  $('th_next').onclick = () => shiftFrame(1);
  $('th_save').onclick = () => {
    try {
      const files = exportPicked();
      if (!files.length) { $('th_stat').className = 'jobstat'; $('th_stat').textContent = T('Seçili kapak kalmadı, kaydedilenler klasörden silindi.'); if (window.ACREMIND) window.ACREMIND.refresh(); return; }
      log(`✔ ${files.length} ${T('kapak kaydedildi')}: ${thDir}`);
      $('th_stat').className = 'jobstat ok'; $('th_stat').textContent = `✔ ${files.length} ${T('kapak kaydedildi')}: ${files.map((f) => path.basename(f)).join(', ')}`;
      if (window.ACREMIND) window.ACREMIND.refresh();
    } catch (e) { $('th_stat').className = 'jobstat err'; $('th_stat').textContent = '⚠ ' + e.message; log('⚠ ' + e.message); }
  };
  $('th_open').onclick = () => { if (thDir) A.evalJSX('openFolder(' + JSON.stringify(thDir) + ')'); };
  $('th_logopick').onclick = async () => {
    const game = $('th_game').value.trim();
    if (!game) { log('⚠ ' + T('Önce oyunun adını yaz.')); return; }
    const r = window.cep.fs.showOpenDialogEx(false, false, T('Logo seç (şeffaf PNG)'), A.exportDir(), ['png', 'webp', 'jpg']);
    if (!r || !r.data || !r.data[0]) return;
    const m = logoMap(); m[gameKey(game)] = r.data[0];
    localStorage.setItem(LOGO_KEY, JSON.stringify(m));
    logoState = null;
    await applyLogo(0, false, 0);
  };
  $('th_logonext').onclick = () => applyLogo(1);
  $('th_logoretry').onclick = () => applyLogo(0, true);
  const searchNow = (names) => autoSearch(names).catch((e) => log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message));
  // Yazilan ad kutunun gosterdigi videoya kaydedilir (yarim yazilan degil, yazma bitince)
  function commitGame() {
    const name = $('th_game').value.trim();
    typing = false;
    if (!shown) { typedGame = name; return; }
    keepGame(shown.key, name);
    if (coversShown()) curVideo.game = name;
  }
  function dropLogo() {   // ad silindi: eski oyunun logosu kapaklarda kalmaz
    logoState = null; $('th_logos').textContent = ''; $('th_logo').textContent = '';
    if (!coversShown()) return;
    thumbs.forEach((d) => { d.logo = null; render(d.cv, d); });
    if (window.ACSHCOVER) window.ACSHCOVER.setLogo(null, '');
    if (thumbs.length) saveSoon();
  }
  $('th_game').addEventListener('input', () => {
    if (document.activeElement === $('th_game')) typing = true; else commitGame();
    clearTimeout(typeTimer); typeNo++;
    typeTimer = setTimeout(() => searchNow(true), TYPE_WAIT);
  });
  $('th_game').addEventListener('change', () => {
    commitGame(); clearTimeout(typeTimer);
    const key = gameKey($('th_game').value);
    if (!key) { typeNo++; dropLogo(); return; }
    if (!logoState || logoState.game !== key) { logoState = null; searchNow(false); }
  });
  $('th_game').addEventListener('blur', () => { typing = false; });
  localStorage.removeItem(GAME_KEY);   // eski surumun 'son oyun' kaydi: yanlis videoya yaziliyordu
  // Coliez Bot icin: kapaklarin yazisi, tarzi, ani
  const brief = () => (thumbs.length ? { video: { name: curVideo.name, media: curVideo.media, words: lastVr && lastVr.words, end: lastVr && lastVr.end }, covers: thumbs.map((d, k) => ({ text: d.text.filter(Boolean).join(' '), look: T((CS.LOOKS.find((x) => x[0] === d.look) || ['', ''])[1]), t: d.t, face: !!d.face, picked: !!d.exp, current: k === selected, img: d.pic || d.frame })) } : null);
  window.ACTHUMB = { brief, waiting: (name) => thumbs.length > 0 && !thumbs.some((d) => d.saved) && (!name || A.baseVideoName(name) === A.baseVideoName(curVideo.name)), gameOf, setGame, hintGame, askedGame, setEpisode, logoFor: (game) => (game ? setLogo(game, 0) : Promise.resolve(null)) };
})();
