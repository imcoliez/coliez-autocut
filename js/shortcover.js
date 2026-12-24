// Shorts / Reels kapagi (1080x1920): klibin en canli karesi (yapay zeka yeniden cizer) + anin vurucu cumlesi sahnenin icinde.
// Yazi, YouTube Shorts arayuzunun (alt kisim, sag dugmeler) ve Instagram profil kirpmasinin (ortadaki 3:4) icinde kalir.
(function () {
  'use strict';

  const CW = 1080, CH = 1920;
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
  // Ayni ekran baska bir anda aynen gorunuyorsa (yazisi degisse bile) menudur: oyun goruntusu tekrar etmez
  const SAME_DIFF = 8, SAME_SHARE = 0.62;
  function sameScreen(a, b) {
    let same = 0, n = 0;
    for (let k = 1; k < a.length; k += 4) { if (Math.abs(a[k] - b[k]) < SAME_DIFF) same++; n++; }
    return n > 0 && same / n >= SAME_SHARE;
  }
  function stillPenalties(frames) {
    return frames.map((f, i) => {
      if (f.probe && f.probe.length === f.data.length && sameScreen(f.data, f.probe)) return STILL_PENALTY;
      if (frames.some((o, j) => i !== j && Math.abs(o.t - f.t) > 0.05 && o.data.length === f.data.length && sameScreen(f.data, o.data))) return STILL_PENALTY;
      let near = f.probe && f.probe.length === f.data.length ? { data: f.probe } : null, gap = STILL_MAX_GAP;
      if (!near) frames.forEach((o, j) => { const d = Math.abs(o.t - f.t); if (i !== j && d > 0.05 && d <= gap && o.data.length === f.data.length) { gap = d; near = o; } });
      if (!near) return 0;
      let sum = 0, n = 0;
      for (let k = 1; k < f.data.length; k += 4) { sum += Math.abs(f.data[k] - near.data[k]); n++; }
      return n && sum / n < STILL_DIFF ? STILL_PENALTY : 0;
    });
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

  // Kaydedilen kapak bilgisi (sonradan duzenlemek icin) dogrulanir
  const PARTS = typeof window !== 'undefined' && window.ACCOVERPARTS ? window.ACCOVERPARTS : require('./coverparts.js');
  function readMeta(obj) {
    if (!obj || typeof obj !== 'object' || typeof obj.frame !== 'string') return null;
    const text = Array.isArray(obj.text) ? [String(obj.text[0] || ''), String(obj.text[1] || '')] : ['', ''];
    const alts = Array.isArray(obj.alts) ? obj.alts.filter((x) => Array.isArray(x)).map((x) => [String(x[0] || ''), String(x[1] || '')]).slice(0, 6) : [];
    const n = (v, d) => (Number.isFinite(+v) ? +v : d);
    const name = (v) => (typeof v === 'string' && v && !/[\\/]/.test(v) ? v : '');
    return { file: obj.frame, art: name(obj.art), cut: name(obj.mask), look: String(obj.look || 'kahraman'), fx: String(obj.fx || 'altin'), spot: Number.isInteger(obj.spot) ? obj.spot : -1, seed: n(obj.seed, 1), t: n(obj.t, 0), text, alts, size: Math.max(50, Math.min(160, n(obj.size, 100))),
      tOff: { x: n(obj.tOff && obj.tOff.x, 0), y: n(obj.tOff && obj.tOff.y, 0) }, lOff: { x: n(obj.lOff && obj.lOff.x, 0), y: n(obj.lOff && obj.lOff.y, 0) },
      parts: PARTS.read(obj.parts), game: typeof obj.game === 'string' ? obj.game : '' };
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

  const api = { coverDir, autoGrade, splitLines, liveliness, frameScore, stillPenalties, readMeta, CW, CH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.ACF || !window.ACPAINT) return;

  // ---------- panel tarafi ----------
  const fs = require('fs'), path = require('path'), SC = window.ACSCENETEXT, CS = window.ACCOVERSTYLE, P = window.ACPAINT, CP = window.ACCOVERPARTS;
  const $ = (id) => document.getElementById(id);
  const T = (x) => (window.ACI18N && window.ACI18N.t ? window.ACI18N.t(x) : x);
  const val = (id, def) => { const e = $(id); return e && e.value ? e.value : def; };
  const FACE_BONUS = 60, CALM_COST = 40, FRAME_STEP = 1.0, SAVE_DELAY = 500, LIST_W = 270;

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

  let gameLogo = null, gameName = '';
  const keyOf = (g) => (window.ACLOGO && window.ACLOGO.gameKey ? window.ACLOGO.gameKey(g || '') : String(g || '').trim().toLowerCase());
  // Panelde acik kapaklar su an acik videonun mu (oyun adi elle duzeltilince onlar da degissin, baska videonunkilere dokunulmasin)
  async function ofOpenVideo() {
    try {
      const A = window.ACF, name = JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name, base = name && covers.length ? A.videoFound(name) : '';
      return !!base && path.dirname(path.dirname(covers[0].out)).toLowerCase() === base.toLowerCase();
    } catch (e) { return false; }
  }
  async function setLogo(img, game) {
    gameLogo = img || null; gameName = game || '';
    const list = covers, mine = list.some((d) => d.game && keyOf(d.game) !== keyOf(game)) && await ofOpenVideo();
    list.filter((d) => mine || !d.game || keyOf(d.game) === keyOf(game)).forEach((d) => { d.logo = gameLogo; d.game = gameName; render(d.cv, d); saveSoon(d); });
  }
  // d: {frame, pic, mask, text: [satir1, satir2], fx, spot, tOff, lOff} -> cv (1080x1920)
  function render(cv, d) {
    const g = cv.getContext('2d'), src = d.pic || d.frame, on = $('vr_clogo');
    g.clearRect(0, 0, CW, CH);
    if (!d.pic) {
      if (!d.grade) d.grade = autoGrade(pixels(d.frame).data);
      g.filter = `brightness(${d.grade.b}%) contrast(${d.grade.c}%) saturate(${d.grade.s}%)`;
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, CW, CH);
    g.filter = 'none';
    const r = SC.draw(g, { img: src, W: CW, H: CH, subject: P.subjectFor(d, CW, CH), glow: P.glowOf(d), lines: d.text.map((l) => String(l || '').trim().toLocaleUpperCase('tr')), parts: d.parts, style: d.fx, scale: (d.size || 100) / 100,
      spot: d.spot >= 0 ? d.spot : undefined, off: d.tOff, seed: d.seed, logo: d.logo && (!on || on.checked) ? { img: d.logo, scale: ((+val('vr_clogosize', 100) || 100) / 100) * CP.get(d, 'logo').s, off: d.lOff } : null });
    d.lBox = r.lBox; d.rBoxes = r.rows; d.at = r.spot;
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
  const rawOf = (out) => out.replace(/\.jpg$/i, '_kare.jpg'), artOf = (out) => out.replace(/\.jpg$/i, '_resim.jpg'), cutOf = (out) => out.replace(/\.jpg$/i, '_kalip.png');
  const writeUrl = (file, url) => fs.writeFileSync(file, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  function save(d) {
    writeUrl(d.out, d.cv.toDataURL('image/jpeg', 0.92));
    // cizilen resim ve karakter kalibi ayri dosyada: yazi sonradan degisince yeniden cizdirmek gerekmez
    if (d.pic !== d.saved) {
      try {
        if (d.pic) { writeUrl(artOf(d.out), d.pic.toDataURL('image/jpeg', 0.94)); if (d.mask) writeUrl(cutOf(d.out), d.mask.toDataURL('image/png')); }
        d.saved = d.pic;
      } catch (e) { /* kapagin kendisi kayitli */ }
    }
    try {
      fs.writeFileSync(metaOf(d.out), JSON.stringify({ frame: path.basename(d.raw || ''), art: d.pic ? path.basename(artOf(d.out)) : '', mask: d.pic && d.mask ? path.basename(cutOf(d.out)) : '', look: d.look, fx: d.fx, spot: d.spot, seed: d.seed, t: d.t, text: d.text, alts: d.alts || [], size: d.size, tOff: d.tOff, lOff: d.lOff, parts: d.parts, game: d.game || '' }), 'utf8');
    } catch (e) { /* bilgi yazilamazsa kapak yine kayitli */ }
  }
  // ham kareyi (yazisiz) kapagin yanina kaydet: sonradan acilip yazisi degistirilebilsin
  function saveRaw(d) {
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    c.getContext('2d').drawImage(d.frame, 0, 0, CW, CH);
    d.raw = rawOf(d.out);
    writeUrl(d.raw, c.toDataURL('image/jpeg', 0.92));
  }
  const timers = new WeakMap();   // eski kapaklarin buyuk tuvalleri bellekte kalmasin
  function saveSoon(d) { clearTimeout(timers.get(d)); timers.set(d, setTimeout(() => { try { save(d); } catch (e) { window.ACF.log('⚠ ' + T('Kapak dosyaya yazılamadı') + ': ' + e.message); } }, SAVE_DELAY)); }
  function select(k) {
    selected = k;
    const d = covers[k];
    if (!d) return;
    $('vr_cl1').value = d.text[0] || ''; $('vr_cl2').value = d.text[1] || '';
    if ($('vr_csize')) $('vr_csize').value = d.size || 100;
    renderAlts(d);
    ed.sync();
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
    P.learn(video(covers[k]), covers[k], covers[k].game || gameName);
    const d = covers[k], r = d.cv.getBoundingClientRect(), sc = CW / r.width;
    const px = (ev.clientX - r.left) * sc, py = (ev.clientY - r.top) * sc, b = d.lBox;
    const onLogo = !!b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
    const line = onLogo ? '' : ed.grab(d, px, py);
    if (onLogo) ed.part('logo');
    const o0 = Object.assign({ x: 0, y: 0 }, line ? CP.get(d, line) : onLogo ? d.lOff : d.tOff), x0 = ev.clientX, y0 = ev.clientY;
    let moved = false;
    const move = (e) => {
      const dx = (e.clientX - x0) * sc, dy = (e.clientY - y0) * sc;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (line) CP.set(d, line, { x: o0.x + dx, y: o0.y + dy });
      else if (onLogo) d.lOff = { x: Math.max(-CW, Math.min(CW, o0.x + dx)), y: Math.max(-CH, Math.min(CH, o0.y + dy)) };
      else d.tOff = { x: Math.max(-CW / 2, Math.min(CW / 2, o0.x + dx)), y: Math.max(-CH / 2, Math.min(CH / 2, o0.y + dy)) };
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
  // n: hazirlanacak kapak sayisi (ogrenilen tarzlar buna gore dagitilir)
  let plan = [];
  const video = (d) => 'shorts|' + path.dirname(d.out);
  function reset(n, game) {
    covers = []; selected = 0; plan = CS.plan(n || 1, P.picks(), game || '');
    $('vr_covers').textContent = '';
    $('vr_cedit').style.display = 'none';
  }
  function show(d) {
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH; cv.className = 'thumb';
    cv.title = path.basename(d.out);
    d.cv = cv;
    d.logo = gameLogo; if (!d.game) d.game = gameName;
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
      try { const img = await loadImg(f.file); cands.push(Object.assign({ img, file: f.file, t: f.t, probe: f.probe ? await loadImg(f.probe).then((p) => pixels(p).data, () => null) : null }, pixels(img))); } catch (e) { /* aday atlanir */ }
    }
    if (!cands.length) return null;
    const still = stillPenalties(cands), pts = cands.map((c, i) => frameScore(c.data, c.W, c.H) - still[i]);
    // yuzu onden gorunen kare varsa o secilir (menu / harita kareleri haric)
    const seen = await P.faces(cands.map((c) => c.file)), front = window.ACSUBJECT.bestFaces(cands.map((c, i) => ({ t: c.t, faces: seen[i] })));
    cands.forEach((c, i) => {
      if (c.probe && window.ACSUBJECT.fixedCamera(c.data, c.probe, c.W, c.H)) pts[i] -= CALM_COST;   // konusma / dukkan ekrani: karsidaki kisi oyuncu degil
      else if (front[i] && c.probe && window.ACSUBJECT.pasted(c.data, c.probe, c.W, c.H, front[i])) front[i] = null;   // kareye yapistirilmis fotograf karakter sayilmaz
      else if (front[i] && !still[i]) pts[i] += FACE_BONUS;
    });
    const bi = pts.indexOf(Math.max(...pts)), best = cands[bi];
    const ls = Array.isArray(text) ? text : splitLines(text);
    const st = plan[covers.length % (plan.length || 1)] || { look: 'kahraman', fx: 'altin' };
    const d = { frame: best.img, face: front[bi], pic: null, mask: null, look: st.look, fx: st.fx, spot: -1, seed: 211 + covers.length * 37, t: best.t, text: [ls[0] || '', ls[1] || ''], alts: alts || [], size: 100, lOff: { x: 0, y: 0 }, tOff: { x: 0, y: 0 }, out, grab };
    show(d);
    saveRaw(d);
    save(d);
    return out;
  }
  // Butun Shorts bittikten sonra kapaklari tek seferde cizdirir (video kodlayiciyla ayni anda ekran kartini paylasmasin)
  async function paintAll(game) {
    const list = covers.filter((d) => !d.pic && d.look !== CS.RAW);
    if (!list.length || !$('th_ai').checked || !P.ready()) return 0;
    const shots = list.map((d) => d.frame);
    return P.paint(list.map((d) => ({ img: d.frame, face: d.face, look: d.look, seed: d.seed })), { game, tall: true, onDone: (i, pic, mask) => {
      const d = list[i];
      if (d.frame !== shots[i]) return;   // cizilirken baska kareye gecildi
      Object.assign(d, { pic, mask, subject: undefined });
      render(d.cv, d); save(d);
      if (covers[selected] === d) ed.sync();
    } });
  }
  const ed = P.editor('vr_c', { cur: () => covers[selected], redraw: (d) => render(d.cv, d), save, game: () => (covers[selected] && covers[selected].game) || gameName, tall: true, video: () => (covers[selected] ? video(covers[selected]) : ''),
    texts: (d) => { $('vr_cl1').value = d.text[0]; $('vr_cl2').value = d.text[1]; } });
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
        const raw = path.join(dir, path.basename(m.file)), frame = await loadImg(raw);
        let pic = null, mask = null;
        if (m.art) { try { pic = await P.keep(path.join(dir, m.art)); if (m.cut) mask = await P.keep(path.join(dir, m.cut)); } catch (e) { /* resim silinmis: videodaki kare kullanilir */ } }
        show(Object.assign({}, m, { frame, raw, pic, mask, saved: pic, out: path.join(dir, n.replace(/\.json$/i, '.jpg')), grab: null }));
      } catch (e) { window.ACF.log('⚠ ' + T('Kapak açılamadı: ') + n); }
    }
    return covers.length;
  }

  let shifting = false;   // art arda basinca iki is ayni dosyaya yazmasin
  async function shift(dir) {
    const d = covers[selected];
    if (!d || !d.grab || shifting) return;
    shifting = true;
    const t = Math.max(0, d.t + dir * FRAME_STEP);
    const tmp = d.out.replace(/\.jpg$/i, '_kaydir.jpg');
    try {
      const f = await d.grab(t, tmp);
      if (!f) return;
      if (d.pic) d.past = (d.past || []).concat({ pic: d.pic, mask: d.mask, look: d.look }).slice(-6);
      Object.assign(d, { frame: await loadImg(f), face: null, pic: null, mask: null, subject: undefined, grade: null });
      ed.sync();
      d.t = t;
      saveRaw(d);
      render(d.cv, d);
      save(d);
    } catch (e) {
      window.ACF.log('⚠ ' + T('Kare alınamadı: ') + e.message);
    } finally {
      shifting = false;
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
  $('vr_cspot').onclick = () => { const d = covers[selected]; if (d) { d.spot = ((d.at || 0) + 1) % SC.spotsOf(true).length; CP.unmove(d); d.tOff = { x: 0, y: 0 }; render(d.cv, d); save(d); } };
  $('vr_creset').onclick = () => { const d = covers[selected]; if (d) { d.tOff = { x: 0, y: 0 }; d.lOff = { x: 0, y: 0 }; CP.unmove(d); d.size = 100; if ($('vr_csize')) $('vr_csize').value = 100; render(d.cv, d); save(d); } };
  if ($('vr_csize')) $('vr_csize').oninput = () => { const d = covers[selected]; if (!d) return; d.size = +$('vr_csize').value || 100; render(d.cv, d); saveSoon(d); };
  if ($('vr_cload')) {
    $('vr_cload').onclick = async () => {
      const st = $('vr_cloadstat');
      try {
        if (window.ACF.isBusy()) throw new Error(T('Önce çalışan iş bitsin.'));   // hazirlanan Shorts kapaklariyla karismasin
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
  ['th_glow', 'th_glowcol', 'th_glowk', 'vr_clogo', 'vr_clogosize', 'th_frame', 'th_fcol', 'th_fw'].forEach((id) => {
    const e = $(id);
    if (!e) return;
    const re = () => covers.forEach((d) => { render(d.cv, d); saveSoon(d); });
    e.addEventListener('input', re); e.addEventListener('change', re);
  });

  window.ACSHCOVER = Object.assign({ make, reset, load, setLogo, paintAll }, api);
})();
