/* Chat Coliez'in figuru: tutulup sallanir, firlatilir, ziplar ve yerine doner; cok sallaninca basi doner, gozleri fareyi izler.
   Cizim dongusu yalnizca figur hareket ederken calisir (bosta hicbir yuk yok). Fizik (step, shakes) ayri: tests/mascotplay.test.js */
/* global window, document, module, requestAnimationFrame */
(function (root) {
  'use strict';
  const GRAVITY = 2600, BOUNCE = 0.52, DRAG = 0.6, SWING = 95, SWING_DRAG = 7, TILT = 0.012, TILT_MAX = 75, REST = 70, FLY_MAX = 1.6;
  const SHAKE_MS = 1100, SHAKE_TURNS = 5, TAP_PX = 5, HOME_MS = 420, DIZZY_MS = 1900, MOOD_MS = 1100, LOOK_PX = 2.2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Serbest ucus: yer cekimi, duvarlardan sekme. s: {x, y, vx, vy, a, va}; box: {w, h, size}
  function step(s, dt, box) {
    let vx = s.vx * (1 - DRAG * dt), vy = s.vy + GRAVITY * dt, x = s.x + vx * dt, y = s.y + vy * dt, va = s.va, hit = 0;
    const mx = box.w - box.size, my = box.h - box.size;
    if (x < 0 || x > mx) { x = clamp(x, 0, mx); vx = -vx * BOUNCE; va = -va * BOUNCE; }
    if (y > my) { y = my; hit = Math.abs(vy); vy = -vy * BOUNCE; vx *= 0.8; va = vx * 0.6; if (Math.abs(vy) < REST) vy = 0; }
    if (y < 0) { y = 0; vy = Math.abs(vy) * BOUNCE; }
    return { x, y, vx, vy, a: s.a + va * dt, va, hit };
  }
  // Tutulurken sarkac gibi sallanir: elin ivmesi ters yone yatirir
  function swing(a, va, ax, dt) {
    const v = va + (-SWING * a - SWING_DRAG * va - ax * TILT * SWING) * dt, n = a + v * dt;
    return { a: clamp(n, -TILT_MAX, TILT_MAX), va: Math.abs(n) > TILT_MAX ? 0 : v };
  }
  // Son bir saniyede kac kez yon degistirdi? turns: donus anlari (ms)
  const shaken = (turns, now) => turns.filter((t) => now - t < SHAKE_MS).length >= SHAKE_TURNS;

  const api = { step, swing, shaken };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF) return;
  const T = root.ACF.T, NS = 'http://www.w3.org/2000/svg', calm = root.matchMedia('(prefers-reduced-motion:reduce)');
  const FACES = {   // gozlerin yerine gecen cizimler
    mutlu: '<path d="M21 35q4-7 8 0M35 35q4-7 8 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
    saskin: '<circle cx="25" cy="32" r="5" fill="#fff"/><circle cx="39" cy="32" r="5" fill="#fff"/><circle cx="25" cy="32" r="1.8" fill="#1b2f66"/><circle cx="39" cy="32" r="1.8" fill="#1b2f66"/>',
    donmus: '<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"><path class="mk-spin" d="M25 32a1.2 1.2 0 0 1 2.2.6 2.8 2.8 0 0 1-5 1.2 4.3 4.3 0 0 1 4-5.6 5 5 0 0 1 4 4"/><path class="mk-spin" d="M39 32a1.2 1.2 0 0 1 2.2.6 2.8 2.8 0 0 1-5 1.2 4.3 4.3 0 0 1 4-5.6 5 5 0 0 1 4 4"/></g>',
  };
  const MOUTH = { saskin: 'M29.500 45a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0', donmus: 'M26 46q2-3 4 0t4 0t4 0', mutlu: 'M26 42q6 8 12 0' };
  // <use> kopyasinin parcalari tek tek oynatilamaz: figur sayfaya acik cizim olarak konur
  function live(px) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', px); s.setAttribute('height', px); s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('class', 'mk play');
    Array.from(document.getElementById('maskot').childNodes).forEach((n) => s.appendChild(n.cloneNode(true)));
    const f = document.createElementNS(NS, 'g'); f.setAttribute('class', 'mk-face'); s.appendChild(f);
    return s;
  }
  function mood(s, name) {
    const eyes = s.querySelector('.mk-eyes'), mouth = s.querySelector('path[d^="M27 44"],path.mk-mouth');
    if (mouth && !mouth.dataset.d) { mouth.dataset.d = mouth.getAttribute('d'); mouth.classList.add('mk-mouth'); }
    eyes.style.display = name ? 'none' : '';
    s.querySelector('.mk-face').innerHTML = FACES[name] || '';   // yalnizca yukaridaki sabit cizimler
    if (mouth) mouth.setAttribute('d', MOUTH[name] || mouth.dataset.d);
  }
  function say(s, text) {
    const r = s.getBoundingClientRect(), b = document.createElement('div');
    b.className = 'mk-say'; b.textContent = T(text);
    document.body.appendChild(b);
    b.style.left = clamp(r.left + r.width / 2 - b.offsetWidth / 2, 6, root.innerWidth - b.offsetWidth - 6) + 'px';
    b.style.top = Math.max(6, r.top - b.offsetHeight - 6) + 'px';
    setTimeout(() => b.remove(), MOOD_MS);
  }
  const POKE = ['Gıdıklandım!', 'Buradayım!', 'Hop!'];
  let pokes = 0, held = false;

  function attach(s, size) {
    s.addEventListener('mousedown', (e) => {
      if (e.button || held) return;
      e.preventDefault(); root.getSelection().removeAllRanges();
      const r = s.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, turns = [];
      let fly = null, x = r.left, y = r.top, a = 0, va = 0, px = e.clientX, py = e.clientY, vx = 0, vy = 0, lastV = 0, dir = 0, last = 0, on = true, dizzy = false, raf = 0;
      held = true;
      const paint = (sx, sy) => { fly.style.transform = `translate(${x}px,${y}px) rotate(${a}deg) scale(${sx || 1},${sy || 1})`; };
      const lift = () => {
        fly = live(size); fly.classList.add('fly'); document.body.appendChild(fly);
        fly.style.transformOrigin = `${dx}px ${dy}px`; s.style.visibility = 'hidden';
        mood(fly, 'saskin'); paint(); last = 0; raf = requestAnimationFrame(tick);
      };
      function tick(now) {
        const dt = last ? Math.min(0.032, (now - last) / 1000) : 0.016; last = now;
        if (!on) return;
        const nx = px - dx, ny = py - dy;
        vx = vx * 0.6 + (nx - x) / dt * 0.4; vy = vy * 0.6 + (ny - y) / dt * 0.4;
        const w = swing(a, va, (vx - lastV) * 0.5 + vx * 0.35, dt); a = w.a; va = w.va; lastV = vx;
        x = nx; y = ny; paint();
        if (!dizzy && shaken(turns, now)) { dizzy = true; mood(fly, 'donmus'); say(fly, 'Başım döndü!'); }
        raf = requestAnimationFrame(tick);
      }
      const move = (ev) => {
        if (!ev.buttons) return up();   // fare panelin disinda birakildi
        if (!fly) { if (Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) < TAP_PX || calm.matches) return; lift(); }
        const d = Math.sign(ev.clientX - px);
        if (d && d !== dir) { if (dir) turns.push(root.performance.now()); dir = d; }
        px = ev.clientX; py = ev.clientY;
      };
      const up = () => {
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); root.removeEventListener('blur', up);
        on = false; cancelAnimationFrame(raf);
        if (!fly) { held = false; poke(s); return; }
        toss();
      };
      function toss() {
        const box = { w: root.innerWidth, h: root.innerHeight, size };
        let st = { x: clamp(x, 0, box.w - size), y, vx: clamp(vx, -2200, 2200), vy: clamp(vy, -2200, 1800), a, va: va + vx * 0.15 }, t0 = 0, squash = 0;
        last = 0; fly.style.transformOrigin = '50% 100%';
        const loop = (now) => {
          if (!t0) t0 = now;
          const dt = last ? Math.min(0.032, (now - last) / 1000) : 0.016; last = now;
          st = step(st, dt, box); squash = Math.max(squash * 0.8, Math.min(0.32, st.hit / 4200));
          ({ x, y, a } = st); paint(1 + squash, 1 - squash);
          if ((now - t0) / 1000 < FLY_MAX && (Math.abs(st.vx) > 25 || Math.abs(st.vy) > 0 || y < box.h - size)) requestAnimationFrame(loop);
          else home();
        };
        requestAnimationFrame(loop);
      }
      function home() {   // yerine zipla
        const there = s.isConnected && s.getBoundingClientRect(), done = () => { fly.remove(); s.style.visibility = ''; held = false; if (s.isConnected) { mood(s, dizzy ? 'donmus' : 'mutlu'); s.classList.add('land'); setTimeout(() => { mood(s, ''); s.classList.remove('land'); }, dizzy ? DIZZY_MS : MOOD_MS); } };
        if (!there || !there.width) return done();
        if (!dizzy) mood(fly, 'mutlu');
        const x0 = x, y0 = y, a0 = ((a + 180) % 360 + 360) % 360 - 180, up2 = Math.min(140, 40 + Math.abs(there.left - x0) * 0.3);
        let t0 = 0;
        const loop = (now) => {
          if (!t0) t0 = now;
          const t = Math.min(1, (now - t0) / HOME_MS), k = t * t * (3 - 2 * t);
          x = x0 + (there.left - x0) * k; y = y0 + (there.top - y0) * k - Math.sin(Math.PI * t) * up2; a = a0 * (1 - k); paint();
          if (t < 1) requestAnimationFrame(loop); else done();
        };
        requestAnimationFrame(loop);
      }
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up); root.addEventListener('blur', up);
    });
  }
  function poke(s) {
    mood(s, 'mutlu'); s.classList.remove('hop'); s.getBoundingClientRect(); s.classList.add('hop');
    say(s, POKE[pokes++ % POKE.length]);
    setTimeout(() => { mood(s, ''); s.classList.remove('hop'); }, MOOD_MS);
  }
  // Gozler fareyi izler: hareket basina en cok bir cizim
  let look = 0;
  document.addEventListener('mousemove', (e) => {
    if (look || held || calm.matches) return;
    look = requestAnimationFrame(() => {
      look = 0;
      document.querySelectorAll('svg.mk.play').forEach((s) => {
        const r = s.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 120) * LOOK_PX;
        if (r.width) s.querySelector('.mk-eyes').setAttribute('transform', `translate(${(dx / d * k).toFixed(2)} ${(dy / d * k).toFixed(2)})`);
      });
    });
  }, { passive: true });
  root.ACMASCOT = { make(px) { const s = live(px); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Chat Coliez'); attach(s, px); return s; } };
})(typeof window !== 'undefined' ? window : globalThis);
