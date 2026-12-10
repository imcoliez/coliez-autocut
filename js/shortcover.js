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
  const fs = require('fs');
  const $ = (id) => document.getElementById(id);
  const val = (id, def) => { const e = $(id); return e && e.value ? e.value : def; };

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
  function draw(img, text) {
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, CW, CH);
    // yazinin okunmasi icin ust-orta bolgede hafif karartma
    const gr = g.createLinearGradient(0, CH * 0.18, 0, CH * 0.58);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    const lines = splitLines(String(text || '').toLocaleUpperCase('tr'));
    if (lines.length) {
      const size = fit(g, lines), lh = size * 1.02;
      const c1 = val('th_c1', '#FFFFFF'), c2 = val('th_c2', '#FFD600');
      g.save();
      g.translate(CW / 2, CH * TEXT_Y); g.rotate(TILT);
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
    return cv;
  }

  // frames: aday kare dosyalari (dikey, 1080x1920). En canlisi secilir, kapak out dosyasina JPG yazilir.
  async function make(frames, text, out) {
    let best = null, bv = -1;
    for (const f of frames) {
      try { const im = await loadImg(f); const v = score(im); if (v > bv) { bv = v; best = im; } } catch (e) { /* aday atlanir */ }
    }
    if (!best) return null;
    const url = draw(best, text).toDataURL('image/jpeg', 0.92);
    fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    return out;
  }

  window.ACSHCOVER = Object.assign({ make }, api);
})();
