// Kapagin ICINDEKI yazi ve logo: harfleri gercek yazi tipi cizer (Turkce harf bozulmaz, her an degistirilebilir), sonra
// sahneye yerlestirilir: metal hacim, resmin kendi isigi ve rengi, onunde duran karakter, dibinde duman.
// Katmanlar: resim > arka isik > logo + yazi > duman > karakter (maske) > on kivilcim.
(function () {
  'use strict';
  const FONT = '"Segoe UI Black", "Arial Black", Impact, sans-serif';   // kalin, genis; Turkce harfleri tam, Windows'la gelir
  const FX = typeof window !== 'undefined' && window.ACTITLEFX ? window.ACTITLEFX : require('./titlefx.js');   // CEP'te module da var, goreli require calismaz

  const SUBJECT = typeof window !== 'undefined' && window.ACSUBJECT ? window.ACSUBJECT : require('./subject.js');

  const DEPTH = 0.16, STEP = 1.6;            // harf derinligi (yazi boyunun orani) ve kopyalar arasi piksel
  const HIDE_MAX = 0.18, LETTER_HIDE_MAX = 0.5; // karakterin ortebilecegi en cok yazi payi: butun yazi / tek harf (ustunde yazi okunmaz)
  const KEY_LO = 60, KEY_HI = 150;          // yesil perde esikleri
  const AREA_MIN = 0.008, AREA_MAX = 0.72;  // karakter payi bunun disindaysa ayirma basarisizdir
  // Malzeme: yuz gecisi, yan yuz (arka > on), kenar isigi
  const MATERIALS = {
    altin: { face: [[0, '#FFF3B8'], [0.3, '#F2C24A'], [0.55, '#C98A1E'], [0.75, '#EDBB45'], [1, '#A86A10']], side: ['#1E0F02', '#5A3408', '#B9791C'], edge: '#FFF6CF', light: '#FFB43A' },
    celik: { face: [[0, '#FFFFFF'], [0.3, '#CBD3DB'], [0.55, '#8D99A6'], [0.75, '#D5DCE3'], [1, '#6E7A88']], side: ['#0A0E13', '#2B343F', '#76838F'], edge: '#FFFFFF', light: '#CFE2FF' },
    ates: { face: [[0, '#FFF2B0'], [0.3, '#FFB02E'], [0.6, '#F0560E'], [1, '#8E1A02']], side: ['#1A0300', '#6A1400', '#E2500C'], edge: '#FFE9A0', light: '#FF6A12' },
    buz: { face: [[0, '#FFFFFF'], [0.3, '#BDEBFA'], [0.6, '#5DB9E0'], [1, '#22719F']], side: ['#03121F', '#0C3D5E', '#3C94C0'], edge: '#FFFFFF', light: '#7FDCFF' },
    neon: { face: [[0, '#FFFFFF'], [0.3, '#FFC2F2'], [0.65, '#F24CCB'], [1, '#8D1290']], side: ['#12001F', '#3F0A66', '#9A2CC4'], edge: '#FFE6FA', light: '#FF3FD0' },
    kan: { face: [[0, '#FFC0AE'], [0.28, '#E8372A'], [0.6, '#AE100A'], [1, '#5E0200']], side: ['#120000', '#430200', '#94100A'], edge: '#FFD9CE', light: '#FF2A1A' },
    zehir: { face: [[0, '#F6FFCB'], [0.3, '#B7EE3E'], [0.6, '#62B211'], [1, '#235C04']], side: ['#041000', '#164406', '#4F9A12'], edge: '#F2FFC4', light: '#8BFF2A' },
    klasik: { face: [[0, '#FFFFFF'], [0.5, '#F4F4F2'], [1, '#B9BCC2']], side: ['#0B0B0D', '#33353B', '#8A8E96'], edge: '#FFFFFF', light: '#FFE9B0' }
  };
  const materialOf = (id, hex) => {
    const m = MATERIALS[id] || MATERIALS.altin;
    if (!/^#[0-9a-f]{6}$/i.test(String(hex || ''))) return m;
    const s = FX.shade;
    return { face: [[0, s(hex, 0.7)], [0.3, s(hex, 0.12)], [0.6, s(hex, -0.22)], [0.78, s(hex, 0.05)], [1, s(hex, -0.45)]], side: [s(hex, -0.88), s(hex, -0.65), s(hex, -0.3)], edge: s(hex, 0.8), light: s(hex, 0.2) };
  };
  const clamp = (v, a, z) => Math.max(a, Math.min(z, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // Yesil perdeli resim -> karakterin saydamligi. data yerinde degisir. Donus: karakterin payi (0..1)
  function keyGreen(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = 1 - smooth(KEY_LO, KEY_HI, data[i + 1] - Math.max(data[i], data[i + 2]));
      data[i] = data[i + 1] = data[i + 2] = 255; data[i + 3] = Math.round(a * 255);
      sum += a;
    }
    return sum / (data.length / 4 || 1);
  }
  const maskOk = (share) => share >= AREA_MIN && share <= AREA_MAX;

  // Karakter izgarasi (0..1, w x h) uzerinde kutunun (oranla) ne kadari dolu
  function covered(grid, w, h, b) {
    const x0 = clamp(Math.floor(b.x * w), 0, w - 1), x1 = clamp(Math.ceil((b.x + b.w) * w), x0 + 1, w);
    const y0 = clamp(Math.floor(b.y * h), 0, h - 1), y1 = clamp(Math.ceil((b.y + b.h) * h), y0 + 1, h);
    let s = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += grid[y * w + x];
    return s / ((x1 - x0) * (y1 - y0));
  }
  // Yazinin olabilecegi yerler (tuvalin orani). 0-6: paneldeki "Duzeni degistir" sirasi
  const SPOTS_WIDE = [
    { x: 0.1, y: 0.05, w: 0.8, h: 0.56, align: 'center', valign: 'top' }, { x: 0.045, y: 0.14, w: 0.54, h: 0.6, align: 'left', valign: 'middle' },
    { x: 0.415, y: 0.14, w: 0.54, h: 0.6, align: 'right', valign: 'middle' }, { x: 0.045, y: 0.06, w: 0.6, h: 0.5, align: 'left', valign: 'top' },
    { x: 0.355, y: 0.06, w: 0.6, h: 0.5, align: 'right', valign: 'top' }, { x: 0.05, y: 0.46, w: 0.62, h: 0.47, align: 'left', valign: 'bottom' },
    { x: 0.33, y: 0.4, w: 0.62, h: 0.46, align: 'right', valign: 'bottom' }   // sag alt kosede YouTube'un sure yazisi durur
  ];
  // Shorts: ust ve alttaki dugmelerin, Instagram kirpmasinin icinde kalan yerler
  const SPOTS_TALL = [
    { x: 0.075, y: 0.2, w: 0.85, h: 0.27, align: 'center', valign: 'middle' }, { x: 0.075, y: 0.15, w: 0.85, h: 0.25, align: 'center', valign: 'top' },
    { x: 0.075, y: 0.34, w: 0.85, h: 0.27, align: 'center', valign: 'middle' }, { x: 0.075, y: 0.5, w: 0.8, h: 0.24, align: 'center', valign: 'bottom' }
  ];
  const spotsOf = (tall) => (tall ? SPOTS_TALL : SPOTS_WIDE);
  // Karakterin en az ortdugu yer; esitse listedeki once gelir
  function bestSpot(grid, w, h, tall) {
    let best = 0, low = Infinity;
    spotsOf(tall).forEach((b, i) => { const c = covered(grid, w, h, b) + i * 0.012; if (c < low - 1e-9) { low = c; best = i; } });
    return best;
  }

  // Kucuk parcanin (logo, bolum numarasi) kosesi: yaziya ve karaktere en az degen. boxes ve sonuc piksel; sag alt en son (YouTube sure yazisi)
  const TIME_H = 0.085;   // YouTube'un sure kutusu sag alt kosede durur: oraya konan parca onun ustunde kalir
  const EDGE = 0.032, CORNERS = ['lt', 'rt', 'lb', 'rb'], CORNER_COST = { lt: 0, rt: 0.02, lb: 0.05, rb: 0.3 };
  function cornerAt(pos, w, h, W, H) { const e = EDGE * W; return { x: pos[0] === 'l' ? e : W - e - w, y: pos[1] === 't' ? e : H - e - h - (pos === 'rb' && W > H ? TIME_H * H : 0), w, h }; }
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / (a.w * a.h || 1);
  // Karakterin kafasi (tuvalin orani): ana parcanin en ust dilimi. Yazi ve logo buraya gelmez, yuz hep gorunur
  const HEAD_H = 0.2, HEAD_MIN = 0.16, HEAD_COST = 12, HEAD_TOUCH = 0.06;
  function headOf(sub) {
    if (!sub || !sub.alpha) return null;   // kalip yoksa kafanin yeri bilinmez
    if (sub.head !== undefined) return sub.head;
    const part = SUBJECT.main(sub.grid, sub.gw, sub.gh);
    sub.head = null;
    if (!part) return null;
    const ys = part.cells.map((c) => Math.floor(c / sub.gw)), y0 = Math.min(...ys), tall = Math.max(...ys) + 1 - y0;
    if (tall / sub.gh < HEAD_MIN) return null;
    const rows = Math.max(1, Math.round(tall * HEAD_H)), xs = part.cells.filter((c, i) => ys[i] < y0 + rows).map((c) => c % sub.gw), x0 = Math.min(...xs), x1 = Math.max(...xs) + 1;
    sub.head = { x: x0 / sub.gw, y: y0 / sub.gh, w: (x1 - x0) / sub.gw, h: rows / sub.gh };
    return sub.head;
  }
  // Kutunun (piksel) kafaya binme payi: kafanin ne kadari ortuluyor ya da kucuk parcanin ne kadari kafanin ustunde
  const onHead = (sub, b, W, H) => { const q = headOf(sub); if (!q || !b) return 0; const r = { x: q.x * W, y: q.y * H, w: q.w * W, h: q.h * H }; return Math.max(overlap(r, b), overlap(b, r)); };
  function bestCorner(w, h, W, H, boxes, sub) {
    let best = null, low = Infinity;
    for (const pos of CORNERS) {
      const c = cornerAt(pos, w, h, W, H), hid = sub ? covered(sub.grid, sub.gw, sub.gh, { x: c.x / W, y: c.y / H, w: w / W, h: h / H }) : 0;
      const cost = boxes.reduce((s, b) => s + (b && b.w ? overlap(c, b) : 0), 0) * 3 + hid + CORNER_COST[pos] + HEAD_COST * onHead(sub, c, W, H);
      if (cost < low) { low = cost; best = Object.assign(c, { pos, hid }); }
    }
    return best;
  }

  // Logonun kendi golgesi / parlamasi (yari saydam hale) hacim cizilince leke olur: hale payi buyukse yalnizca dolu kismi kalir
  const HALO_LO = 0.8, HALO_HI = 1, HALO_SHARE = 0.18;
  function stripHalo(data) {
    let some = 0, half = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) { some++; if (data[i] < 235) half++; }
    if (!some || half / some < HALO_SHARE) return false;
    for (let i = 3; i < data.length; i += 4) data[i] = Math.round(255 * smooth(HALO_LO, HALO_HI, data[i] / 255));
    return true;
  }

  const api = { stripHalo, bestCorner, cornerAt, headOf, onHead, MATERIALS, materialOf, keyGreen, maskOk, covered, bestSpot, spotsOf, HIDE_MAX, LETTER_HIDE_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // ---------- cizim ----------
  const pool = {};
  function layer(name, w, h) {
    const c = pool[name] || (pool[name] = document.createElement('canvas')), g = c.getContext('2d');
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
    g.clearRect(0, 0, w, h);
    return g;
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // Logo resmi bir kez temizlenir (hale); temizlenince neredeyse bos kalirsa oldugu gibi kullanilir
  const cleaned = new WeakMap();
  function cleanLogo(img) {
    if (cleaned.has(img)) return cleaned.get(img);
    let out = img;
    try {
      const c = document.createElement('canvas'), k = Math.min(1, 900 / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height);
      const solid = () => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i] > 128) n++; return n; }, before = solid();
      if (stripHalo(px.data) && solid() > before * 0.25) { g.putImageData(px, 0, 0); out = c; }
    } catch (e) { /* okunamayan resim: oldugu gibi */ }
    cleaned.set(img, out);
    return out;
  }

  // Resmin isigi: en parlak bolgenin yeri ve rengi, ortalama renk
  function lightOf(img) {
    const W = 32, H = 18, g = layer('isik', W, H);
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    let sx = 0, sy = 0, sw = 0, r = 0, gg = 0, b = 0, ar = 0, ag = 0, ab = 0;
    for (let i = 0; i < W * H; i++) {
      const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], k = Math.pow((0.3 * R + 0.59 * G + 0.11 * B) / 255, 4);
      sx += (i % W) * k; sy += Math.floor(i / W) * k; sw += k; r += R * k; gg += G * k; b += B * k; ar += R; ag += G; ab += B;
    }
    const n = W * H, k = sw || 1;
    return { x: sx / k / W, y: sy / k / H, color: [r / k, gg / k, b / k].map(Math.round), avg: [ar / n, ag / n, ab / n].map(Math.round) };
  }

  // maskImg: yesil perdeli resim; zoom: resmin ortadan yakinlastirilmasi. Donus {alpha: karakterin kalibi (tuval), grid, gw, gh} | null
  function subjectOf(maskImg, W, H, zoom) {
    if (!maskImg) return null;
    const z = zoom || 1, m = document.createElement('canvas');
    m.width = maskImg.width; m.height = maskImg.height;
    const mg = m.getContext('2d');
    mg.drawImage(maskImg, 0, 0);
    const px = mg.getImageData(0, 0, m.width, m.height), share = keyGreen(px.data);
    if (!maskOk(share)) return null;
    mg.putImageData(px, 0, 0);
    const sw = m.width / z, sh = m.height / z, sx = (m.width - sw) / 2, sy = (m.height - sh) / 2;
    const alpha = document.createElement('canvas');
    alpha.width = W; alpha.height = H;
    const g = alpha.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.filter = `blur(${(W / m.width * 0.35).toFixed(2)}px)`;
    g.drawImage(m, sx, sy, sw, sh, 0, 0, W, H);
    const gw = 64, gh = Math.round(64 * H / W), s = layer('izgara', gw, gh);
    s.drawImage(m, sx, sy, sw, sh, 0, 0, gw, gh);
    const d = s.getImageData(0, 0, gw, gh).data, grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i++) grid[i] = d[i * 4 + 3] / 255;
    return { alpha, grid, gw, gh, share };
  }
  // Kalip yoksa (videodaki kare): ayrintinin yogun oldugu ve ortadaki yerler dolu sayilir; yazi oralardan kacar, onde kalir
  function detailOf(cv, W, H) {
    const gw = 64, gh = Math.round(64 * H / W), k = 4, w = gw * k, h = gh * k, g = layer('ayrinti', w, h);
    g.drawImage(cv, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, grid = new Float32Array(gw * gh), y = (i) => 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i; grid[Math.floor(j / k) * gw + Math.floor(i / k)] += Math.abs(4 * y(p) - y(p - 1) - y(p + 1) - y(p - w) - y(p + w)); }
    const max = [...grid].sort((a, b) => b - a)[Math.floor(grid.length * 0.05)] || 1;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const p = j * gw + i, dx = (i / gw - 0.5) / 0.16, dy = (j / gh - 0.58) / 0.3;
      grid[p] = Math.min(1, 0.45 * Math.min(1, grid[p] / max) + 0.6 * Math.exp(-(dx * dx + dy * dy)));
    }
    return { alpha: null, grid, gw, gh };
  }

  // Yumusak duman: rastgele kumelerden bir kez cizilir, hep ayni kalip kullanilir
  let puffs = null;
  function smoke() {
    if (puffs) return puffs;
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d'), r = FX.rng('duman');
    for (let i = 0; i < 260; i++) {
      const x = r() * 512, y = 128 + (r() + r() - 1) * 84, s = 14 + r() * 46, a = 0.05 * (1 - Math.abs(y - 128) / 128);
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - s, y - s, 2 * s, 2 * s);
    }
    // kenarlar tamamen saydamlasir: yoksa yazinin altinda duz kesilmis acik bir serit gorunuyordu
    g.globalCompositeOperation = 'destination-in';
    for (const [x1, y1] of [[512, 0], [0, 256]]) {
      const f = g.createLinearGradient(0, 0, x1, y1);
      [[0, 0], [0.12, 0.15], [0.32, 1], [0.68, 1], [0.88, 0.15], [1, 0]].forEach(([k, a]) => f.addColorStop(k, `rgba(0,0,0,${a})`));
      g.fillStyle = f; g.fillRect(0, 0, 512, 256);
    }
    puffs = c;
    return c;
  }
  function fog(g, x, y, w, h, color, alpha) {
    const s = smoke(), t = layer('sis', s.width, s.height);
    t.drawImage(s, 0, 0);
    t.globalCompositeOperation = 'source-in'; t.fillStyle = rgba(color, 1); t.fillRect(0, 0, s.width, s.height);
    g.save(); g.globalAlpha = alpha; g.drawImage(t.canvas, x, y, w, h); g.restore();
  }
  function embers(g, seed, box, size, color, n) {
    const r = FX.rng(seed + 'koz');
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = box.x + (r() * 1.3 - 0.15) * box.w, y = box.y + (r() * 1.3 - 0.1) * box.h, l = size * (0.02 + r() * 0.07), a = -1.2 + r() * 0.9, k = size * (0.003 + r() * r() * 0.01);
      for (const [w, al] of [[k * 4, 0.16], [k * 1.4, 0.75]]) {
        g.strokeStyle = rgba(color, (al * (0.4 + r() * 0.6)).toFixed(2)); g.lineWidth = w;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    g.restore();
  }

  // Kaliptan (saydam tuval) hacimli cisim: kopyalar ufuk noktasina dogru kuculerek arkaya dizilir
  function solidOf(name, face, W, H, S, vp, side, far) {
    const g = layer(name, W, H), steps = Math.max(6, Math.ceil(S * DEPTH / STEP)), t = layer(name + 'yan', W, H);
    const tint = (hex) => { t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H); t.drawImage(face, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = hex; t.fillRect(0, 0, W, H); };
    const mix = (u) => { const [a, b, c] = side.map(hexRgb), k = u < 0.7 ? u / 0.7 : (u - 0.7) / 0.3, p = u < 0.7 ? a : b, q = u < 0.7 ? b : c; return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
    const BANDS = 24;
    let band = -1;
    for (let i = steps; i >= 1; i--) {
      const u = 1 - i / steps, k = 1 - far * (i / steps), nb = Math.min(BANDS - 1, Math.floor(u * BANDS));
      if (nb !== band) { band = nb; tint(mix((nb + 0.5) / BANDS)); }
      g.setTransform(k, 0, 0, k, vp.x * (1 - k), vp.y * (1 - k));
      g.drawImage(t.canvas, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return g;
  }
  // Yuzun ustune sahne: bulanik resim metalde yansir, isik gelen kenar parlar
  function light(F, face, img, W, H, S, sun, edge, amount) {
    const b = layer('yansima', Math.round(W / 8), Math.round(H / 8));
    b.filter = 'blur(5px)'; b.drawImage(img, 0, 0, b.canvas.width, b.canvas.height); b.filter = 'none';
    F.globalCompositeOperation = 'source-atop';
    F.save(); F.globalCompositeOperation = 'source-atop'; F.globalAlpha = 0.22 * amount; F.drawImage(b.canvas, 0, -H * 0.15, W, H * 1.3); F.restore();
    const rim = (dx, dy, color, alpha) => {
      const r = layer('kenar', W, H);
      r.drawImage(face, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = color; r.fillRect(0, 0, W, H);
      r.globalCompositeOperation = 'destination-out'; r.drawImage(face, dx, dy);
      F.save(); F.globalCompositeOperation = 'source-atop'; F.globalAlpha = alpha; F.drawImage(r.canvas, 0, 0); F.restore();
    };
    const e = Math.max(1.2, S * 0.016), sx = sun.x < 0.5 ? 1 : -1;
    rim(-sx * e, -e * 1.2, '#000000', 0.45);
    rim(sx * e, e * 1.2, edge, 0.95);
  }
  function brushed(F, seed, box, S) {
    const r = FX.rng(seed + 'metal');
    F.save(); F.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 170; i++) {
      const x = box.x + r() * box.w, y = box.y + r() * box.h, l = S * (0.04 + r() * 0.3);
      F.strokeStyle = r() < 0.55 ? `rgba(30,15,0,${(0.05 + r() * 0.13).toFixed(2)})` : `rgba(255,255,255,${(0.06 + r() * 0.2).toFixed(2)})`;
      F.lineWidth = Math.max(0.6, S * 0.004 * (0.4 + r()));
      F.beginPath(); F.moveTo(x, y); F.lineTo(x + l, y - l * (0.35 + r() * 0.1)); F.stroke();
    }
    F.restore();
  }

  // Kopyalar ufuk noktasina uzakligi kadar kayar: kosedeki kucuk cisimde (logo, numara) ayni oran upuzun kara bir iz birakiyordu
  const FAR = 0.085;
  const farFor = (box, vp, depth) => Math.min(FAR, depth / Math.max(1, Math.hypot(box.x + box.w / 2 - vp.x, box.y + box.h / 2 - vp.y)));
  // Hacimli cismi golgesi ve ardindaki isikla sahneye koyar. o: {W, H, vp, glow}
  function putSolid(g, o, name, face, side, box, size, far) {
    const { W, H, vp, glow } = o, body = solidOf(name, face, W, H, size, vp, side, far);
    // yazinin arkasinda sahnenin isigi, altinda yumusak golge
    // aydinlik resimde yazi kaybolmasin: dar ve koyu kenar + genis yumusak golge
    for (const [blur, a, dy] of [[0.035, 0.6, 0.05], [0.007, 0.9, 0]]) {
      const q = layer('ari', Math.round(W / 4), Math.round(H / 4));
      q.filter = `blur(${Math.max(0.8, size * blur).toFixed(1)}px)`; q.drawImage(body.canvas, 0, 0, W / 4, H / 4);
      q.filter = 'none'; q.globalCompositeOperation = 'source-in'; q.fillStyle = '#000'; q.fillRect(0, 0, W, H);
      g.save(); g.globalAlpha *= a; g.drawImage(q.canvas, 0, size * dy, W, H); g.restore();
    }
    const gl = g.createRadialGradient(box.x + box.w / 2, box.y + box.h / 2, 0, box.x + box.w / 2, box.y + box.h / 2, Math.max(box.w, box.h) * 0.62);
    gl.addColorStop(0, rgba(hexRgb(glow), 0.3)); gl.addColorStop(1, rgba(hexRgb(glow), 0));
    g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = gl; g.fillRect(0, 0, W, H); g.restore();
    g.drawImage(body.canvas, 0, 0); g.drawImage(face, 0, 0);
  }
  const faceOf = (c, mat, top, bottom) => { const gr = c.createLinearGradient(0, top, 0, bottom); mat.face.forEach(([k, col]) => gr.addColorStop(k, col)); return gr; };

  // Bolum numarasi: kapak yazisiyla ayni harf, ayni malzeme, ayni isik. o: {img, W, H, text, size, font, style, color, seed}
  function tagSize(g, o) {
    const m = measurer(g, o.font || FONT)(o.text, o.size);
    return { w: Math.ceil(m.left + m.right), h: Math.ceil(m.asc + m.desc), m };
  }
  function tag(g, o, x, y) {
    const { W, H, img } = o, s = tagSize(g, o), mat = materialOf(o.style, o.color), sun = lightOf(img), box = { x, y, w: s.w, h: s.h }, vp = { x: W / 2, y: H * 0.78 };
    const write = (name, fill) => { const c = layer(name, W, H); c.font = `${o.size}px ${o.font || FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = fill(c); c.save(); c.translate(x + s.w / 2, y + s.h / 2); c.rotate(o.tilt || 0); c.translate(-x - s.w / 2, -y - s.h / 2); c.fillText(o.text, x + s.m.left, y + s.m.asc); c.restore(); return c; };
    const sil = write('kalip', () => '#fff'), F = write('yuz', (c) => faceOf(c, mat, y, y + s.h));
    brushed(F, String(o.seed || 1) + 'no', box, o.size);
    light(F, sil.canvas, img, W, H, o.size, sun, mat.edge, 1);
    putSolid(g, { W, H, vp, glow: mat.light }, 'numara', F.canvas, mat.side, box, o.size, farFor(box, vp, o.size * 0.16));
  }

  function measurer(g, family) {
    return (t, size) => {
      g.font = `${size}px ${family}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      const m = g.measureText(t);
      return { left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent };
    };
  }
  // Satirdaki harflerin yatay yerleri (bosluk haric)
  function letterBoxes(g, r, family) {
    g.font = `${r.size}px ${family}`;
    const at = (n) => g.measureText(r.text.slice(0, n)).width;
    return [...r.text].map((ch, i) => ({ ch, x: at(i), w: at(i + 1) - at(i) })).filter((b) => b.ch.trim() && b.w > 0);
  }
  // Yazi bloku belirli bir yere oturunca satirlarin kutulari
  function place(g, o, spot, W, H) {
    const box = { w: spot.w * W, h: spot.h * H }, block = FX.fitLayout(o.lines, measurer(g, o.font || FONT), Object.assign({ tilt: 0, skew: 0, persp: 0, stroke: 0, gap: 0.09, align: spot.align, scale: o.scale || 1 }, box));
    if (!block) return null;
    const x = spot.align === 'left' ? spot.x * W : spot.align === 'right' ? (spot.x + spot.w) * W - block.width : spot.x * W + (box.w - block.width) / 2;
    const y = spot.valign === 'top' ? spot.y * H : spot.valign === 'bottom' ? (spot.y + spot.h) * H - block.height : spot.y * H + (box.h - block.height) / 2;
    const off = o.off || { x: 0, y: 0 };
    return { block, x: x + off.x, y: y + off.y, w: block.width, h: block.height, letters: block.rows.flatMap((r) => letterBoxes(g, r, o.font || FONT).map((b) => ({ slot: r.slot, x: x + off.x + r.x + b.x, y: y + off.y + r.base - r.asc, w: b.w, h: r.asc }))) };
  }
  // Logonun yeri: yatayda en bos kose, dikeyde yazinin ustu (yer yoksa alti)
  const LOGO_HIDE_MAX = 0.1, LOGO_WIDE = [0.26, 0.21], LOGO_TALL = [0.43, 0.09], TALL_TOP = 0.112, TALL_END = 0.8;
  function logoBox(logo, p, sub, W, H) {
    const tall = H > W, max = tall ? LOGO_TALL : LOGO_WIDE, k = Math.min(max[0] * W / logo.img.width, max[1] * H / logo.img.height) * (logo.scale || 1);
    const w = logo.img.width * k, h = logo.img.height * k, off = logo.off || { x: 0, y: 0 };
    let c;
    if (tall) {
      const top = H * TALL_TOP, ys = p ? [p.y - H * 0.022 - h, p.y + p.h + H * 0.03, top, H * TALL_END - h].filter((y, i) => (i === 0 ? y >= top : i === 1 ? y + h <= H * TALL_END : i === 2 ? y + h < p.y : y > p.y + p.h)) : [top];
      const all = (ys.length ? ys : [top]).map((y, i) => { const b = { x: (W - w) / 2, y, w, h }; b.hid = covered(sub.grid, sub.gw, sub.gh, { x: b.x / W, y: y / H, w: w / W, h: h / H }); b.cost = HEAD_COST * onHead(sub, b, W, H) + b.hid * 0.3 + i * 0.02; return b; });
      c = all.reduce((a, b) => (b.cost < a.cost ? b : a));
    } else c = bestCorner(w, h, W, H, [p], sub);
    return Object.assign(c, { x: c.x + off.x, y: c.y + off.y });
  }
  // Satirlarin tek tek ayari (coverparts.js): blogun icindeki yeri + kendi boyu, egimi, kaymasi, malzemesi
  function rowsOf(p, o, mat) {
    const ca = Math.cos(o.tilt || 0), sa = Math.sin(o.tilt || 0), bx = p.x + p.w / 2, by = p.y + p.h / 2;
    return p.block.rows.map((r) => {
      const q = (o.parts && o.parts[r.slot]) || {}, s = q.s || 1, dx = q.x || 0, dy = q.y || 0, cx = r.x + r.width / 2 - p.w / 2, cy = r.base - r.asc / 2 - p.h / 2;
      const X = bx + cx * ca - cy * sa + dx, Y = by + cx * sa + cy * ca + dy, w = r.width * s, h = (r.asc + r.desc) * s;
      return { r, slot: r.slot, s, dx, dy, a: ((q.tilt || 0) * Math.PI) / 180, cx, cy, own: q.fx || q.col ? (q.col || q.fx) : '', mat: q.fx || q.col ? materialOf(q.fx || o.style, q.col) : mat,
        box: { x: X - w / 2, y: Y - (r.asc * s) / 2, w, h },
        map: (b) => ({ x: X + (b.x - bx - cx) * s, y: Y + (b.y - by - cy) * s, w: b.w * s, h: b.h * s }) };
    });
  }
  const groupsOf = (rows) => { const m = new Map(); for (const q of rows) m.set(q.own, (m.get(q.own) || []).concat(q)); return [...m.values()]; };
  function unionOf(rows) {
    const x = Math.min(...rows.map((q) => q.box.x)), y = Math.min(...rows.map((q) => q.box.y));
    return { x, y, w: Math.max(...rows.map((q) => q.box.x + q.box.w)) - x, h: Math.max(...rows.map((q) => q.box.y + q.box.h)) - y };
  }
  const SHRINK = [1, 0.86, 0.74, 0.64], blocked = (h) => h.max > LETTER_HIDE_MAX || h.avg > HIDE_MAX;
  function hidden(p, sub, W, H) {
    const c = p.letters.map((r) => covered(sub.grid, sub.gw, sub.gh, { x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H }));
    return { max: Math.max(...c), avg: c.reduce((a, b) => a + b, 0) / c.length };
  }

  // g'de resim hazir cizili olmali (renk ayarlariyla); karakter oradan kesilip yazinin onune geri konur.
  // Ana karakterin cevresinde parlak cizgi. Yalnizca ana parca (arkadaki kisiler degil); resme degil kapaga cizilir, panelden acilip kapanir
  function ringOf(sub, W, H, color, k) {
    const key = [W, H, color, k].join();
    if (sub.ring && sub.ringKey === key) return sub.ring;
    const part = SUBJECT.main(sub.grid, sub.gw, sub.gh), r = (Math.min(W, H) / 210) * k, one = document.createElement('canvas'), out = document.createElement('canvas');
    sub.ringKey = key; sub.ring = null;
    if (!part) return null;
    const cell = layer('parca', sub.gw, sub.gh);
    cell.fillStyle = '#fff';
    for (const c of part.cells) cell.fillRect((c % sub.gw) - 1, Math.floor(c / sub.gw) - 1, 3, 3);
    one.width = out.width = W; one.height = out.height = H;
    const o = one.getContext('2d');
    o.drawImage(cell.canvas, 0, 0, W, H); o.globalCompositeOperation = 'source-in'; o.drawImage(sub.alpha, 0, 0);
    const fat = (name, rad) => { const l = layer(name, W, H); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; l.drawImage(one, Math.cos(a) * rad, Math.sin(a) * rad); } l.globalCompositeOperation = 'source-in'; return l; };
    const g = out.getContext('2d'), glow = fat('halka', r * 1.6);
    glow.fillStyle = color; glow.fillRect(0, 0, W, H);
    g.filter = `blur(${(r * 3.2).toFixed(1)}px)`; g.drawImage(glow.canvas, 0, 0); g.globalAlpha = 0.8;
    g.filter = `blur(${(r * 0.9).toFixed(1)}px)`; g.drawImage(glow.canvas, 0, 0); g.globalAlpha = 1;
    const core = fat('halka', r * 0.75);
    core.fillStyle = '#FFF6D8'; core.fillRect(0, 0, W, H);
    g.filter = `blur(${(r * 0.25).toFixed(1)}px)`; g.drawImage(core.canvas, 0, 0); g.filter = 'none';
    g.globalCompositeOperation = 'destination-out'; g.drawImage(one, 0, 0);
    sub.ring = out;
    return out;
  }
  // o: {img, W, H, subject, glow: {color, k}, lines, style, font, scale, spot (yoksa en bos yer), off, tilt, color, seed, logo: {img, scale, alpha, off}, fog 0..1}
  // Donus {box, lBox, spot, front (yazi karakterin onunde mi), subject}
  function draw(g, o) {
    const { W, H, img } = o, tall = H > W, sub = o.subject || detailOf(g.canvas, W, H), sun = lightOf(img), mat = materialOf(o.style, o.color);
    const spots = spotsOf(tall), lines = o.lines || [];
    let at = Number.isInteger(o.spot) ? o.spot % spots.length : -1, p = null;
    if (lines.some(Boolean)) {
      // Yazi karakterin yuzunu / govdesini orterse once kuculerek ayni yere sigmayi dener (surukleme payi hesaba katilmaz: boyu oynamasin)
      const tryAt = (i) => {
        let first = null;
        for (const k of SHRINK) {
          const q = place(g, Object.assign({}, o, { lines, off: null, scale: (o.scale || 1) * k }), spots[i], W, H);
          if (!q) continue;
          q.k = k; q.h0 = hidden(q, sub, W, H); q.head = onHead(sub, q, W, H);
          if (!blocked(q.h0) && q.head < HEAD_TOUCH) return q;
          if (!first || q.head < first.head - 0.02) first = q;
        }
        return first;
      };
      if (at < 0) {
        let low = Infinity;
        spots.forEach((s, i) => { const q = tryAt(i); if (!q) return; const hq = q.h0, c = (blocked(hq) ? 1 : 0) + HEAD_COST * q.head + hq.max * 0.4 + hq.avg * 2 + i * 0.015 - 0.6 * (q.h * q.w) / (W * H); if (c < low) { low = c; at = i; p = q; } });
      } else p = tryAt(at);
      if (p && o.off) p = place(g, Object.assign({}, o, { lines, scale: (o.scale || 1) * p.k }), spots[at], W, H);
    }
    const ring = sub.alpha && o.glow && o.glow.k > 0 ? ringOf(sub, W, H, o.glow.color, o.glow.k) : null;
    const rows = p ? rowsOf(p, o, mat) : [], all = p ? unionOf(rows) : null;
    const cover = p ? hidden({ letters: p.letters.map((b) => rows.find((q) => q.slot === b.slot).map(b)) }, sub, W, H) : { max: 0, avg: 0 }, front = !sub.alpha || blocked(cover);
    const S = p ? p.block.size : H * 0.16, vp = { x: W / 2, y: H * (tall ? 0.62 : 0.78) };
    // karakterin bu anki (renk ayarli) hali: yazidan once kopyalanir
    let cut = null;
    if (sub.alpha) { const c = layer('kesik', W, H); c.drawImage(sub.alpha, 0, 0); c.globalCompositeOperation = 'source-in'; c.drawImage(g.canvas, 0, 0); cut = c.canvas; }
    if (ring && front) g.drawImage(ring, 0, 0);
    const drawSolid = (name, face, side, box, size, far) => putSolid(g, { W, H, vp, glow: mat.light }, name, face, side, box, size, far);
    let lBox = null;
    let lateLogo = null;
    if (o.logo && o.logo.img) {
      const l = logoBox(o.logo, all, sub, W, H), paint = () => {
        const L = layer('logo', W, H);
        L.imageSmoothingQuality = 'high'; L.drawImage(cleanLogo(o.logo.img), l.x, l.y, l.w, l.h);
        const sil = layer('logokalip', W, H); sil.drawImage(L.canvas, 0, 0);
        light(L, sil.canvas, img, W, H, l.h * 0.35, sun, '#FFFFFF', 0.4);
        g.save(); g.globalAlpha = o.logo.alpha == null ? 1 : o.logo.alpha;
        drawSolid('logohacim', L.canvas, ['#050506', '#1B1C20', '#4A4C53'], l, l.h * 0.14, farFor(l, vp, l.h * 0.045));
        g.restore();
      };
      if (l.hid > LOGO_HIDE_MAX) lateLogo = paint; else paint();
      lBox = { x: l.x, y: l.y, w: l.w, h: l.h };
    }
    // ayni malzemedeki satirlar tek cisimdir; ayri renk verilen satir kendi basina cizilir
    for (const group of p ? groupsOf(rows) : []) {
      const mt = group[0].mat, gb = unionOf(group), gS = Math.max(...group.map((q) => q.r.size * q.s)), F = layer('yuz', W, H);
      const pen = (c, paint) => {
        for (const q of group) {
          c.save();
          c.translate(p.x + p.w / 2 + q.dx, p.y + p.h / 2 + q.dy); c.rotate(o.tilt || 0); c.translate(q.cx, q.cy); c.rotate(q.a); c.scale(q.s, q.s); c.translate(-q.cx - p.w / 2, -q.cy - p.h / 2);
          c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `${q.r.size}px ${o.font || FONT}`; paint(c, q.r);
          c.restore();
        }
      };
      const sil = layer('kalip', W, H);
      pen(sil, (c, r) => { c.fillStyle = '#fff'; c.fillText(r.text, r.x + r.left, r.base); });
      pen(F, (c, r) => { c.fillStyle = faceOf(c, mt, r.base - r.asc, r.base); c.fillText(r.text, r.x + r.left, r.base); });
      brushed(F, String(o.seed || 1), gb, gS);
      light(F, sil.canvas, img, W, H, gS, sun, mt.edge, 1);
      putSolid(g, { W, H, vp, glow: mt.light }, 'hacim', F.canvas, mt.side, gb, gS, FAR);
    }
    if (p) {
      const haze = sun.color.map((v) => Math.min(255, Math.round(v * 0.75 + 60))), k = o.fog == null ? 1 : o.fog;
      if (k > 0) {
        fog(g, all.x - S * 0.7, all.y + all.h - S * 0.42, all.w + S * 1.4, S * 0.95, haze, 0.5 * k);
        fog(g, all.x + all.w * 0.55, all.y - S * 0.2, all.w * 0.6, S * 0.7, haze, 0.2 * k);
        embers(g, String(o.seed || 1), all, S, hexRgb(mat.light), Math.round(26 * k));
      }
    }
    if (!front && cut) { if (ring) g.drawImage(ring, 0, 0); g.drawImage(cut, 0, 0); }
    if (lateLogo) lateLogo();
    return { box: all || { x: 0, y: 0, w: 0, h: 0 }, rows: rows.map((q) => Object.assign({ slot: q.slot }, q.box)), lBox, spot: Math.max(0, at), front, subject: sub };
  }

  window.ACSCENETEXT = Object.assign({ draw, tag, tagSize, subjectOf, lightOf }, api);
})();
