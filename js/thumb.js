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
  const https = require('https');

  const TW = 1280, TH = 720, N_DEF = 5, FRAME_STEP = 1.5, YT_MAX_BYTES = 2 * 1024 * 1024, JPG_QUALITY = 0.92;
  const BORDER = 14, BORDER_IN = 3, BORDER_COLOR = '#FFD600';
  const SET_KEY = 'coliezautocut_thumb', GAME_KEY = 'coliezautocut_game', LOGO_KEY = 'coliezautocut_logos', LOGO_SIZE_KEY = 'coliezautocut_logosize';
  const LOGO_SIZE_MIN = 40, LOGO_SIZE_MAX = 200, LOGO_SIZE_DEF = 100;
  const logoDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'ColiezAutoCut', 'logos');

  // ---------- oyun adi + logo ----------
  // Yaygin kisaltmalar -> Steam'deki ad
  const ALIAS = {
    'gta 5': 'Grand Theft Auto V', 'gta v': 'Grand Theft Auto V', 'gta5': 'Grand Theft Auto V', 'gta': 'Grand Theft Auto V',
    'cs2': 'Counter-Strike 2', 'cs 2': 'Counter-Strike 2', 'csgo': 'Counter-Strike 2',
    'pz': 'Project Zomboid', 'zomboid': 'Project Zomboid',
    'bannerlord': 'Mount & Blade II: Bannerlord', 'warband': 'Mount & Blade: Warband',
    'rdr2': 'Red Dead Redemption 2', 'ets2': 'Euro Truck Simulator 2', 'pubg': 'PUBG: BATTLEGROUNDS',
    'aoh3': 'Age of History 3', 'skyrim': 'The Elder Scrolls V: Skyrim Special Edition'
  };
  const logoMap = () => { try { return JSON.parse(localStorage.getItem(LOGO_KEY) || '{}'); } catch (e) { return {}; } };
  const gameKey = (g) => String(g || '').trim().toLocaleLowerCase('tr');

  // Medya yolu / sequence adindan oyun adi tahmini (ShadowPlay / ReLive klasor adlari). Bulunamazsa son kullanilan oyun.
  function guessGame(media, seqName, noFallback) {
    const cands = [];
    if (media) { cands.push(path.basename(path.dirname(media))); cands.push(path.basename(media, path.extname(media))); }
    if (seqName) cands.push(seqName);
    const SKIP = /^(desktop|masaüstü|videos?|videolar|captures?|recordings?|kayıtlar|replays?|clips?|obs|radeon relive|nvidia|shadowplay|downloads?|indirilenler)$/i;
    for (const c of cands) {
      const t = String(c).replace(/[_.]+/g, ' ').replace(/\b(replay|clip|instant|\d{2,4}([-.:]\d{1,2}){1,5})\b/gi, ' ')
        .replace(/[\d-]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (t.length >= 3 && /\p{L}{3}/u.test(t) && !SKIP.test(t)) return t;
    }
    return noFallback ? '' : localStorage.getItem(GAME_KEY) || '';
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
  function getJson(url) {
    return new Promise((resolve, reject) => {
      https.get(url, { headers: { 'User-Agent': 'ColiezAutoCut' }, timeout: 15000 }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
        let d = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { d += c; });
        res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
      }).on('error', reject).on('timeout', function () { this.destroy(new Error('zaman aşımı')); });
    });
  }
  function download(url, file) {
    return new Promise((resolve) => {
      https.get(url, { headers: { 'User-Agent': 'ColiezAutoCut' }, timeout: 20000 }, (res) => {
        if (res.statusCode !== 200 || !/image/.test(res.headers['content-type'] || '')) { res.resume(); return resolve(false); }
        const tmp = file + '.part', w = fs.createWriteStream(tmp);
        res.pipe(w);
        w.on('finish', () => { w.close(() => { try { fs.renameSync(tmp, file); resolve(true); } catch (e) { resolve(false); } }); });
        w.on('error', () => resolve(false));
      }).on('error', () => resolve(false)).on('timeout', function () { this.destroy(); resolve(false); });
    });
  }
  const STEAM_LOGO = (id) => [
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/logo.png`,
    `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/logo.png`
  ];
  // Steam'de olmayan oyunlar (Minecraft vb.) icin Wikipedia / Wikimedia logo dosyasi (PNG onizlemesi)
  const WIKI_BAD = /shirt|lego|pel[ií]cula|movie|film|marketplace|series/i;
  async function wikiLogo(game, file) {
    const words = String(game).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
    const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10' +
      `&gsrsearch=${encodeURIComponent(game + ' logo')}&prop=imageinfo&iiprop=url|mime&iiurlwidth=800`;
    const d = await getJson(url);
    const pages = Object.values((d.query && d.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const pg of pages) {
      const t = String(pg.title).toLowerCase(), ii = pg.imageinfo && pg.imageinfo[0];
      if (!ii || !/logo/.test(t) || WIKI_BAD.test(t) || !/\.(svg|png)$/.test(t)) continue;
      if (!words.every((w) => t.includes(w))) continue;
      if (await download(ii.thumburl || ii.url, file)) return file;
    }
    return null;
  }
  // Oyunun seffaf logosu: kullanicinin sectigi dosya > onbellek > Steam > Wikipedia. Donus: dosya yolu ya da null
  async function findLogo(game) {
    const k = gameKey(game);
    if (!k) return null;
    const own = logoMap()[k];
    if (own && fs.existsSync(own)) return own;
    fs.mkdirSync(logoDir, { recursive: true });
    const term = ALIAS[k] || game;
    let res = {};
    try { res = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=english`); } catch (e) { /* Wikipedia denenir */ }
    const items = (res.items || []).filter((x) => x.type === 'app');
    // ada en cok benzeyen once (ornek: "Grand Theft Auto V" -> "Grand Theft Auto V Enhanced")
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    items.sort((a, b) => (norm(b.name).startsWith(norm(term)) ? 1 : 0) - (norm(a.name).startsWith(norm(term)) ? 1 : 0));
    for (const it of items.slice(0, 4)) {
      const file = path.join(logoDir, `${it.id}.png`);
      if (fs.existsSync(file)) return file;
      for (const u of STEAM_LOGO(it.id)) { if (await download(u, file)) return file; }
    }
    const wfile = path.join(logoDir, 'wiki_' + k.replace(/[^a-z0-9]+/g, '_') + '.png');
    if (fs.existsSync(wfile)) return wfile;
    try { return await wikiLogo(term, wfile); } catch (e) { return null; }
  }

  // ---------- kapak yazisi ----------
  const HOOKS = ['BUNU GÖRMEN LAZIM', 'İNANAMADIM', 'OLAY ÇIKTI', 'BU NASIL OLDU?', 'KİMSE BEKLEMİYORDU', 'EFSANE AN', 'ŞOKE OLDUM'];
  const MAX_LINE = 18;
  // konu sanilmamasi gereken hitaplar
  const ADDRESS = new Set(['oğlum', 'olum', 'oglum', 'kanka', 'kardeşim', 'moruk', 'reis', 'hocam', 'aga', 'abi', 'abim', 'canım', 'kızım', 'ulan', 'lan']);
  const wordOk = (w) => !X.isSlang(w);
  const trimWords = X.trimWords;
  // Videonun konusu: tum altyazida en sik gecen anlamli kelimeler (oyun adi haric)
  function topicWords(vr, game) {
    const skip = new Set(X.content(game || ''));
    const cnt = new Map();
    for (const w of vr.words) {
      if (vr.flags.has(w)) continue;
      for (const c of X.content(w.text)) if (!skip.has(c) && c.length >= 4 && !ADDRESS.has(c) && wordOk(c)) cnt.set(c, (cnt.get(c) || 0) + 1);
    }
    return [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w.toLocaleUpperCase('tr'));
  }
  // Anin konusmasindan en vurucu kisa cumle (kufurlu satirlar alinmaz)
  function textFor(item, vr, k, topics) {
    const l2 = U.momentLine(vr, item.s, item.e, MAX_LINE) || 'EFSANE AN!';
    // tek oneriler videonun konusuyla baslar ("POLİS PEŞİMDE"), digerleri vurucu kalip
    const t = topics && topics.length ? topics[Math.floor(k / 2) % topics.length] : '';
    const l1 = k % 2 === 1 && t ? trimWords(`${t} ${HOOKS[(k + 3) % HOOKS.length]}`, MAX_LINE) : HOOKS[k % HOOKS.length];
    return [l1, l2];
  }

  // ---------- kare ----------
  function loudestAt(item, vr) {
    const lv = vr.lv, step = 1 / A.WIN;
    let bi = Math.floor((item.s + (item.e - item.s) / 2) * step), bv = -Infinity;
    for (let i = Math.floor((item.s + 1) * step); i < Math.min(lv.length, Math.floor((item.e - 1) * step)); i += 10) {
      if (lv[i] > bv) { bv = lv[i]; bi = i; }
    }
    return bi / step + 0.25; // tepkiden hemen sonraki kare
  }
  async function grabFrame(vr, t, file) {
    const p = U.piecesOf(vr.f.clips, t, t + 0.1)[0];
    if (!p) throw new Error(T('Bu aralıkta klip yok.'));
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-ss', p.m0.toFixed(3), '-i', p.media, '-frames:v', '1',
      '-vf', `scale=${TW}:${TH}:force_original_aspect_ratio=increase,crop=${TW}:${TH}`, '-q:v', '2', file]);
    if (r.code !== 0 || !fs.existsSync(file)) throw new Error(T('Kare alınamadı: ') + String(r.text).slice(-200));
    return file;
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
  const FRAME_OFFSETS = [-1.2, 0, 1.2];
  async function bestFrame(vr, t, base) {
    let best = null, bv = -1;
    for (let i = 0; i < FRAME_OFFSETS.length; i++) {
      try {
        const img = await loadImg(await grabFrame(vr, Math.max(0, t + FRAME_OFFSETS[i]), `${base}_${i}.jpg`));
        const v = liveliness(img);
        if (v > bv) { bv = v; best = img; }
      } catch (e) { /* bu aday atlanir */ }
    }
    if (!best) throw new Error(T('Kare alınamadı: ') + path.basename(base));
    return best;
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
      zoom: num('th_zoom', 100) / 100, vig: num('th_vigs', 60) / 100, tint: num('th_tint', 0) / 100,
      upper: $('th_upper').checked, tbox: $('th_tbox').checked, tboxcol: $('th_tboxcol').value || '#000000',
      mark: $('th_mark').value, mcol: $('th_mcol').value || '#FF2A2A', msize: num('th_msize', 100) / 100,
      logoAlpha: num('th_logoalpha', 100) / 100,
      frame: $('th_frame').checked, fcol: $('th_fcol').value || BORDER_COLOR, fw: num('th_fw', BORDER)
    };
    return ST;
  }

  // ---------- cizim ----------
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
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${(0.85 * k).toFixed(2)})`);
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
    const zoom = (d.layout === 3 ? 1.28 : 1) * ST.zoom;
    const sw = d.img.width / zoom, sh = d.img.height / zoom;
    g.save();
    g.filter = ST.filter;
    g.drawImage(d.img, (d.img.width - sw) / 2, (d.img.height - sh) / 2, sw, sh, 0, 0, TW, TH);
    g.restore();
    // hafif canlandirma
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 0, TW, TH);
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
    const c1 = ST.c1, c2 = ST.c2;
    g.textBaseline = 'alphabetic';
    // yazi: surukleme kaydirmasi (d.tOff) + ek egim; bant duzeninde bant da yaziyla birlikte kayar
    g.save(); g.translate(d.tOff.x, d.tOff.y);
    if (ST.tilt) { g.translate(TW / 2, TH / 2); g.rotate(ST.tilt); g.translate(-TW / 2, -TH / 2); }
    if (d.layout === 0) {
      const size = fitFont(g, lines, 640, 118);
      g.save(); g.translate(TW - 60, TH - 70); g.rotate(-0.06); g.textAlign = 'right';
      strokeText(g, l2, 0, 0, c2, size * 0.2);
      strokeText(g, l1, 0, -size * 1.02, c1, size * 0.2);
      g.restore();
      endText(g, d);
    } else if (d.layout === 1) {
      const gr = g.createLinearGradient(0, 0, TW * 0.7, 0);
      gr.addColorStop(0, 'rgba(0,0,0,.78)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
      const size = fitFont(g, lines, 600, 132);
      g.textAlign = 'left';
      strokeText(g, l1, 56, TH / 2 - 10, c1, size * 0.18);
      strokeText(g, l2, 56, TH / 2 + size * 0.98, c2, size * 0.18);
      endText(g, d);
    } else if (d.layout === 2) {
      const size = fitFont(g, lines, 1100, 120);
      g.textAlign = 'center';
      strokeText(g, l1, TW / 2, size + 40, c2, size * 0.2);
      strokeText(g, l2, TW / 2, size * 2.05 + 40, c1, size * 0.2);
      endText(g, d);
    } else if (d.layout === 3) {
      const size = fitFont(g, lines, 760, 124);
      g.textAlign = 'left';
      strokeText(g, l1, 50, TH - 60 - size * 1.02, c2, size * 0.2);
      strokeText(g, l2, 50, TH - 60, c1, size * 0.2);
      endText(g, d);
    } else if (d.layout === 5) {
      // ortada dev yazi: arka plan hafif kararir, 2. satir cok buyuk
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, TW, TH);
      const s1 = fitFont(g, [l1], 1000, 92);
      g.textAlign = 'center';
      strokeText(g, l1, TW / 2, TH / 2 - 40, c1, s1 * 0.2);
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
      strokeText(g, l1, px + 44, TH / 2 - 10, c1, size * 0.14);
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
    if (ST.frame) drawFrame(g);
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
    thumbs.forEach((x, i) => x.cv && x.cv.classList.toggle('on', i === k));
  }
  // Kapagin ustunde surukle: logoya basilirsa logo, baska yere basilirsa yazi tasinir
  function startDrag(ev, k) {
    ev.preventDefault();
    select(k);
    const d = thumbs[k], cv = d.cv, r = cv.getBoundingClientRect(), sc = TW / r.width;
    const px = (ev.clientX - r.left) * sc, py = (ev.clientY - r.top) * sc;
    const b = d.lBox;
    const inBox = (q) => q && px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h;
    const key = inBox(d.mBox) ? 'mOff' : inBox(b) ? 'lOff' : 'tOff';
    const o0 = Object.assign({}, d[key]), x0 = ev.clientX, y0 = ev.clientY;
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
  async function setLogo(game) {
    let logo = null;
    try {
      const f = await findLogo(game);
      if (f) logo = await loadImg(f);
      $('th_logo').textContent = f ? T('bulundu') : T('bulunamadı (Logo seç ile ekle)');
    } catch (e) { $('th_logo').textContent = T('internete bağlanılamadı'); log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message); }
    return logo;
  }

  $('th_go').onclick = () => sourceJob(async (f) => {
    const N = +$('th_n').value || N_DEF;
    let vr = U.getVr();
    if (!vr || vr.seqId !== f.info.seqId || vr.items.length < N) {
      await U.findVr(f, { n: N, len: 30 });
      vr = U.getVr();
    }
    if (!vr) return false;
    lastVr = vr;
    readSettings();
    let game = $('th_game').value.trim();
    if (!game) {
      const g1 = guessGame(f.clips[0] && f.clips[0].media, vr.name, true);
      game = g1 || spokenGame(vr.words) || localStorage.getItem(GAME_KEY) || '';
      $('th_game').value = game;
    }
    if (game) localStorage.setItem(GAME_KEY, game);
    $('info').textContent = T('Oyun logosu aranıyor...');
    const logo = game ? await setLogo(game) : null;
    const safe = String(vr.name || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
    thDir = path.join(A.exportDir(), `${safe} Kapak`);
    fs.mkdirSync(thDir, { recursive: true });
    thumbs = [];
    const items = vr.items.slice(0, N), topics = topicWords(vr, game);
    for (let k = 0; k < items.length; k++) {
      $('info').textContent = `${T('Kare alınıyor')} ${k + 1}/${items.length}`;
      const t = loudestAt(items[k], vr);
      const img = await bestFrame(vr, t, path.join(thDir, `_kare_${k + 1}`));
      thumbs.push({ t, img, logo, text: textFor(items[k], vr, k, topics), layout: LAYOUT_ORDER[k % N_LAYOUTS], tOff: { x: 0, y: 0 }, lOff: { x: 0, y: 0 }, mOff: { x: 0, y: 0 } });
    }
    selected = 0;
    $('th_l1').value = thumbs[0].text[0]; $('th_l2').value = thumbs[0].text[1];
    renderList();
    const files = saveAll();
    for (const n of fs.readdirSync(thDir)) if (/^_kare_/.test(n)) { try { fs.unlinkSync(path.join(thDir, n)); } catch (e) { /* kalabilir */ } }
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
    if (d) { d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; d.mOff = { x: 0, y: 0 }; render(d.cv, d); if (thDir) saveThumb(d, selected); }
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
      d.img = await loadImg(await grabFrame(lastVr, t, tmp));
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
    const logo = await setLogo(game);
    thumbs.forEach((d) => { d.logo = logo; render(d.cv, d); });
  };
  $('th_game').value = localStorage.getItem(GAME_KEY) || '';
})();
