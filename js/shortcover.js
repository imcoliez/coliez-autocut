// Shorts / Reels kapagi (1080x1920): klibin en canli karesi + anin vurucu cumlesi, kapak yapicinin renkleri ve cercevesiyle.
// Yazi, YouTube Shorts arayuzunun (alt kisim, sag dugmeler) ve Instagram profil kirpmasinin (ortadaki 3:4) icinde kalir.
(function () {
  'use strict';

  const CW = 1080, CH = 1920;
  const TEXT_Y = 0.36;            // yazi bloku ortasi (yukseklige oran): 3:4 kirpmanin ve Shorts arayuzunun icinde
  const TEXT_MAX_W = 920;
  const FONT = 'Impact, "Arial Black", sans-serif';
  const SIZE_START = 170, SIZE_MIN = 70;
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

  const api = { splitLines, liveliness, CW, CH };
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
  function score(img) {
    const c = document.createElement('canvas'), W = 36, H = 64;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    return liveliness(g.getImageData(0, 0, W, H).data);
  }

  function strokeText(g, t, x, y, fill, size) {
    g.lineJoin = 'round'; g.miterLimit = 2;
    g.save(); g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
    g.fillStyle = '#000'; g.fillText(t, x, y); g.restore();
    g.lineWidth = size * 0.2; g.strokeStyle = '#000'; g.strokeText(t, x, y);
    g.fillStyle = fill; g.fillText(t, x, y);
  }
  function fit(g, lines) {
    let size = SIZE_START;
    for (; size > SIZE_MIN; size -= 6) {
      g.font = `${size}px ${FONT}`;
      if (Math.max(...lines.map((l) => g.measureText(l).width)) <= TEXT_MAX_W) break;
    }
    return size;
  }
  // d: {img, text: [satir1, satir2], tOff: {x, y}} -> d.cv (1080x1920) uzerine cizer
  function render(cv, d) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, CW, CH);
    g.drawImage(d.img, 0, 0, CW, CH);
    const ty = CH * TEXT_Y + d.tOff.y;
    const gr = g.createLinearGradient(0, ty - CH * 0.2, 0, ty + CH * 0.2);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    const lines = d.text.map((l) => String(l || '').trim().toLocaleUpperCase('tr')).filter(Boolean);
    if (lines.length) {
      const size = fit(g, lines), lh = size * 1.02;
      const c1 = val('th_c1', '#FFFFFF'), c2 = val('th_c2', '#FFD600');
      g.save();
      g.translate(CW / 2 + d.tOff.x, ty); g.rotate(TILT);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const y0 = -((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => strokeText(g, l, 0, y0 + i * lh, lines.length > 1 && i === lines.length - 1 ? c2 : c1, size));
      g.restore();
    }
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
  function save(d) {
    const url = d.cv.toDataURL('image/jpeg', 0.92);
    fs.writeFileSync(d.out, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  }
  const timers = new Map();
  function saveSoon(d) { clearTimeout(timers.get(d)); timers.set(d, setTimeout(() => save(d), SAVE_DELAY)); }
  function select(k) {
    selected = k;
    const d = covers[k];
    if (!d) return;
    $('vr_cl1').value = d.text[0] || ''; $('vr_cl2').value = d.text[1] || '';
    covers.forEach((x, i) => x.cv.classList.toggle('on', i === k));
  }
  function startDrag(ev, k) {
    ev.preventDefault();
    select(k);
    const d = covers[k], r = d.cv.getBoundingClientRect(), sc = CW / r.width;
    const o0 = Object.assign({}, d.tOff), x0 = ev.clientX, y0 = ev.clientY;
    let moved = false;
    const move = (e) => {
      const dx = (e.clientX - x0) * sc, dy = (e.clientY - y0) * sc;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      d.tOff = { x: Math.max(-CW / 2, Math.min(CW / 2, o0.x + dx)), y: Math.max(-CH * TEXT_Y, Math.min(CH * (1 - TEXT_Y), o0.y + dy)) };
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
  async function make(frames, text, out, grab) {
    let best = null, bv = -1;
    for (const f of frames) {
      try { const im = await loadImg(f.file); const v = score(im); if (v > bv) { bv = v; best = { img: im, t: f.t }; } } catch (e) { /* aday atlanir */ }
    }
    if (!best) return null;
    const ls = splitLines(text);
    const d = { img: best.img, t: best.t, text: [ls[0] || '', ls[1] || ''], tOff: { x: 0, y: 0 }, out, grab };
    show(d);
    save(d);
    return out;
  }

  async function shift(dir) {
    const d = covers[selected];
    if (!d || !d.grab) return;
    const t = Math.max(0, d.t + dir * FRAME_STEP);
    const tmp = d.out.replace(/\.jpg$/i, '_kaydir.jpg');
    try {
      const f = await d.grab(t, tmp);
      if (!f) return;
      d.img = await loadImg(f);
      d.t = t;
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
  $('vr_creset').onclick = () => { const d = covers[selected]; if (d) { d.tOff = { x: 0, y: 0 }; render(d.cv, d); save(d); } };
  // Kapak sekmesindeki renk / cerceve degisince Shorts kapaklari da yenilenir
  ['th_c1', 'th_c2', 'th_frame', 'th_fcol', 'th_fw'].forEach((id) => {
    const e = $(id);
    if (!e) return;
    const re = () => covers.forEach((d) => { render(d.cv, d); saveSoon(d); });
    e.addEventListener('input', re); e.addEventListener('change', re);
  });

  window.ACSHCOVER = Object.assign({ make, reset }, api);
})();
