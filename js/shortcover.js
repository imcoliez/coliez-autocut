// Shorts / Reels kapagi (1080x1920): klibin en canli karesi + anin vurucu cumlesi, kapak yapicinin renkleri ve cercevesiyle.
// Yazi, YouTube Shorts arayuzunun (alt kisim, sag dugmeler) ve Instagram profil kirpmasinin (ortadaki 3:4) icinde kalir.
(function () {
  'use strict';

  const CW = 1080, CH = 1920;
  const TEXT_Y = 0.38;            // yazi bloku ortasi (yukseklige oran): 3:4 kirpmanin ve Shorts arayuzunun icinde
  const TEXT_MAX_W = 920;
  const FONT = 'Impact, "Arial Black", sans-serif';
  const SIZE_START = 250, SIZE_MIN = 70;
  const TILT = -0.045;
  const BORDER_SCALE = 1.5, BORDER_IN = 4;
  const LINE_MAX = 16;            // tek satira sigacak harf (ustu iki satira bolunur)

  // Cumleyi dengeli iki satira bol (tek kisa satir tek kalir)
  function splitLines(text) {
    const ws = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    if (ws.join(' ').length <= LINE_MAX || ws.length === 1) return [ws.join(' ')];
    let best = 1, bd = Infinity;
    for (let k = 1; k < ws.length; k++) {
      const d = Math.abs(ws.slice(0, k).join(' ').length - ws.slice(k).join(' ').length);
      if (d < bd) { bd = d; best = k; }
    }
    return [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
  }

  // Karenin canliligi: parlaklik, kontrast, doygunluk (karanlik / duz kareler elenir)
  function liveliness(data) {
    let sum = 0, sq = 0, n = 0, sat = 0;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += y; sq += y * y; n++;
      sat += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    }
    if (!n) return 0;
    const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
    return sd + 0.35 * Math.min(mean, 150) + 0.25 * (sat / n);
  }

  // Profesyonel kare puani: netlik (bulanik aksiyon karesi elenir), pozlama (karanlik / patlamis kare elenir),
  // ortadaki ayrinti (karakter / olay kadrajin ortasindaysa one cikar), renk. data: RGBA, w x h kucuk kare.
  const SHARP_REF = 900, CENTER_W = 0.6;
  function frameScore(data, w, h) {
    const n = w * h;
    if (!n || data.length < n * 4) return 0;
    const y = new Float32Array(n);
    let sum = 0, sat = 0, dark = 0, blown = 0;
    for (let i = 0; i < n; i++) {
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      const v = 0.299 * r + 0.587 * g + 0.114 * b;
      y[i] = v; sum += v;
      sat += Math.max(r, g, b) - Math.min(r, g, b);
      if (v < 28) dark++; else if (v > 245) blown++;
    }
    let lap = 0, lapC = 0, cnt = 0, cntC = 0;
    const x0 = w * (1 - CENTER_W) / 2, x1 = w - x0, y0 = h * (1 - CENTER_W) / 2, y1 = h - y0;
    for (let j = 1; j < h - 1; j++) {
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i;
        const l = 4 * y[k] - y[k - 1] - y[k + 1] - y[k - w] - y[k + w];
        lap += l * l; cnt++;
        if (i >= x0 && i < x1 && j >= y0 && j < y1) { lapC += l * l; cntC++; }
      }
    }
    const mean = sum / n;
    const sharp = Math.min(1.5, (cnt ? lap / cnt : 0) / SHARP_REF);
    const center = Math.min(1.5, (cntC ? lapC / cntC : 0) / SHARP_REF);
    const expo = 1 - Math.min(1, Math.abs(mean - 125) / 125);
    const bad = (dark + blown) / n;
    return 40 * sharp + 30 * center + 20 * expo + 10 * Math.min(1, sat / n / 90) - 60 * Math.max(0, bad - 0.35);
  }

  // Menu / harita / yukleme ekrani elenir: oyun goruntusu yaklasik 1 saniyede belirgin degisir, menu yerinde durur.
  // frames: [{t, data, probe?}] (kucuk RGBA kareler). probe: kaynakta yarim saniye sonraki kare (kesimden sonrasi olsa bile);
  // yoksa zamanca en yakin komsuya bakilir. Neredeyse ayniysa kareye ceza yazilir.
  const STILL_DIFF = 4, STILL_MAX_GAP = 2.5, STILL_PENALTY = 80;
  function stillPenalties(frames) {
    return frames.map((f, i) => {
      let near = f.probe && f.probe.length === f.data.length ? { data: f.probe } : null, gap = STILL_MAX_GAP;
      if (!near) frames.forEach((o, j) => { const d = Math.abs(o.t - f.t); if (i !== j && d > 0.05 && d <= gap && o.data.length === f.data.length) { gap = d; near = o; } });
      if (!near) return 0;
      let sum = 0, n = 0;
      for (let k = 1; k < f.data.length; k += 4) { sum += Math.abs(f.data[k] - near.data[k]); n++; }
      return n && sum / n < STILL_DIFF ? STILL_PENALTY : 0;
    });
  }

  // Yazinin konacagi yukseklik: aday bantlardan en az ayrintili olani (yazi karakterin / olayin ustune binmez).
  // Bantlar Instagram 3:4 kirpmasinin ve Shorts arayuzunun (alt kisim) icinde.
  const TEXT_SPOTS = [0.25, TEXT_Y, 0.62];
  const SPOT_HALF = 0.07;
  function textSpot(data, w, h) {
    if (!w || !h || data.length < w * h * 4) return TEXT_Y;
    const lum = (i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    let best = TEXT_Y, bv = Infinity;
    for (const c of TEXT_SPOTS) {
      const j0 = Math.max(1, Math.floor((c - SPOT_HALF) * h)), j1 = Math.min(h - 1, Math.ceil((c + SPOT_HALF) * h));
      let e = 0, n = 0;
      for (let j = j0; j < j1; j++) {
        for (let i = 1; i < w - 1; i++) {
          const k = j * w + i, l = 4 * lum(k) - lum(k - 1) - lum(k + 1) - lum(k - w) - lum(k + w);
          e += l * l; n++;
        }
      }
      const v = (n ? e / n : 0) * (c === TEXT_Y ? 0.85 : 1);  // esitlikte klasik yer
      if (v < bv) { bv = v; best = c; }
    }
    return best;
  }

  // Kareyi canlandiran hafif renk ayari: karanlik kare acilir, soluk renkler ve dusuk kontrast biraz guclenir
  function autoGrade(data) {
    let sum = 0, sq = 0, sat = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += y; sq += y * y; n++;
      sat += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    }
    if (!n) return { b: 100, c: 100, s: 100 };
    const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean)), clamp = (v, a, z) => Math.round(Math.max(a, Math.min(z, v)));
    return { b: clamp(100 + (105 - mean) * 0.45, 96, 128), c: clamp(100 + (62 - sd) * 0.5, 104, 116), s: clamp(100 + (70 - sat / n) * 0.7, 108, 138) };
  }

  // Iki satir arasina ek bosluk (yazi boyunun orani): ustteki S/C cengeli, alttaki I/O/U/G noktasi kalin kenarin altinda kalmasin
  const lineGap = (l1, l2) => (l1 && l2 ? (/[ŞÇşç]/.test(l1) ? 0.15 : 0) + (/[İÖÜĞ]/.test(l2) ? 0.04 : 0) : 0);

  // Kaydedilen kapak bilgisi (sonradan duzenlemek icin) dogrulanir
  function readMeta(obj) {
    if (!obj || typeof obj !== 'object' || typeof obj.frame !== 'string') return null;
    const text = Array.isArray(obj.text) ? [String(obj.text[0] || ''), String(obj.text[1] || '')] : ['', ''];
    const alts = Array.isArray(obj.alts) ? obj.alts.filter((x) => Array.isArray(x)).map((x) => [String(x[0] || ''), String(x[1] || '')]).slice(0, 6) : [];
    const n = (v, d) => (Number.isFinite(+v) ? +v : d);
    return { frame: obj.frame, t: n(obj.t, 0), text, alts, ty: n(obj.ty, TEXT_Y), size: Math.max(50, Math.min(160, n(obj.size, 100))),
      tOff: { x: n(obj.tOff && obj.tOff.x, 0), y: n(obj.tOff && obj.tOff.y, 0) }, lOff: { x: n(obj.lOff && obj.lOff.x, 0), y: n(obj.lOff && obj.lOff.y, 0) },
      game: typeof obj.game === 'string' ? obj.game : '' };
  }

  // Secilen klasorde kapak yoksa: videonun klasoru secilmistir (icindeki Shorts), ya da ust klasor (en yeni video)
  const COVER_META = /_kapak\.json$/i;
  function coverDir(fs, path, dir) {
    const names = (d) => { try { return fs.readdirSync(d); } catch (e) { return []; } };
    const has = (d) => names(d).some((n) => COVER_META.test(n));
    const age = (d) => { try { return fs.statSync(d).mtimeMs; } catch (e) { return 0; } };
    const near = [dir, path.join(dir, 'Shorts'), path.join(path.dirname(dir), 'Shorts')].find(has);
    return near || names(dir).map((n) => path.join(dir, n, 'Shorts')).filter(has).sort((a, b) => age(b) - age(a))[0] || dir;
  }

  const api = { coverDir, autoGrade, lineGap, splitLines, liveliness, frameScore, stillPenalties, textSpot, readMeta, CW, CH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.ACF) return;

  // ---------- panel tarafi ----------
  const fs = require('fs'), path = require('path');
  const $ = (id) => document.getElementById(id);
  const T = (x) => (window.ACI18N && window.ACI18N.t ? window.ACI18N.t(x) : x);
  const val = (id, def) => { const e = $(id); return e && e.value ? e.value : def; };
  const FRAME_STEP = 1.0, SAVE_DELAY = 500, LIST_W = 270;

  const loadImg = (file) => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('img'));
    im.src = window.ACF.fileUrlOf(file) + '?' + Date.now();
  });
  function pixels(img) {
    const c = document.createElement('canvas'), W = 108, H = 192;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    return { data: g.getImageData(0, 0, W, H).data, W, H };
  }

  function strokeText(g, t, x, y, fill, size) {
    g.lineJoin = 'round'; g.miterLimit = 2;
    g.save(); g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
    g.fillStyle = '#000'; g.fillText(t, x, y); g.restore();
    g.lineWidth = size * 0.2; g.strokeStyle = '#000'; g.strokeText(t, x, y);
    g.fillStyle = fill; g.fillText(t, x, y);
  }
  function fit(g, lines, scale) {
    let size = SIZE_START;
    for (; size > SIZE_MIN; size -= 6) {
      g.font = `${size}px ${FONT}`;
      if (Math.max(...lines.map((l) => g.measureText(l).width)) <= TEXT_MAX_W) break;
    }
    size = Math.round(size * (scale || 1));
    g.font = `${size}px ${FONT}`;
    return size;
  }
  // Oyun logosu yazinin hemen ustunde durur; ustte yer yoksa altina gecer. Suruklenince d.lOff kadar kayar.
  let gameLogo = null, gameName = '';
  const LOGO_W = 460, LOGO_H = 170, LOGO_GAP = 26, LOGO_TOP = 215;   // Instagram profilindeki 3:4 kirpma ustten 240 piksel alir
  function drawLogo(g, d, ty, textH) {
    d.lBox = null;
    const on = $('vr_clogo');
    if (!gameLogo || (on && !on.checked)) return;
    const s = (+val('vr_clogosize', 100) || 100) / 100, k = Math.min((LOGO_W * s) / gameLogo.width, (LOGO_H * s) / gameLogo.height);
    const w = gameLogo.width * k, h = gameLogo.height * k, off = d.lOff || { x: 0, y: 0 }, half = textH / 2 + LOGO_GAP;
    const up = ty - half - h, x = (CW - w) / 2 + off.x, y = (up >= LOGO_TOP ? up : ty + half) + off.y;
    g.save(); g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 22; g.shadowOffsetY = 5;
    g.drawImage(gameLogo, x, y, w, h); g.restore();
    d.lBox = { x, y, w, h };
  }
  function setLogo(img, game) {
    gameLogo = img || null; gameName = game || '';
    covers.forEach((d) => { render(d.cv, d); saveSoon(d); });
  }
  // d: {img, text: [satir1, satir2], tOff: {x, y}} -> d.cv (1080x1920) uzerine cizer
  function render(cv, d) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, CW, CH);
    if (!d.grade) d.grade = autoGrade(pixels(d.img).data);
    g.filter = `brightness(${d.grade.b}%) contrast(${d.grade.c}%) saturate(${d.grade.s}%)`;
    g.drawImage(d.img, 0, 0, CW, CH);
    g.filter = 'none';
    const ty = CH * (d.ty || TEXT_Y) + d.tOff.y;
    let textH = 0;
    const gr = g.createLinearGradient(0, ty - CH * 0.2, 0, ty + CH * 0.2);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    const lines = d.text.map((l) => String(l || '').trim().toLocaleUpperCase('tr')).filter(Boolean);
    if (lines.length) {
      const size = fit(g, lines, (d.size || 100) / 100), lh = size * (1.02 + lineGap(lines[0], lines[1]));
      const c1 = val('th_c1', '#FFFFFF'), c2 = val('th_c2', '#FFD600');
      g.save();
      g.translate(CW / 2 + d.tOff.x, ty); g.rotate(TILT);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const y0 = -((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => strokeText(g, l, 0, y0 + i * lh, lines.length > 1 && i === lines.length - 1 ? c2 : c1, size));
      g.restore();
      textH = lines.length * lh;
    }
    drawLogo(g, d, ty, textH);
    if (!$('th_frame') || $('th_frame').checked) {
      const B = Math.round((+val('th_fw', 14) || 0) * BORDER_SCALE);
      if (B > 0) {
        g.lineWidth = B; g.strokeStyle = val('th_fcol', '#FFD600');
        g.strokeRect(B / 2, B / 2, CW - B, CH - B);
        g.lineWidth = BORDER_IN; g.strokeStyle = '#000';
        g.strokeRect(B + BORDER_IN / 2, B + BORDER_IN / 2, CW - 2 * B - BORDER_IN, CH - 2 * B - BORDER_IN);
      }
    }
  }

  // ---------- duzenlenebilir liste ----------
  let covers = [], selected = 0;
  const metaOf = (out) => out.replace(/\.jpg$/i, '.json');
  const rawOf = (out) => out.replace(/\.jpg$/i, '_kare.jpg');
  function save(d) {
    const url = d.cv.toDataURL('image/jpeg', 0.92);
    fs.writeFileSync(d.out, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    try {
      fs.writeFileSync(metaOf(d.out), JSON.stringify({ frame: path.basename(d.raw || ''), t: d.t, text: d.text, alts: d.alts || [], ty: d.ty, size: d.size, tOff: d.tOff, lOff: d.lOff, game: gameName }), 'utf8');
    } catch (e) { /* bilgi yazilamazsa kapak yine kayitli */ }
  }
  // ham kareyi (yazisiz) kapagin yanina kaydet: sonradan acilip yazisi degistirilebilsin
  function saveRaw(d) {
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    c.getContext('2d').drawImage(d.img, 0, 0, CW, CH);
    const url = c.toDataURL('image/jpeg', 0.92);
    d.raw = rawOf(d.out);
    fs.writeFileSync(d.raw, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  }
  function spotOf(img) {
    const c = document.createElement('canvas'), W = 54, H = 96;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    return textSpot(g.getImageData(0, 0, W, H).data, W, H);
  }
  const timers = new Map();
  function saveSoon(d) { clearTimeout(timers.get(d)); timers.set(d, setTimeout(() => save(d), SAVE_DELAY)); }
  function select(k) {
    selected = k;
    const d = covers[k];
    if (!d) return;
    $('vr_cl1').value = d.text[0] || ''; $('vr_cl2').value = d.text[1] || '';
    if ($('vr_csize')) $('vr_csize').value = d.size || 100;
    renderAlts(d);
    $('vr_cprev').disabled = $('vr_cnext').disabled = !d.grab;
    covers.forEach((x, i) => x.cv.classList.toggle('on', i === k));
  }
  // modelin yazdigi diger secenekler: tikla, kapaga gelsin
  function renderAlts(d) {
    const box = $('vr_calts');
    if (!box) return;
    box.textContent = '';
    for (const o of d.alts || []) {
      const b = document.createElement('button');
      b.className = 'sec';
      b.textContent = o.filter(Boolean).join(' / ');
      b.onclick = () => { d.text = [o[0] || '', o[1] || '']; $('vr_cl1').value = d.text[0]; $('vr_cl2').value = d.text[1]; render(d.cv, d); save(d); };
      box.appendChild(b);
    }
    box.style.display = (d.alts || []).length ? '' : 'none';
  }
  function startDrag(ev, k) {
    ev.preventDefault();
    select(k);
    const d = covers[k], r = d.cv.getBoundingClientRect(), sc = CW / r.width;
    const px = (ev.clientX - r.left) * sc, py = (ev.clientY - r.top) * sc, b = d.lBox;
    const onLogo = !!b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
    const o0 = Object.assign({ x: 0, y: 0 }, onLogo ? d.lOff : d.tOff), x0 = ev.clientX, y0 = ev.clientY;
    let moved = false;
    const move = (e) => {
      const dx = (e.clientX - x0) * sc, dy = (e.clientY - y0) * sc;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      const ty = d.ty || TEXT_Y;
      if (onLogo) d.lOff = { x: Math.max(-CW, Math.min(CW, o0.x + dx)), y: Math.max(-CH, Math.min(CH, o0.y + dy)) };
      else d.tOff = { x: Math.max(-CW / 2, Math.min(CW / 2, o0.x + dx)), y: Math.max(-CH * ty, Math.min(CH * (1 - ty), o0.y + dy)) };
      render(d.cv, d);
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if (moved) save(d);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }
  function reset() {
    covers = []; selected = 0;
    $('vr_covers').textContent = '';
    $('vr_cedit').style.display = 'none';
  }
  function show(d) {
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH; cv.className = 'thumb';
    cv.title = path.basename(d.out);
    d.cv = cv;
    render(cv, d);
    const k = covers.length;
    covers.push(d);
    cv.onmousedown = (ev) => startDrag(ev, k);
    $('vr_covers').appendChild(cv);
    $('vr_cedit').style.display = 'block';
    if (k === 0) select(0);
  }

  // frames: aday kare dosyalari (dikey) + zamanlari; en canlisi secilir. grab(t, file): o anin dikey karesini alir
  // text: "cumle" ya da [satir1, satir2]; alts: modelin diger secenekleri
  async function make(frames, text, out, grab, alts) {
    const cands = [];
    for (const f of frames) {
      try { const img = await loadImg(f.file); cands.push(Object.assign({ img, t: f.t, probe: f.probe ? pixels(await loadImg(f.probe)).data : null }, pixels(img))); } catch (e) { /* aday atlanir */ }
    }
    if (!cands.length) return null;
    const still = stillPenalties(cands), pts = cands.map((c, i) => frameScore(c.data, c.W, c.H) - still[i]);
    const best = cands[pts.indexOf(Math.max(...pts))];
    const ls = Array.isArray(text) ? text : splitLines(text);
    const d = { img: best.img, t: best.t, text: [ls[0] || '', ls[1] || ''], alts: alts || [], ty: spotOf(best.img), size: 100, tOff: { x: 0, y: 0 }, out, grab };
    show(d);
    saveRaw(d);
    save(d);
    return out;
  }
  // Daha once cikarilmis Shorts kapaklarini klasorden ac (Hepsini yap'tan sonra da duzenlenebilsin)
  async function load(picked) {
    const dir = coverDir(fs, path, picked), names = fs.readdirSync(dir).filter((n) => COVER_META.test(n)).sort();
    if (!names.length) throw new Error(T('Bu klasörde düzenlenebilir Shorts kapağı yok (eski sürümle çıkarılmış olabilir).'));
    reset();
    let logoOk = false;
    for (const n of names) {
      try {
        const m = readMeta(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
        if (!m) continue;
        if (!logoOk && window.ACTHUMB) {
          logoOk = true; gameLogo = null; gameName = m.game;
          if (m.game) { try { gameLogo = await window.ACTHUMB.logoFor(m.game); } catch (e) { /* logosuz devam */ } }
        }
        const raw = path.join(dir, m.frame);
        const img = await loadImg(raw);
        show(Object.assign(m, { img, raw, out: path.join(dir, n.replace(/\.json$/i, '.jpg')), grab: null }));
      } catch (e) { window.ACF.log('⚠ ' + T('Kapak açılamadı: ') + n); }
    }
    return covers.length;
  }

  async function shift(dir) {
    const d = covers[selected];
    if (!d || !d.grab) return;
    const t = Math.max(0, d.t + dir * FRAME_STEP);
    const tmp = d.out.replace(/\.jpg$/i, '_kaydir.jpg');
    try {
      const f = await d.grab(t, tmp);
      if (!f) return;
      d.img = await loadImg(f); d.grade = null;
      d.t = t;
      saveRaw(d);
      render(d.cv, d);
      save(d);
    } catch (e) {
      window.ACF.log('⚠ ' + T('Kare alınamadı: ') + e.message);
    } finally {
      try { fs.unlinkSync(tmp); } catch (e) { /* yok */ }
    }
  }
  const edit = () => {
    const d = covers[selected];
    if (!d) return;
    d.text = [$('vr_cl1').value, $('vr_cl2').value];
    render(d.cv, d);
    saveSoon(d);
  };
  $('vr_cl1').oninput = edit;
  $('vr_cl2').oninput = edit;
  $('vr_cprev').onclick = () => shift(-1);
  $('vr_cnext').onclick = () => shift(1);
  $('vr_creset').onclick = () => { const d = covers[selected]; if (d) { d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; d.size = 100; if ($('vr_csize')) $('vr_csize').value = 100; render(d.cv, d); save(d); } };
  if ($('vr_csize')) $('vr_csize').oninput = () => { const d = covers[selected]; if (!d) return; d.size = +$('vr_csize').value || 100; render(d.cv, d); saveSoon(d); };
  if ($('vr_cload')) {
    $('vr_cload').onclick = async () => {
      const st = $('vr_cloadstat');
      try {
        const start = window.ACF.rootDir();
        const r = window.cep.fs.showOpenDialogEx(false, true, T('Shorts klasörünü seç'), start, []);
        const dir = r && r.data && r.data[0];
        if (!dir) return;
        const n = await load(dir);
        st.className = 'jobstat ok'; st.textContent = `✔ ${n} ${T('kapak açıldı: birine tıkla, yazısını değiştir')}`;
      } catch (e) { st.className = 'jobstat err'; st.textContent = e.message; }
    };
  }
  // Kapak sekmesindeki renk / cerceve degisince Shorts kapaklari da yenilenir
  ['vr_clogo', 'vr_clogosize', 'th_c1', 'th_c2', 'th_frame', 'th_fcol', 'th_fw'].forEach((id) => {
    const e = $(id);
    if (!e) return;
    const re = () => covers.forEach((d) => { render(d.cv, d); saveSoon(d); });
    e.addEventListener('input', re); e.addEventListener('change', re);
  });

  window.ACSHCOVER = Object.assign({ make, reset, load, setLogo }, api);
})();
