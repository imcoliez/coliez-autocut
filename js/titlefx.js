// Kapak yazisinin yerlesimi: satirlar kutuyu doldurur, Turkce harflerin noktasi / cengeli komsu satira degmez. Cizim: js/scenetext.js
(function () {
  'use strict';

  const REF = 200;                 // yerlesim bu boyda olculur, sonra oranla buyutulur
  const DEF_TILT = -0.06, DEF_SKEW = 0.09, DEF_PERSP = 0.09;
  const FRONT = 0.052, RIM = 0.016, OUTER = 0.026, DEPTH = 0.095;   // yazi boyunun orani
  const LINE_GAP = 0.035;          // iki yuz arasindaki ek bosluk
  const BIG_MAX = 1.55, SMALL_MAX = 1.2;
  const DEF_DIR_X = 0.34, MAX_DIR_X = 0.6;        // derinligin yatay yonu

  // ---------- saf yardimcilar ----------
  function rng(seed) {
    let a = 2166136261;
    for (const ch of String(seed === undefined || seed === null ? 1 : seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, z) => Math.max(a, Math.min(z, v));
  const numOr = (v, d) => (Number.isFinite(v) ? v : d);
  const parseHex = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
  };
  // k > 0 beyaza, k < 0 siyaha dogru karistirir
  function shade(hex, k) {
    const c = parseHex(hex) || [255, 255, 255], to = k > 0 ? 255 : 0, a = Math.min(1, Math.abs(k));
    return '#' + c.map((v) => Math.round(v + (to - v) * a).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  // Satirlarin boy ve yerleri (REF olceginde). measure(metin, boy) -> {left, right, asc, desc} (gercek murekkep)
  function fitLayout(lines, measure, o) {
    const items = (lines || []).map((t, slot) => ({ text: String(t === undefined || t === null ? '' : t).trim(), slot })).filter((l) => l.text);
    if (!items.length) return null;
    const w = Math.max(1, o.w), h = Math.max(1, o.h), ref = items.map((l) => measure(l.text, REF));
    const wide = ref.map((m) => Math.max(1, m.left + m.right));
    // once genislige gore: her satir kutuyu doldurur, aralarindaki boy farki sinirli kalir
    let sizes = wide.map((v) => REF * w / v);
    if (items.length > 1) {
      sizes[0] = Math.min(sizes[0], sizes[1] * SMALL_MAX);
      sizes[1] = Math.min(sizes[1], sizes[0] * BIG_MAX);
    }
    const st = numOr(o.stroke, 1);
    const stack = (sz) => {
      let top = 0;
      const rows = items.map((l, i) => {
        const k = sz[i] / REF, m = ref[i];
        if (i) top += (FRONT * st + RIM + numOr(o.gap, LINE_GAP)) * Math.max(sz[i], sz[i - 1]);
        const row = { text: l.text, slot: l.slot, size: sz[i], left: m.left * k, width: (m.left + m.right) * k, asc: m.asc * k, desc: m.desc * k, base: top + m.asc * k };
        top = row.base + row.desc;
        return row;
      });
      const biggest = Math.max(...sz), pad = biggest * (FRONT * st + OUTER), depth = biggest * DEPTH;
      const width = Math.max(...rows.map((r) => r.width));
      rows.forEach((r) => { r.x = o.align === 'left' ? 0 : o.align === 'right' ? width - r.width : (width - r.width) / 2; });
      return { rows, width, height: top, pad, depth, size: biggest };
    };
    // sonra egim, perspektif, kenar ve derinlik dahil butun blok kutuya sigdirilir
    let block = stack(sizes);
    const bb = bounds(block, o);
    const k = Math.min(w / bb.w, h / bb.h) * clamp(numOr(o.scale, 1), 0.1, 4);
    block = stack(sizes.map((s) => s * k));
    return block;
  }

  // Duz bloktaki bir noktanin (blok merkezine gore) egim + perspektif + donme sonrasi yeri
  function warpPoint(px, py, block, o) {
    const sx = px - py * numOr(o.skew, DEF_SKEW);
    const half = block.width / 2 + block.pad;
    const sy = py * (1 + numOr(o.persp, DEF_PERSP) * clamp(sx / (2 * half || 1), -0.5, 0.5));
    const a = numOr(o.tilt, DEF_TILT), c = Math.cos(a), s = Math.sin(a);
    return { x: sx * c - sy * s, y: sx * s + sy * c };
  }
  // Donusmus blogun (kenar + derinlik dahil) merkeze gore kutusu
  function bounds(block, o) {
    const hw = block.width / 2, hh = block.height / 2, pts = [];
    for (const r of block.rows) {
      const dx = clamp(numOr(o.dirX, DEF_DIR_X), -MAX_DIR_X, MAX_DIR_X) * block.depth;
      const x0 = r.x - hw - block.pad + Math.min(0, dx), x1 = r.x + r.width - hw + block.pad + Math.max(0, dx);
      const y0 = r.base - r.asc - hh - block.pad, y1 = r.base + r.desc - hh + block.pad + block.depth;
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) pts.push(warpPoint(x, y, block, o));
    }
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  const api = { rng, shade, fitLayout, bounds, warpPoint };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ACTITLEFX = api;
})();
