// Chat Coliez cevabi: model kelimeleri duzensiz araliklarla gonderir; ekranda donmadan, ayni akicilikla yazilir.
(function (root) {
  'use strict';
  const TICK_MS = 33, LAG_SEC = 0.9, MIN_CPS = 9, END_SEC = 0.35, SMOOTH = 0.25;
  // Ekranda gorunen harf sayisi: bekleyen yazi LAG_SEC icinde bitecek hizda akar, hiz birden degismez. ended: kalan yazi END_SEC icinde tamamlanir.
  function next(s, total, dt, ended) {
    const left = total - s.shown;
    if (left <= 0) return { shown: total, speed: s.speed };
    const want = Math.max(MIN_CPS, left / (ended ? END_SEC : LAG_SEC)), speed = ended ? Math.max(s.speed, want) : s.speed + (want - s.speed) * SMOOTH;
    return { shown: Math.min(total, s.shown + speed * dt), speed };
  }
  const common = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
  // Emoji ya da birlesik harf ortadan kesilmez
  const cut = (t, n) => { let i = Math.floor(n); if (i < t.length && /[\uDC00-\uDFFF\u0300-\u036f]/.test(t[i])) i--; return t.slice(0, Math.max(0, i)); };
  function make(paint, timers) {
    const T = timers || { set: (f) => setInterval(f, TICK_MS), clear: (h) => clearInterval(h), now: () => Date.now() };
    let text = '', s = { shown: 0, speed: MIN_CPS * 2 }, h = null, last = 0, ended = null, seen = '';
    const stop = () => { if (h !== null) T.clear(h); h = null; };
    function tick() {
      const now = T.now(), dt = Math.min(0.25, Math.max(0.001, (now - last) / 1000)); last = now;
      s = next(s, text.length, dt, !!ended);
      const t = cut(text, s.shown);
      if (t !== seen) { seen = t; paint(t); }
      if (s.shown < text.length) return;
      stop();
      if (ended) { const f = ended; ended = null; f(); }
    }
    const run = () => { if (h === null) { last = T.now(); h = T.set(tick); } };
    return {
      to(t) { s.shown = Math.min(s.shown, common(text, t)); text = t; run(); },     // cevap bastan yazilirsa ortak yerden surer
      end(t, done) { s.shown = Math.min(s.shown, common(text, t)); text = t; ended = done || (() => {}); run(); },
      stop,
    };
  }
  const api = { make, next, cut };
  root.ACTYPE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
