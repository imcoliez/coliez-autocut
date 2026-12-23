// Coliez Studio - abone panelinin cizimi: kanal resmi + ad, Begen / Abone ol / Yorum dugmeleri ve onlara tiklayan imlec.
// Her sey panelin kendi tuvalinde cizilir, ffmpeg'e saydam video olarak yazilir: ek paket ya da internet gerekmez.
// kinds: konusmada istenenler (['like','sub','comment']); imlec yalnizca onlara tiklar.
(function (root) {
  'use strict';
  const ORDER = ['like', 'sub', 'comment'];
  const IN = 0.5, FIRST = 0.95, STEP = 0.85, STEP_SAID = 0.5, HOLD = 0.95, OUT = 0.45, MOVE = 0.42;

  // kinds: ['like', ...] ya da [{kind, at}] (at: tiklama ani, sn; son tiklamada hold: panelin ondan sonra kalacagi sure).
  // Ayni dugme birden cok kez istenebilir: her istekte yeniden tiklanir.
  function plan(kinds) {
    const all = (kinds && kinds.length ? kinds : ORDER).map((k) => (typeof k === 'string' ? { kind: k, at: 0 } : k)).filter((k) => ORDER.indexOf(k.kind) >= 0);
    const clicks = all.reduce((out, k) => [...out, { kind: k.kind, at: +Math.max(k.at || 0, out.length ? out[out.length - 1].at + (k.at ? STEP_SAID : STEP) : FIRST).toFixed(3), ...(k.hold ? { hold: k.hold } : {}) }], []);
    const out = +(clicks[clicks.length - 1].at + (clicks[clicks.length - 1].hold || HOLD)).toFixed(3);
    return { clicks, out, dur: +(out + OUT).toFixed(3) };
  }
  // Dugmenin t anindaki hali: on (ilk tiklamadan sonra hep acik kalir), dt: son tiklamadan beri gecen sure
  function pressed(p, kind, t) {
    const at = p.clicks.filter((c) => c.kind === kind && c.at <= t).map((c) => c.at);
    return { on: at.length > 0, dt: at.length ? t - at[at.length - 1] : -1 };
  }
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const back = (x) => { const k = clamp(x) - 1; return 1 + 2.2 * k * k * k + 1.2 * k * k; }; // hafif tasip oturur
  // 0: ekran disinda, 1: yerinde
  function slide(t, p) {
    if (t <= 0 || t >= p.dur) return 0;
    if (t < IN) return back(t / IN);
    return t > p.out ? 1 - Math.pow(clamp((t - p.out) / OUT), 3) : 1;
  }
  // Tiklamadan sonraki kisa buyume
  const pop = (dt) => (dt < 0 || dt > 0.32 ? 1 : 1 + 0.1 * Math.sin((dt / 0.32) * Math.PI));
  function cursorAt(t, p, pos) {
    let from = { x: pos[p.clicks[0].kind].x + 230, y: pos[p.clicks[0].kind].y + 120 };
    for (const c of p.clicks) {
      const s = c.at - MOVE, to = pos[c.kind];
      if (t < s) return from;
      if (t < c.at) { const k = easeOut((t - s) / MOVE); return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }; }
      from = to;
    }
    return from;
  }

  // Yumusak tik + gelis/gidiste hafif hava sesi (ozgun sentez), 16 bit tek kanal WAV
  function soundWav(p, sr) {
    const n = Math.round(p.dur * sr), y = new Float32Array(n);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    const whoosh = (at, len) => {
      let lp = 0;
      const m = Math.round(len * sr);
      for (let i = 0; i < m; i++) { lp += 0.06 * (rnd() - lp); const j = Math.round(at * sr) + i; if (j < n) y[j] += lp * 0.22 * Math.pow(Math.sin((Math.PI * i) / m), 2); }
    };
    whoosh(0, IN); whoosh(p.out, OUT);
    p.clicks.forEach((c) => {
      const s = Math.round(c.at * sr);
      for (let i = 0; i < 0.05 * sr && s + i < n; i++) {
        const t = i / sr;
        y[s + i] += Math.exp(-t * 140) * 0.085 * (0.6 * Math.sin(2 * Math.PI * 1700 * t) + 0.4 * Math.sin(2 * Math.PI * 900 * t) + 0.2 * rnd());
      }
    });
    const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, y[i])) * 32767), 44 + i * 2);
    return b;
  }

  // ---------- cizim ----------
  const FONT = '"Segoe UI", Arial, sans-serif';
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function iconLike(c, s) {
    c.beginPath(); c.moveTo(0.3 * s, 0.44 * s); c.lineTo(0.5 * s, 0.04 * s); c.quadraticCurveTo(0.66 * s, 0.04 * s, 0.63 * s, 0.2 * s); c.lineTo(0.58 * s, 0.38 * s);
    c.lineTo(0.88 * s, 0.38 * s); c.quadraticCurveTo(1.0 * s, 0.4 * s, 0.97 * s, 0.54 * s); c.lineTo(0.87 * s, 0.88 * s); c.quadraticCurveTo(0.84 * s, 0.97 * s, 0.74 * s, 0.97 * s); c.lineTo(0.3 * s, 0.97 * s); c.closePath(); c.fill();
    rr(c, 0.02 * s, 0.44 * s, 0.2 * s, 0.53 * s, 0.05 * s); c.fill();
  }
  function iconComment(c, s, on) {
    c.beginPath(); rr(c, 0.03 * s, 0.08 * s, 0.94 * s, 0.66 * s, 0.16 * s);
    if (on) c.fill(); else { c.lineWidth = 0.09 * s; c.stroke(); }
    c.beginPath(); c.moveTo(0.22 * s, 0.72 * s); c.lineTo(0.22 * s, 1.0 * s); c.lineTo(0.5 * s, 0.72 * s); c.closePath(); c.fill();
  }
  function iconBell(c, s) {
    c.beginPath(); c.moveTo(0.14 * s, 0.76 * s); c.quadraticCurveTo(0.26 * s, 0.66 * s, 0.26 * s, 0.44 * s); c.arc(0.5 * s, 0.38 * s, 0.24 * s, Math.PI, 0);
    c.quadraticCurveTo(0.74 * s, 0.66 * s, 0.86 * s, 0.76 * s); c.closePath(); c.fill();
    c.beginPath(); c.arc(0.5 * s, 0.84 * s, 0.1 * s, 0, Math.PI); c.fill();
  }
  function cursor(c, x, y, s) {
    c.save(); c.translate(x, y); c.beginPath();
    [[0, 0], [0, 0.78], [0.2, 0.6], [0.35, 0.95], [0.48, 0.89], [0.33, 0.55], [0.6, 0.55]].forEach((p, i) => (i ? c.lineTo(p[0] * s, p[1] * s) : c.moveTo(0, 0)));
    c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#0b0f17'; c.lineWidth = s * 0.05; c.lineJoin = 'round'; c.fill(); c.stroke(); c.restore();
  }
  function fit(c, text, max) {
    if (c.measureText(text).width <= max) return text;
    let s = text;
    while (s.length > 1 && c.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s.trim() + '…';
  }

  // o.lift: panel bu kadar piksel (1080 genislikte) yukarida durur (altyazi alttaysa ustune binmesin)
  // o: {w, h, name, sub, avatar (Image|null), kinds, labels:{like, liked, sub, subbed, comment}}
  function scene(o) {
    const p = plan(o.kinds), tall = o.h > o.w, u = (tall ? o.w / 1080 : o.h / 1080);
    const W = Math.round((tall ? 860 : 1000) * u), H = Math.round((tall ? 250 : 136) * u), pad = 26 * u;
    const X = Math.round((o.w - W) / 2), bottom = Math.round(((tall ? 500 : 72) + (o.lift || 0)) * u);
    const top = Math.max(0, o.h - bottom - H - Math.round(30 * u)), sh = (o.h - top) - ((o.h - top) % 2); // yalnizca alt serit cizilir
    const Y = o.h - bottom - H - top;
    const bw = { like: 158 * u, sub: 228 * u, comment: 158 * u }, bh = 62 * u, gap = 14 * u;
    const total = ORDER.reduce((n, k) => n + bw[k], 0) + 2 * gap;
    let bx = tall ? X + (W - total) / 2 : X + W - pad - total;
    const by = tall ? Y + H - pad - bh : Y + (H - bh) / 2, btn = {}, pos = {};
    ORDER.forEach((k) => { btn[k] = { x: bx, w: bw[k] }; pos[k] = { x: bx + bw[k] * 0.55, y: by + bh * 0.55 }; bx += bw[k] + gap; });
    function draw(c, t) {
      c.clearRect(0, 0, o.w, sh);
      const k = slide(t, p);
      if (k <= 0) return;
      const off = (1 - k) * (sh - Y + 20 * u);
      c.save(); c.translate(0, off);
      c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 24 * u; c.shadowOffsetY = 8 * u;
      rr(c, X, Y, W, H, 24 * u); c.fillStyle = 'rgba(15,20,31,.95)'; c.fill();
      c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
      const as = 88 * u, ax = X + pad, ay = tall ? Y + pad * 0.8 : Y + (H - as) / 2;
      c.save(); c.beginPath(); c.arc(ax + as / 2, ay + as / 2, as / 2, 0, 7); c.clip();
      if (o.avatar) { const m = Math.min(o.avatar.width, o.avatar.height); c.drawImage(o.avatar, (o.avatar.width - m) / 2, (o.avatar.height - m) / 2, m, m, ax, ay, as, as); }
      else {
        c.fillStyle = '#2a4a86'; c.fillRect(ax, ay, as, as); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `700 ${Math.round(44 * u)}px ${FONT}`; c.fillText((Array.from(o.name.trim())[0] || 'C').toLocaleUpperCase('tr'), ax + as / 2, ay + as / 2 + 2 * u);
      }
      c.restore();
      const tx = ax + as + 20 * u, tw = (tall ? X + W - pad : btn.like.x - 18 * u) - tx, mid = ay + as / 2;
      c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = `700 ${Math.round(33 * u)}px ${FONT}`;
      c.fillText(fit(c, o.name, tw), tx, o.sub ? mid - 17 * u : mid);
      if (o.sub) { c.fillStyle = '#9aa6ba'; c.font = `400 ${Math.round(22 * u)}px ${FONT}`; c.fillText(fit(c, o.sub, tw), tx, mid + 21 * u); }
      ORDER.forEach((name) => {
        const { on, dt } = pressed(p, name, t), b = btn[name], z = pop(dt);
        c.save(); c.translate(b.x + b.w / 2, by + bh / 2); c.scale(z, z); c.translate(-b.w / 2, -bh / 2);
        rr(c, 0, 0, b.w, bh, bh / 2);
        const sub = name === 'sub';
        c.fillStyle = sub ? (on ? '#39404f' : '#e1262f') : (on ? 'rgba(62,140,255,.24)' : '#252c3a'); c.fill();
        const fg = sub ? '#fff' : on ? '#6db1ff' : '#eef2f8', label = sub ? (on ? o.labels.subbed : o.labels.sub) : o.labels[name], is = sub ? (on ? 26 * u : 0) : 28 * u;
        c.fillStyle = c.strokeStyle = fg; c.font = `600 ${Math.round(25 * u)}px ${FONT}`;
        const lab = fit(c, label, b.w - is - 34 * u), full = is + (is ? 10 * u : 0) + c.measureText(lab).width, sx = (b.w - full) / 2;
        if (is) {
          c.save(); c.translate(sx, (bh - is) / 2);
          if (sub) { c.translate(is / 2, 0); c.rotate(dt < 0.8 ? Math.sin(dt * 26) * 0.32 * (1 - dt / 0.8) : 0); c.translate(-is / 2, 0); iconBell(c, is); }
          else if (name === 'like') iconLike(c, is); else iconComment(c, is, on);
          c.restore();
        }
        c.fillText(lab, sx + is + (is ? 10 * u : 0), bh / 2 + 1 * u);
        c.restore();
        if (on && dt < 0.4) { c.beginPath(); c.arc(pos[name].x, pos[name].y, (10 + 60 * easeOut(dt / 0.4)) * u, 0, 7); c.strokeStyle = `rgba(255,255,255,${0.5 * (1 - dt / 0.4)})`; c.lineWidth = 4 * u; c.stroke(); }
      });
      if (t > IN * 0.6 && t < p.out) { const q = cursorAt(t, p, pos); cursor(c, q.x, q.y, 46 * u); }
      c.restore();
    }
    return { plan: p, top, height: sh, draw };
  }

  const api = { plan, pressed, slide, cursorAt, soundWav, scene, ORDER };
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = api; return; }

  const loadImage = (file) => new Promise((ok) => {
    if (!file) return ok(null);
    const im = new Image();
    im.onload = () => ok(im); im.onerror = () => ok(null);
    try { im.src = 'data:image/' + (/\.png$/i.test(file) ? 'png' : /\.webp$/i.test(file) ? 'webp' : 'jpeg') + ';base64,' + require('fs').readFileSync(file).toString('base64'); } catch (e) { ok(null); }
  });
  // o: scene ayarlari + {avatarFile, fps, ffmpeg, out, sound, cancelled()}. Donus: panelin suresi (sn)
  async function render(o) {
    const fs = require('fs'), fps = o.fps || 30, wav = o.out + '.wav', tmp = o.out + '.tmp.mov';
    const s = scene(Object.assign({}, o, { avatar: await loadImage(o.avatarFile) }));
    const cv = document.createElement('canvas');
    cv.width = o.w; cv.height = s.height;
    const c = cv.getContext('2d'), n = Math.round(s.plan.dur * fps);
    const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.w}x${s.height}`, '-r', String(fps), '-i', '-'];
    if (o.sound) { fs.writeFileSync(wav, soundWav(s.plan, 48000)); args.push('-i', wav, '-c:a', 'pcm_s16le'); }
    args.push('-vf', `pad=${o.w}:${o.h}:0:${s.top}:color=black@0`, '-c:v', 'qtrle', '-pix_fmt', 'argb', tmp);
    try {
      const p = require('child_process').spawn(o.ffmpeg, args, { windowsHide: true });
      let err = '';
      p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
      p.stdin.on('error', () => { /* ffmpeg kapandi: sebep asagida */ });
      const done = new Promise((ok, bad) => { p.on('error', bad); p.on('close', (code) => (code === 0 ? ok() : bad(new Error(err.trim() || 'ffmpeg ' + code)))); });
      done.catch(() => { /* asagida beklenir */ });
      for (let i = 0; i < n && p.exitCode === null && p.signalCode === null && !p.stdin.destroyed; i++) {
        if (o.cancelled && o.cancelled()) { p.kill(); await done.catch(() => {}); throw new Error(root.ACF ? root.ACF.T('İptal edildi.') : 'İptal edildi.'); }
        s.draw(c, (i + 0.5) / fps);
        const d = c.getImageData(0, 0, o.w, s.height).data;
        if (!p.stdin.write(Buffer.from(d.buffer))) await new Promise((r) => { p.stdin.once('drain', r); p.once('close', r); });
      }
      p.stdin.end();
      await done;
      fs.renameSync(tmp, o.out);
      return s.plan.dur;
    } finally { [wav, tmp].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* yok */ } }); }
  }
  root.ACSUBPANEL = Object.assign({ render }, api);
})(typeof window !== 'undefined' ? window : globalThis);
