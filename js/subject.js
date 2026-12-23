// Karedeki ana karakter: nerede duruyor, ne kadar yakindan kirpilmali, yuzu gorunuyor mu, ayni karakter mi.
// Saf hesap; resmi yapay zeka ayirir (scripts/paint.py "find"), yuzleri Windows bulur (scripts/faces.ps1).
(function () {
  'use strict';
  const CELL_ON = 0.5, AREA_MIN = 0.006, SIDE_COST = 1.2, THIN = 0.05;   // en kucuk karakter payi; kenardaki ve ince (can bari) parcalar geriye duser
  const WHOLE = 0.5;                       // karenin yarisindan buyuk parca karakter degil sahnedir (durbun, arac ici)
  // Dolu hucrelerin bitisik parcalari: [{cells, share, box:{x0,y0,x1,y1} 0..1}]
  function parts(grid, w, h) {
    const seen = new Uint8Array(w * h), out = [];
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || grid[s] < CELL_ON) continue;
      const cells = [s];
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      seen[s] = 1;
      for (let i = 0; i < cells.length; i++) {
        const x = cells[i] % w, y = (cells[i] - x) / w;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const X = x + a, Y = y + b, k = Y * w + X;
          if (X >= 0 && Y >= 0 && X < w && Y < h && !seen[k] && grid[k] >= CELL_ON) { seen[k] = 1; cells.push(k); }
        }
      }
      out.push({ cells, share: cells.length / (w * h), box: { x0: x0 / w, y0: y0 / h, x1: x1 / w, y1: y1 / h } });
    }
    return out;
  }
  // Kisi tanima (scripts/people.py) sonucu {x,y,w,h} kutulari. Cok kucuk (uzaktaki) kisi kapagin karakteri olamaz
  const BIG = 0.16, PAD = 0.12;
  const bigPeople = (list) => (list || []).filter((b) => b.h >= BIG);
  // Kalibin yalnizca gercek kisilerin oldugu yerleri kalir: eldeki esya, makine ve modelin uydurdugu adam silinir
  function onlyPeople(grid, w, h, people) {
    const near = people.map((b) => ({ x0: b.x - b.w * PAD, x1: b.x + b.w * (1 + PAD), y0: b.y - b.h * PAD, y1: b.y + b.h * (1 + PAD) }));
    return grid.map((v, k) => (v && near.some((b) => inside(b, { x: (k % w + 0.5) / w, y: (Math.floor(k / w) + 0.5) / h })) ? v : 0));
  }
  // Kalip cikmadiysa kisinin kutusu kullanilir
  function boxGrid(w, h, b) {
    return new Float32Array(w * h).map((v, k) => (inside({ x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h }, { x: (k % w + 0.5) / w, y: (Math.floor(k / w) + 0.5) / h }) ? 1 : 0));
  }
  const inside = (b, p) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
  const RIM = 0.02;
  // Ana karakter: yuzu bilinen parca, yoksa buyuk ve ortada olan. Yoksa null
  function main(grid, w, h, face) {
    const list = parts(grid, w, h).filter((p) => p.share >= AREA_MIN && p.box.y1 - p.box.y0 >= THIN && !(p.box.x0 <= RIM && p.box.x1 >= 1 - RIM));   // iki kenara da dayanan parca zemin / haritadir, kisi degil
    const own = face && list.find((p) => inside(p.box, face));
    if (own) return own;
    const pts = (p) => p.share * Math.max(0.05, 1 - SIDE_COST * Math.abs((p.box.x0 + p.box.x1) / 2 - 0.5));
    return list.sort((a, b) => pts(b) - pts(a))[0] || null;
  }

  // Karaktere yakinlasan kirpma (piksel). fill: karakterin boyu karenin ne kadari olsun. Karakter yoksa null
  const FILL = { yakin: 0.95, aksiyon: 0.84, destan: 0.74, film: 0.7 }, FILL_DEF = 0.78, WIDE_FILL = 0.72, TALL_FILL = 0.88, MIN_H = 0.34, ASIDE = 0.07;
  function crop(part, iw, ih, aspect, look) {
    if (!part || part.share > WHOLE) return null;
    const b = part.box, bw = (b.x1 - b.x0) * iw, bh = (b.y1 - b.y0) * ih, wide = aspect > 1;
    let h = Math.max(bh / (FILL[look] || FILL_DEF), bw / (wide ? WIDE_FILL : TALL_FILL) / aspect, ih * MIN_H);
    h = Math.min(h, ih, iw / aspect);
    const w = h * aspect, cx = (b.x0 + b.x1) / 2;
    // karakter ortadan biraz yana kayar: yaziya yer acilir
    const at = wide ? 0.5 + (cx > 0.5 ? ASIDE : -ASIDE) : 0.5, clamp = (v, max) => Math.max(0, Math.min(max, v));
    const y = b.y1 > 0.96 ? b.y1 * ih - h : (b.y0 + b.y1) / 2 * ih - h / 2;
    return { x: clamp(cx * iw - w * at, iw - w), y: clamp(y, ih - h), w, h };
  }

  // ---------- yuzler: [{x, y, w, h}] 0..1 ----------
  const FACE_MIN = 0.035, SAME_BOX = 0.55, CAM_TIMES = 3, CAM_GAP = 5;
  const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a.w * a.h + b.w * b.h - i); };
  // Her karenin en iyi yuzu (yoksa null). Baska baska anlarda hep ayni yerde duran yuz yayincinin kamerasidir, sayilmaz
  function bestFaces(frames) {
    const cam = (f, a) => frames.filter((o) => o !== f && Math.abs(o.t - f.t) > CAM_GAP && (o.faces || []).some((b) => overlap(a, b) > SAME_BOX)).length >= CAM_TIMES - 1;
    return frames.map((f) => {
      const ok = (f.faces || []).filter((a) => a.w >= FACE_MIN && !cam(f, a)), pts = (a) => a.w * (1 - 0.8 * Math.abs(a.x + a.w / 2 - 0.5));
      return ok.sort((a, b) => pts(b) - pts(a))[0] || null;
    });
  }
  // Yuzun cevresi yerinde dururken gerisi oynuyorsa kareye yapistirilmis fotograftir. a, b: yarim saniye arayla kucuk RGBA kareler
  const PASTE_STILL = 3, PASTE_MOVE = 8;
  function pasted(a, b, w, h, face) {
    const x0 = (face.x - face.w * 0.3) * w, x1 = (face.x + face.w * 1.3) * w, y0 = (face.y - face.h * 0.4) * h, y1 = (face.y + face.h * 1.8) * h;
    let inn = 0, ni = 0, out = 0, no = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.abs(a[(y * w + x) * 4 + 1] - b[(y * w + x) * 4 + 1]);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { inn += d; ni++; } else { out += d; no++; }
    }
    return ni > 0 && no > 0 && inn / ni < PASTE_STILL && out / no > PASTE_MOVE;
  }

  // Kamera duruyor mu: karenin sol ve sag kenari yarim saniyede neredeyse ayniysa konusma / dukkan ekranidir (karsidaki kisi durur).
  // Olcum: konusma ekraninda 0-5, oyun surerken 10-30. a, b: kucuk RGBA kareler
  const CAMERA_STILL = 6, EDGE = 0.11, TOP = 0.75;
  function fixedCamera(a, b, w, h) {
    let sum = 0, n = 0;
    for (let y = 0; y < h * TOP; y++) for (let x = 0; x < w; x++) {
      if (x >= w * EDGE && x < w * (1 - EDGE)) continue;
      const k = (y * w + x) * 4 + 1; sum += Math.abs(a[k] - b[k]); n++;
    }
    return n > 0 && sum / n < CAMERA_STILL;
  }

  // ---------- ayni karakter mi: kiyafetin renk dagilimi ----------
  const HUES = 12;
  function colors(data, alphaAt) {
    const v = new Float32Array(HUES + 1);
    let n = 0;
    for (let i = 0; i < data.length / 4; i++) {
      if (alphaAt(i) < CELL_ON) continue;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
      if (mx < 12) continue;
      n++;
      const sat = c / mx;
      if (sat < 0.18) { v[HUES] += 1; continue; }
      let hue = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
      hue *= HUES / 6;
      const k = Math.floor(hue) % HUES, f = hue - Math.floor(hue);
      v[k] += 1 - f; v[(k + 1) % HUES] += f;
    }
    return n ? v.map((x) => x / n) : v;
  }
  const alike = (a, b) => a.reduce((s, x, i) => s + Math.min(x, b[i]), 0);

  // Ayni kiyafet birden cok karede gorunuyorsa oyuncunun karakteridir. Donus: ornek renkler; tek kare varsa o; hic yoksa []
  const SAME = 0.62;
  function ownLook(list) {
    if (list.length < 2) return list;
    const near = list.map((a) => list.filter((b) => alike(a, b) >= SAME)), best = near.reduce((a, b) => (b.length > a.length ? b : a));
    return best.length > 1 ? best : [];
  }
  const isOwn = (me, v) => me.some((k) => alike(k, v) >= SAME);
  // looks: yuzu gorunmeyen karelerdeki kisinin renkleri. Donus: (renk) => bu, oyuncunun karakteri mi
  // Hic gorunmediyse (birinci sahis, sabit sahne) karsilastirma yapilamaz: herkes kabul. Gorundu ama kareler birbirini tutmuyorsa kimse kabul edilmez
  function judge(looks) {
    const me = ownLook(looks);
    return looks.length ? (v) => !!v && isOwn(me, v) : () => true;
  }

  // Arkadan gorunen kel bas: duz, yuvarlak, ten renginde; ustunde sac yok. Yalnizca boyle karelerde 'kel ve arkasi donuk' denir:
  // herkese soylenince yapay zeka sacli ve yuzu gorunen karakterleri de kel yapip arkasini donduruyordu.
  // data: karakterin kutusu (w x h, RGBA); on(x, y): nokta karaktere mi ait
  const HEAD_MIN = 0.08, HEAD_MAX = 0.34, HEAD_FULL = 0.62, HEAD_ROUGH = 0.16;
  function bareHead(data, w, h, on) {
    const px = (x, y) => (y * w + x) * 4, grid = new Float32Array(w * h);
    for (let y = 0; y < h * 0.6; y++) for (let x = 0; x < w; x++) {
      const k = px(x, y), r = data[k], g = data[k + 1], b = data[k + 2];
      if (on(x, y) && r > 60 && r > g * 1.08 && g > b * 1.02 && r - b > 18 && r - b < r * 0.62) grid[y * w + x] = 1;
    }
    return parts(grid, w, h).some((p) => {
      const x0 = Math.round(p.box.x0 * w), x1 = Math.round(p.box.x1 * w), y0 = Math.round(p.box.y0 * h), y1 = Math.round(p.box.y1 * h), bw = x1 - x0, bh = y1 - y0;
      if (bh < h * HEAD_MIN || bh > h * HEAD_MAX || bw < bh * 0.6 || bw > bh * 1.45 || p.cells.length < bw * bh * HEAD_FULL) return false;
      let bare = 0, sum = 0, sq = 0, n = 0;
      for (let x = x0; x < x1; x++) { let y = y0; while (y < y1 && !grid[y * w + x]) y++; const up = y - Math.max(2, Math.round(bh * 0.12)); if (up < 0 || !on(x, up)) bare++; }
      for (const c of p.cells) { const x = c % w, y = (c - x) / w; if (x < x0 + bw * 0.25 || x > x1 - bw * 0.25 || y < y0 + bh * 0.2 || y > y1 - bh * 0.2) continue; const v = data[c * 4] * 0.3 + data[c * 4 + 1] * 0.59 + data[c * 4 + 2] * 0.11; sum += v; sq += v * v; n++; }
      const mean = sum / n;
      return n > 0 && bare > bw * 0.55 && Math.sqrt(Math.max(0, sq / n - mean * mean)) < mean * HEAD_ROUGH;
    });
  }

  const api = { bigPeople, onlyPeople, boxGrid, bareHead, ownLook, isOwn, judge, parts, main, crop, bestFaces, pasted, fixedCamera, colors, alike };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ACSUBJECT = api;
})();
