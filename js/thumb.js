// Coliez AutoCut - Kapak (thumbnail) yapici: videonun en heyecanli 5 anindan kare alir, oyunun logosunu internetten
// (Steam) bulur, konusmadan kapak yazisi cikarir ve 5 farkli duzende 1280x720 kapak onerir.
(function () {
  'use strict';
  const A = window.ACF, X = window.ACTOOLS, U = window.ACTOOLS_UI;
  if (!A || !X || !U) return;
  const { $, T, log, S, sourceJob } = A;
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const TW = 1280, TH = 720, N_DEF = 5, FRAME_STEP = 1.5, YT_MAX_BYTES = 2 * 1024 * 1024, JPG_QUALITY = 0.92;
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

  // Medya yolu / sequence adindan oyun adi tahmini (ShadowPlay / ReLive klasor adlari). Bulunamazsa son kullanilan oyun.
  function guessGame(media, seqName, noFallback) {
    const cands = [];
    if (media) { cands.push(path.basename(path.dirname(media))); cands.push(path.basename(media, path.extname(media))); }
    if (seqName) cands.push(seqName);
    // once dosya adi (video basligi "GTA 5'TE ..." gibi), sonra klasor (ShadowPlay / ReLive oyun klasoru), sonra sequence adi
    if (media) { cands.length = 0; cands.push(path.basename(media, path.extname(media)), path.basename(path.dirname(media))); if (seqName) cands.push(seqName); }
    // 1. tur: bilinen oyun adi gecen aday; 2. tur: Turkce ekten onceki kisim / kisa temiz ad
    for (const known of [true, false]) {
      // sequence adi yalnizca bilinen oyun adi iceriyorsa kullanilir
      for (const c of known ? cands : cands.slice(0, media ? 2 : 0)) {
        const g = L ? L.gameFromName(c, known) : '';
        if (g) return g;
      }
    }
    return noFallback ? '' : localStorage.getItem(GAME_KEY) || '';
  }
  U.guessGame = guessGame;
  // Her videonun oyunu ayri bulunur. Sira: bu video icin elle yazilan, dosya / klasor adindaki bilinen oyun, konusmada gecen oyun,
  // son kullanilan oyun, dosya adindan tahmin. Kutudaki eski ad baska oyunun videosuna tasinmaz.
  const OWN_KEY = 'coliezautocut_gameown', OWN_MAX = 40;
  const ownGames = () => { try { const a = JSON.parse(localStorage.getItem(OWN_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  let typedGame = null;   // elle yazildi, hangi videoya ait oldugu ilk kullanimda belli olur
  function gameOf(media, seqName, words) {
    const box = $('th_game'), key = String(media || seqName || '').toLowerCase();
    if (typedGame !== null && key) {
      const rest = ownGames().filter((x) => x[0] !== key);
      localStorage.setItem(OWN_KEY, JSON.stringify((typedGame ? [[key, typedGame]] : []).concat(rest).slice(0, OWN_MAX)));
      typedGame = null;
    }
    const own = ownGames().find((x) => x[0] === key);
    const names = [media && path.basename(media, path.extname(media)), media && path.basename(path.dirname(media)), seqName].filter(Boolean);
    const known = L ? names.map((n) => L.gameFromName(n, true)).find(Boolean) : '';
    const game = (own && own[1]) || known || (words && words.length && spokenGame(words)) || localStorage.getItem(GAME_KEY) || guessGame(media, seqName, true) || '';
    if (game) localStorage.setItem(GAME_KEY, game);
    if (box.value.trim() !== game) { box.value = game; logoState = null; }
    return game;
  }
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
    const words = String(game).trim().toLocaleUpperCase('tr').split(/\s+/);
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
  const PROBE_SEC = 0.5, PROBE_MAX = 8;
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
        cands.push(Object.assign({ img, t: times[i], cost: i < FRAME_OFFSETS.length ? 0 : WIDE_COST }, framePixels(img)));
      } catch (e) { /* bu aday atlanir */ }
    }
    if (!cands.length) throw new Error(T('Kare alınamadı: ') + path.basename(base));
    const still = C && C.stillPenalties ? C.stillPenalties(cands) : cands.map(() => 0);
    const pts = cands.map((c, i) => (C && C.frameScore ? C.frameScore(c.data, c.W, c.H) : liveliness(c.img)) - still[i] - c.cost);
    // en iyi kareden baslayarak: yarim saniye once ya da sonra goruntu hic degismediyse menu / harita ekranidir, siradakine gecilir
    const order = cands.map((c, i) => i).sort((a, b) => pts[b] - pts[a]);
    if (C && C.stillPenalties) {
      for (const i of order.slice(0, PROBE_MAX)) {
        const c = cands[i], file = `${base}_s.jpg`;
        let still1 = false;
        for (const sec of [PROBE_SEC, -PROBE_SEC]) {
          try { c.probe = framePixels(await loadImg(await grabFrame(vr, c.t, file, sec))).data; } catch (e) { continue; }
          if (C.stillPenalties([c])[0]) { still1 = true; break; }
        }
        if (!still1) return c.img;
      }
    }
    return cands[order[0]].img;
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
  const SET_IDS = ['th_n', 'th_font', 'th_tsize', 'th_c1', 'th_c2', 'th_stroke', 'th_tilt', 'th_glow', 'th_glowsize', 'th_glowcol', 'th_glowauto', 'th_shadow',
    'th_upper', 'th_tbox', 'th_tboxcol', 'th_bright', 'th_contrast', 'th_sat', 'th_zoom', 'th_vigs', 'th_tint',
    'th_ep', 'th_epno', 'th_eppre', 'th_eppos', 'th_epsize', 'th_epcol',
    'th_mark', 'th_mcol', 'th_msize', 'th_logosize', 'th_logoalpha', 'th_frame', 'th_fcol', 'th_fw', 'th_fmt'];
  const num = (id, def) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : def; };
  let ST = null;
  const GLOW_MAX_BLUR = 70;
  function readSettings() {
    ST = {
      font: FONTS[$('th_font').value] || FONTS.impact,
      ts: num('th_tsize', 100) / 100,
      c1: $('th_c1').value || '#FFFFFF', c2: $('th_c2').value || '#FFD600',
      stroke: num('th_stroke', 100) / 100,
      tilt: (num('th_tilt', 0) * Math.PI) / 180,
      glow: $('th_glow').checked ? num('th_glowsize', 50) / 100 : 0, glowAuto: $('th_glowauto').checked,
      glowCol: $('th_glowcol').value || '#FFD600', shadow: $('th_shadow').checked,
      filter: `brightness(${num('th_bright', 100)}%) contrast(${num('th_contrast', 100)}%) saturate(${num('th_sat', 100)}%)`,
      zoom: num('th_zoom', 100) / 100, vig: num('th_vigs', 35) / 100, tint: num('th_tint', 0) / 100,
      upper: $('th_upper').checked, tbox: $('th_tbox').checked, tboxcol: $('th_tboxcol').value || '#000000',
      mark: $('th_mark').value, mcol: $('th_mcol').value || '#FF2A2A', msize: num('th_msize', 100) / 100,
      logoAlpha: num('th_logoalpha', 100) / 100,
      ep: $('th_ep').checked, epPos: $('th_eppos').value, epSize: num('th_epsize', 100) / 100, epPre: $('th_eppre').value, epCol: /^#[0-9a-f]{6}$/i.test($('th_epcol').value) ? $('th_epcol').value : BORDER_COLOR,
      frame: $('th_frame').checked, fcol: $('th_fcol').value || BORDER_COLOR, fw: num('th_fw', BORDER)
    };
    return ST;
  }

  // Shorts kapagindaki hafif otomatik renk ayari; paneldeki kaydiricilar bunun ustune uygulanir
  function gradeOf(d) {
    const C = window.ACSHCOVER;
    if (!C || !C.autoGrade || !d.img) return '';
    if (!d.grade) d.grade = C.autoGrade(framePixels(d.img).data);
    return ` brightness(${d.grade.b}%) contrast(${d.grade.c}%) saturate(${d.grade.s}%)`;
  }

  // ---------- cizim ----------
  const HUD_ZOOM = 1.2, CROP_X = 0.62, CROP_Y = 0.25;
  function strokeText(g, t, x, y, fill, stroke) {
    if (!t) return;
    g.lineJoin = 'round'; g.miterLimit = 2;
    const sw = stroke * ST.stroke;
    if (ST.shadow) {
      g.save(); g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 18; g.shadowOffsetX = 8; g.shadowOffsetY = 10;
      g.fillStyle = '#000'; g.fillText(t, x, y); g.restore();
    }
    if (ST.tbox) {
      const w = g.measureText(t).width, fs = parseInt(g.font, 10) || 80, pad = fs * 0.18;
      const al = g.textAlign, x0 = al === 'right' ? x - w : al === 'center' ? x - w / 2 : x;
      g.save(); g.shadowColor = 'transparent'; g.fillStyle = hexA(ST.tboxcol, 0.82);
      g.fillRect(x0 - pad, y - fs * 0.86, w + 2 * pad, fs * 1.0); g.restore();
    }
    if (sw > 0) { g.lineWidth = sw; g.strokeStyle = '#000'; g.strokeText(t, x, y); }
    // parlama: siddet 0..1 -> bulaniklik ve kat sayisi; renk yazi rengi ya da secilen renk
    if (ST.glow > 0) {
      g.save();
      g.shadowColor = ST.glowAuto ? fill : ST.glowCol;
      g.shadowBlur = GLOW_MAX_BLUR * ST.glow;
      g.fillStyle = g.shadowColor;
      const passes = 1 + Math.round(ST.glow * 2);
      for (let i = 0; i < passes; i++) g.fillText(t, x, y);
      g.restore();
    }
    g.fillStyle = fill; g.fillText(t, x, y);
  }
  // S / C cengeli ve I / O / U noktasi komsu satirin kalin kenarinin altinda kalmasin
  const lineGap = window.ACSHCOVER ? window.ACSHCOVER.lineGap : () => 0;
  function fitFont(g, lines, maxW, start) {
    const mw = Math.min(TW - 80, maxW * ST.ts);
    let size = Math.round(start * ST.ts);
    for (; size > 30; size -= 4) {
      g.font = `${size}px ${ST.font}`;
      if (Math.max(...lines.map((l) => g.measureText(l).width)) <= mw) break;
    }
    return size;
  }
  // Logo boyutu (%): paneldeki kaydiricidan, butun kapaklara uygulanir
  const logoScale = () => {
    const v = Number($('th_logosize') && $('th_logosize').value) || LOGO_SIZE_DEF;
    return Math.min(LOGO_SIZE_MAX, Math.max(LOGO_SIZE_MIN, v)) / 100;
  };
  // Logoyu cizer; kullanicinin surukledigi kaydirmayi (d.lOff) uygular ve tiklama icin kutusunu (d.lBox) saklar
  function drawLogo(g, d, x, y, maxW, maxH, alignRight) {
    const logo = d.logo;
    d.lBox = null;
    if (!logo) return;
    const s = logoScale();
    const k = Math.min(maxW * s / logo.width, maxH * s / logo.height);
    const w = logo.width * k, h = logo.height * k;
    // alttaki logolar alt kenara yaslanir; buyuyunce kapaktan tasmaz
    const top = y > TH / 2 ? Math.max(0, y + maxH - h) : y;
    g.save();
    g.globalAlpha = ST.logoAlpha;
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 14; g.shadowOffsetY = 3;
    const lx = (alignRight ? x - w : x) + d.lOff.x, ly = top + d.lOff.y;
    g.drawImage(logo, lx, ly, w, h);
    g.restore();
    d.lBox = { x: lx, y: ly, w, h };
  }
  function drawFrame(g) {
    const B = ST.fw;
    if (!(B > 0)) return;
    g.lineWidth = B; g.strokeStyle = ST.fcol;
    g.strokeRect(B / 2, B / 2, TW - B, TH - B);
    g.lineWidth = BORDER_IN; g.strokeStyle = '#000';
    g.strokeRect(B + BORDER_IN / 2, B + BORDER_IN / 2, TW - 2 * B - BORDER_IN, TH - 2 * B - BORDER_IN);
  }
  const hexA = (hex, a) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')), c = m ? m[1] : '000000';
    return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`;
  };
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
  // 7 duzen: 0 sag alt egik (Coliez), 1 sol buyuk + karartma, 2 ust orta, 3 yakin plan + sol alt, 4 alt bant,
  // 5 ortada dev yazi, 6 sagda renkli panel
  function render(cv, d) {
    const g = cv.getContext('2d');
    if (!ST) readSettings();
    g.clearRect(0, 0, TW, TH);
    // hafif yakinlastirma ve yukari kayik kirpma: oyunun alt kosedeki yazilari / haritasi kadrajdan cikar
    const zoom = (d.layout === 3 ? 1.28 : HUD_ZOOM) * ST.zoom;
    const sw = d.img.width / zoom, sh = d.img.height / zoom;
    g.save();
    g.filter = ST.filter + gradeOf(d);
    g.drawImage(d.img, (d.img.width - sw) * CROP_X, (d.img.height - sh) * CROP_Y, sw, sh, 0, 0, TW, TH);
    g.restore();
    if (ST.tint) drawTint(g, ST.tint);
    if (ST.vig > 0) drawVignette(g, ST.vig);
    drawMark(g, d);
    const caseOf = (t) => {
      const v = String(t || '');
      if (ST.upper) return v.toLocaleUpperCase('tr');
      const low = v.toLocaleLowerCase('tr');
      return low.charAt(0).toLocaleUpperCase('tr') + low.slice(1);
    };
    const [l1, l2] = d.text.map(caseOf);
    const lines = [l1, l2].filter(Boolean);
    if (!lines.length) lines.push(' ');
    const c1 = ST.c1, c2 = ST.c2, gap = lineGap(l1, l2);
    g.textBaseline = 'alphabetic';
    // yazi: surukleme kaydirmasi (d.tOff) + ek egim; bant duzeninde bant da yaziyla birlikte kayar
    g.save(); g.translate(d.tOff.x, d.tOff.y);
    if (ST.tilt) { g.translate(TW / 2, TH / 2); g.rotate(ST.tilt); g.translate(-TW / 2, -TH / 2); }
    if (d.layout === 0) {
      const size = fitFont(g, lines, 640, 118);
      g.save(); g.translate(TW - 60, TH - 70); g.rotate(-0.06); g.textAlign = 'right';
      strokeText(g, l2, 0, 0, c2, size * 0.2);
      strokeText(g, l1, 0, -size * (1.02 + gap), c1, size * 0.2);
      g.restore();
      endText(g, d);
    } else if (d.layout === 1) {
      const gr = g.createLinearGradient(0, 0, TW * 0.7, 0);
      gr.addColorStop(0, 'rgba(0,0,0,.78)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
      const size = fitFont(g, lines, 600, 132);
      g.textAlign = 'left';
      strokeText(g, l1, 56, TH / 2 - 10 - size * gap, c1, size * 0.18);
      strokeText(g, l2, 56, TH / 2 + size * 0.98, c2, size * 0.18);
      endText(g, d);
    } else if (d.layout === 2) {
      const size = fitFont(g, lines, 1100, 120);
      g.textAlign = 'center';
      strokeText(g, l1, TW / 2, size + 40, c2, size * 0.2);
      strokeText(g, l2, TW / 2, size * (2.05 + gap) + 40, c1, size * 0.2);
      endText(g, d);
    } else if (d.layout === 3) {
      const size = fitFont(g, lines, 760, 124);
      g.textAlign = 'left';
      strokeText(g, l1, 50, TH - 60 - size * (1.02 + gap), c2, size * 0.2);
      strokeText(g, l2, 50, TH - 60, c1, size * 0.2);
      endText(g, d);
    } else if (d.layout === 5) {
      // ortada dev yazi: arka plan hafif kararir, 2. satir cok buyuk
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, TW, TH);
      const s1 = fitFont(g, [l1], 1000, 92);
      g.textAlign = 'center';
      strokeText(g, l1, TW / 2, TH / 2 - 40 - s1 * gap, c1, s1 * 0.2);
      const s2 = fitFont(g, [l2], 1180, 190);
      strokeText(g, l2, TW / 2, TH / 2 + s2 * 0.82, c2, s2 * 0.18);
      endText(g, d);
    } else if (d.layout === 6) {
      // bolunmus: sagda renkli panel, yazi panelin icinde; solda goruntu
      const px = TW * 0.56;
      g.fillStyle = 'rgba(8,12,28,.9)'; g.fillRect(px, 0, TW - px, TH);
      g.fillStyle = c2; g.fillRect(px, 0, 12, TH);
      const size = fitFont(g, lines, TW - px - 80, 120);
      g.textAlign = 'left';
      strokeText(g, l1, px + 44, TH / 2 - 10 - size * gap, c1, size * 0.14);
      strokeText(g, l2, px + 44, TH / 2 + size * 1.0, c2, size * 0.14);
      endText(g, d);
    } else {
      const size = fitFont(g, [lines.join(' ')], 1150, 96);
      g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, TH - size - 70, TW, size + 70);
      g.textAlign = 'center';
      g.font = `${size}px ${ST.font}`;
      const w1 = g.measureText(l1 + ' ').width, w2 = g.measureText(l2).width, x0 = (TW - w1 - w2) / 2;
      g.textAlign = 'left';
      strokeText(g, l1 + ' ', x0, TH - 45, c1, size * 0.16);
      strokeText(g, l2, x0 + w1, TH - 45, c2, size * 0.16);
      endText(g, d);
    }
    drawEpisode(g, d);
    if (ST.frame) drawFrame(g);
  }
  // Bolum numarasi rozeti (#3): kose secilir ya da duzenin bos kosesine gider; logoyla cakisirsa altina / ustune kayar
  const EP_FREE = ['rt', 'lt', 'lb', 'rt', 'rt', 'lt', 'lt'], EP_SIZE = 84, EP_EDGE = 40;
  let autoEp = { name: '', n: 0 }, curVideo = { name: '', media: '' };
  const epFromName = (s) => { const m = /(?<!\p{L})(?:b[öo]l[üu]m|episode|ep|part|#)[\s._-]*(\d{1,4})(?!\d)/iu.exec(String(s || '')); return m ? +m[1] : 0; };
  function episodeNo() {
    const own = Math.floor(num('th_epno', 0)) || Math.floor(+($('m_episode') && $('m_episode').value) || 0);
    return own || (autoEp.name && autoEp.name === curVideo.name && autoEp.n) || epFromName(path.basename(curVideo.media || '')) || epFromName(curVideo.name);
  }
  function drawEpisode(g, d) {
    d.eBox = null;
    const no = ST.ep ? episodeNo() : 0;
    if (!no) return;
    const t = ST.epPre + no, fs2 = Math.round(EP_SIZE * ST.epSize), px = fs2 * 0.26, h = Math.round(fs2 * 1.16), off = d.eOff || { x: 0, y: 0 };
    const pos = ST.epPos === 'auto' ? EP_FREE[d.layout] || 'rt' : ST.epPos;
    g.save();
    g.font = `${fs2}px ${ST.font}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const w = Math.round(g.measureText(t).width + 2 * px);
    const x = pos[0] === 'l' ? EP_EDGE : TW - EP_EDGE - w;
    let y = pos[1] === 't' ? EP_EDGE : TH - EP_EDGE - h;
    const b = d.lBox;
    if (b && x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y) y = pos[1] === 't' ? b.y + b.h + 14 : b.y - h - 14;
    const X0 = x + off.x, Y0 = y + off.y;
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14; g.shadowOffsetY = 4;
    g.fillStyle = '#000'; g.fillRect(X0 - 5, Y0 - 5, w + 10, h + 10);
    g.shadowColor = 'transparent';
    g.fillStyle = ST.epCol; g.fillRect(X0, Y0, w, h);
    const c = parseInt(ST.epCol.slice(1), 16), lum = 0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
    g.fillStyle = lum > 140 ? '#000' : '#FFF'; g.fillText(t, X0 + px, Y0 + h * 0.86);
    g.restore();
    d.eBox = { x: X0 - 5, y: Y0 - 5, w: w + 10, h: h + 10 };
  }
  // Baslik ve aciklama adimi kanaldan siradaki numarayi bulunca kapaklar da yenilenir
  function setEpisode(name, n) {
    autoEp = { name: String(name || ''), n: +n || 0 };
    if (ST && ST.ep && thumbs.length && autoEp.name === curVideo.name) rerenderAll();
  }
  // Duzenin logo yeri; yazi cizimi bittikten sonra kaydirma geri alinip logo cizilir
  const LOGO_SLOT = [
    [40, 36, 330, 150, false], [TW - 40, 36, 300, 140, true], [TW - 40, TH - 170, 300, 130, true],
    [40, 36, 300, 140, false], [40, 36, 300, 140, false],
    [TW - 40, TH - 170, 300, 130, true], [TW - 40, 36, 300, 140, true]
  ];
  const N_LAYOUTS = 7;
  // ilk 5 oneride en farkli gorunen duzenler once gelir
  const LAYOUT_ORDER = [0, 5, 1, 6, 3, 2, 4];
  function endText(g, d) {
    g.restore();
    const s = LOGO_SLOT[d.layout] || LOGO_SLOT[0];
    drawLogo(g, d, s[0], s[1], s[2], s[3], s[4]);
  }

  // ---------- arayuz ----------
  let thumbs = [], selected = 0, thDir = null, lastVr = null;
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
      box.appendChild(cv);
    });
    $('th_edit').style.display = thumbs.length ? 'block' : 'none';
  }
  function select(k) {
    selected = k;
    const d = thumbs[k];
    $('th_l1').value = d.text[0]; $('th_l2').value = d.text[1];
    renderAlts(d);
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
      b.onclick = () => { d.text = [o[0] || '', o[1] || '']; $('th_l1').value = d.text[0]; $('th_l2').value = d.text[1]; render(d.cv, d); saveThumb(d, thumbs.indexOf(d)); };
      box.appendChild(b);
    }
    box.style.display = (d.alts || []).length ? '' : 'none';
  }
  // Kapagin ustunde surukle: logoya basilirsa logo, baska yere basilirsa yazi tasinir
  function startDrag(ev, k) {
    ev.preventDefault();
    select(k);
    const d = thumbs[k], cv = d.cv, r = cv.getBoundingClientRect(), sc = TW / r.width;
    const px = (ev.clientX - r.left) * sc, py = (ev.clientY - r.top) * sc;
    const b = d.lBox;
    const inBox = (q) => q && px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h;
    const key = inBox(d.mBox) ? 'mOff' : inBox(d.eBox) ? 'eOff' : inBox(b) ? 'lOff' : 'tOff';
    const o0 = Object.assign({ x: 0, y: 0 }, d[key]), x0 = ev.clientX, y0 = ev.clientY;
    let moved = false;
    const move = (e) => {
      const dx = (e.clientX - x0) * sc, dy = (e.clientY - y0) * sc;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      d[key] = { x: Math.max(-TW, Math.min(TW, o0.x + dx)), y: Math.max(-TH, Math.min(TH, o0.y + dy)) };
      render(cv, d);
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if (moved && thDir) saveThumb(d, k);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }
  // PNG ya da JPG; YouTube kapak siniri 2 MB
  function saveThumb(d, k) {
    const jpg = $('th_fmt').value === 'jpg';
    const url = jpg ? d.cv.toDataURL('image/jpeg', JPG_QUALITY) : d.cv.toDataURL('image/png');
    const file = path.join(thDir, `kapak_${k + 1}.${jpg ? 'jpg' : 'png'}`);
    const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    fs.writeFileSync(file, buf);
    const other = path.join(thDir, `kapak_${k + 1}.${jpg ? 'png' : 'jpg'}`);
    if (fs.existsSync(other)) { try { fs.unlinkSync(other); } catch (e) { /* kalabilir */ } }
    d.big = buf.length > YT_MAX_BYTES;
    return file;
  }
  function saveAll() {
    if (!thDir || !thumbs.length) return [];
    const files = thumbs.map((d, k) => saveThumb(d, k));
    if (thumbs.some((d) => d.big)) log('⚠ ' + T('Bazı kapaklar 2 MB\'tan büyük (YouTube sınırı): Kayıt biçimini JPG yap.'));
    return files;
  }
  let saveTimer = null;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveAll, 700); };
  const rerenderAll = () => { readSettings(); thumbs.forEach((d) => render(d.cv, d)); saveSoon(); };
  // step: 0 = kayitli secim, 1 = siradaki aday. Son secenek her zaman yazi logosu.
  let logoState = null;
  async function setLogo(game, step, fresh, pick) {
    if (!logoState || logoState.game !== gameKey(game) || fresh) {
      $('th_logo').textContent = T('aranıyor...');
      logoState = Object.assign({ game: gameKey(game) }, await logoCands(game, fresh));
    }
    const n = logoState.files.length + 1; // + yazi logosu
    if (step) logoState.idx = (logoState.idx + step) % n;
    if (pick != null) logoState.idx = Math.min(pick, n - 1);
    try { return await currentLogo(game, n, !step && pick == null); } finally { renderLogos(game); }
  }
  async function currentLogo(game, n, auto) {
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
        if (auto && tries < n - 2 && i + 1 < logoState.files.length && opaqueCorners(img)) { logoState.idx = i + 1; continue; }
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
    if (m[k]) { m[k].idx = logoMap()[k] ? Math.max(0, i - 1) : i; saveCand(m); }
  }
  async function applyLogo(step, fresh, pick) {
    const game = $('th_game').value.trim();
    if (!game) { log('⚠ ' + T('Önce oyunun adını yaz.')); return; }
    const logo = await setLogo(game, step, fresh, pick);
    thumbs.forEach((d) => { d.logo = logo; render(d.cv, d); });
    if (window.ACSHCOVER) window.ACSHCOVER.setLogo(logo, game);
    if (thumbs.length) saveSoon();
  }

  const TH_LEN = 30; // kapak anlari 30 sn'lik pencerelerle aranir
  let coverVr = null; // kapak anlari kendi durumunda: Shorts sekmesindeki an listesi degistirilmez
  $('th_go').onclick = () => sourceJob(async (f) => {
    const N = +$('th_n').value || N_DEF;
    // eski an listesi yalnizca ayni sequence, ayni klip uzunlugu (fragman 6 sn'lik anlarla arar), yeterli sayi ve
    // degismemis timeline icin kullanilir; yoksa yeniden hesaplanir
    const end = parseFloat(String(await A.evalJSX('getSeqEnd()'))) || 0;
    const fresh = (v) => !!v && v.seqId === f.info.seqId && v.items.length >= N && v.len === TH_LEN && (v.n || 0) >= N &&
      (!U.clipSig || v.sig === U.clipSig(f.clips)) && Math.abs((v.end || 0) - end) <= 0.05;
    let vr = fresh(coverVr) ? coverVr : (fresh(U.getVr()) ? U.getVr() : null);
    if (!vr) vr = await U.findVr(f, { n: N, len: TH_LEN, detached: true, covers: N });
    if (!vr) return false;
    coverVr = vr;
    lastVr = vr;
    curVideo = { name: vr.name, media: (f.clips[0] && f.clips[0].media) || '' };
    readSettings();
    const game = gameOf(f.clips[0] && f.clips[0].media, vr.name, vr.words);
    $('info').textContent = T('Oyun logosu aranıyor...');
    const logo = game ? await setLogo(game, 0) : null;
    thDir = A.videoDir(vr.name, 'Kapak', (f.clips || []).map((c) => c.media).find(Boolean));
    thumbs = [];
    const items = vr.items.slice(0, N);
    // yazilar: her anin konusmasindan yerel model (olaya dayali); olmazsa eski yontem
    const opts = window.ACCOVERTEXT ? await window.ACCOVERTEXT.write(vr, items.map((it, k) => ({ id: k, s: it.s, e: it.e, it })), game) : null;
    for (let k = 0; k < items.length; k++) {
      $('info').textContent = `${T('Kare alınıyor')} ${k + 1}/${items.length}`;
      const t = loudestAt(items[k], vr);
      const img = await bestFrame(vr, t, path.join(thDir, `_kare_${k + 1}`), items[k]);
      const alts = opts ? opts.get(String(k)) || [] : [];
      thumbs.push({ t, img, logo, alts, text: alts.length ? alts[0].slice() : textFor(items[k], vr), layout: LAYOUT_ORDER[k % N_LAYOUTS], tOff: { x: 0, y: 0 }, lOff: { x: 0, y: 0 }, mOff: { x: 0, y: 0 } });
    }
    selected = 0;
    $('th_l1').value = thumbs[0].text[0]; $('th_l2').value = thumbs[0].text[1];
    renderList();
    const files = saveAll();
    for (const n of fs.readdirSync(thDir)) if (/^_kare_/.test(n)) { try { fs.unlinkSync(path.join(thDir, n)); } catch (e) { /* kalabilir */ } }
    if (ST.ep && !episodeNo()) log('ℹ ' + T('Bölüm numarası bulunamadı: Kapak > Bölüm numarası bölümüne elle yaz.'));
    log(`✔ ${files.length} ${T('kapak önerisi hazır')} (1280x720): ${thDir}`);
    return `${files.length} ${T('kapak önerisi hazır')} · ${T('beğendiğine tıkla, yazıyı düzenle')}`;
  }, 'th_stat', null, T('Kapaklar hazırlanıyor'));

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
    if (d) { d.layout = (d.layout + 1) % N_LAYOUTS; d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; render(d.cv, d); saveSoon(); }
  };
  $('th_posreset').onclick = () => {
    const d = thumbs[selected];
    if (d) { d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; d.mOff = { x: 0, y: 0 }; d.eOff = { x: 0, y: 0 }; render(d.cv, d); if (thDir) saveThumb(d, selected); }
  };
  // 1.1.0'daki tek logo boyutu ayari yeni ayar kaydina tasinir
  if (!localStorage.getItem(SET_KEY) && localStorage.getItem(LOGO_SIZE_KEY)) $('th_logosize').value = localStorage.getItem(LOGO_SIZE_KEY);
  U.bindPrefs(SET_KEY, SET_IDS, rerenderAll);
  const pct = (v) => v + '%';
  ['th_tsize', 'th_stroke', 'th_bright', 'th_contrast', 'th_sat', 'th_zoom', 'th_logosize', 'th_logoalpha'].forEach((id) => U.showVal(id, pct));
  U.showVal('th_tilt', (v) => v + '°');
  U.showVal('th_fw', (v) => v + ' px');
  U.showVal('th_vigs', pct);
  U.showVal('th_glowsize', pct);
  U.showVal('th_msize', pct);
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
  async function shiftFrame(dir) {
    const d = thumbs[selected];
    if (!d || !lastVr || !thDir) return;
    const t = Math.max(0, d.t + dir * FRAME_STEP);
    const tmp = path.join(thDir, `_kare_kaydir_${selected + 1}.jpg`);
    try {
      d.grade = null; d.img = await loadImg(await grabFrame(lastVr, t, tmp));
      d.t = t;
      render(d.cv, d);
      saveThumb(d, selected);
      $('th_stat').className = 'jobstat ok'; $('th_stat').textContent = `${T('Kare')}: ${A.ytTime(t)}`;
    } catch (e) {
      log('⚠ ' + e.message);
    } finally {
      try { fs.unlinkSync(tmp); } catch (e) { /* yok */ }
    }
  }
  $('th_prev').onclick = () => shiftFrame(-1);
  $('th_next').onclick = () => shiftFrame(1);
  $('th_save').onclick = () => {
    const d = thumbs[selected];
    if (!d || !thDir) return;
    const file = saveThumb(d, selected);
    log('✔ ' + T('Kapak kaydedildi') + ': ' + file);
    $('th_stat').className = 'jobstat ok'; $('th_stat').textContent = '✔ ' + T('Kapak kaydedildi') + ': ' + path.basename(file);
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
    await applyLogo(0);
  };
  $('th_logonext').onclick = () => applyLogo(1);
  $('th_logoretry').onclick = () => applyLogo(0, true);
  const searchNow = (names) => autoSearch(names).catch((e) => log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message));
  $('th_game').addEventListener('input', () => {
    typedGame = $('th_game').value.trim();
    clearTimeout(typeTimer); typeNo++;
    typeTimer = setTimeout(() => searchNow(true), TYPE_WAIT);
  });
  $('th_game').addEventListener('change', () => {
    typedGame = $('th_game').value.trim(); clearTimeout(typeTimer);
    if (!logoState || logoState.game !== gameKey(typedGame)) { logoState = null; searchNow(false); }
  });
  $('th_game').value = localStorage.getItem(GAME_KEY) || '';
  window.ACTHUMB = { gameOf, setEpisode, logoFor: (game) => (game ? setLogo(game, 0) : Promise.resolve(null)) };
})();
