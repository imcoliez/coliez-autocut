/* Chat Coliez'in figuru: tutulup sallanir, firlatilir, ziplar ve yerine doner; cok sallaninca basi doner, gozleri fareyi izler.
   Cizim dongusu yalnizca figur hareket ederken calisir (bosta hicbir yuk yok). Fizik (step, shakes) ayri: tests/mascotplay.test.js */
/* global window, document, module, requestAnimationFrame */
(function (root) {
  'use strict';
  const GRAVITY = 2600, BOUNCE = 0.52, DRAG = 0.6, SWING = 95, SWING_DRAG = 7, TILT = 0.012, TILT_MAX = 75, REST = 70, FLY_MAX = 1.6;
  const SHAKE_MS = 1100, SHAKE_TURNS = 5, TAP_PX = 5, HOME_MS = 420, DIZZY_MS = 1900, MOOD_MS = 1100, THROW_MIN = 900, BURN_SHOW = 1100, BURN_MS = 5000, PUDDLE_MS = 5000, LOOK_X = 5.5, LOOK_Y = 4.5;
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
  // Mola ve uyku parcalari: gorunup gizlenmeleri body'deki molada / uykuda siniflariyla (js/mascotlife.js)
  const EXTRA = '<g class="mk-cay"><g class="mk-bardak"><g fill="none" stroke="#dfe9ff" stroke-width="1.5" stroke-linecap="round"><path class="mk-buhar" d="M45 41q-2-2.5 0-5"/><path class="mk-buhar b2" d="M49 41q-2-2.5 0-5"/></g><path d="M52 47h2.500a3 3 0 0 1 0 6H52" fill="none" stroke="#f4f7fd" stroke-width="2"/><path d="M41 44h12v8q0 4-4 4h-4q-4 0-4-4z" fill="#f4f7fd"/><path d="M42.5 45.800h9" stroke="#c0592b" stroke-width="1.8"/><circle cx="41" cy="51" r="3.4" fill="#5c8bf0"/></g></g>';
  const PILLOW = '<rect class="mk-uyku" x="-10" y="52" width="46" height="13" rx="6.5" fill="#dfe9ff"/>', QUILT = '<path class="mk-uyku" d="M30 59V36q0-5 6-5h20q12 0 12 14v14z" fill="#24407f"/><path class="mk-uyku" d="M30 40q0-9 6-9h3v28h-9z" fill="#9dbcff"/><g class="mk-uyku" fill="none" stroke="#dfe9ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path class="mk-z" d="M20 14h5l-5 6h5"/><path class="mk-z b2" d="M20 14h5l-5 6h5"/><path class="mk-z b3" d="M20 14h5l-5 6h5"/></g>';
  const SHUT = '<path class="mk-uyku" d="M21 33q4 4 8 0M35 33q4 4 8 0" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>';
  // Cay dokulunce: govde kizarir, basindan duman cikar
  const BURN = '<g class="mk-yanik"><path d="M32 15c13 0 19 8 19 20s-6 20-19 20-19-8-19-20 6-20 19-20z" fill="#ff4b3e" opacity=".5"/><g fill="none" stroke="#eef3ff" stroke-width="2.4" stroke-linecap="round"><path class="mk-buhar" d="M24 7q-4-4 0-8"/><path class="mk-buhar b2" d="M32 5q-4-4 0-8"/><path class="mk-buhar" d="M40 7q-4-4 0-8"/></g></g>';
  const PUDDLE = '<svg width="150" height="70" viewBox="0 0 150 70"><g fill="none" stroke="#eef3ff" stroke-width="3" stroke-linecap="round" opacity=".8"><path class="mk-buhar" d="M48 44q-7-8 0-16"/><path class="mk-buhar b2" d="M66 40q-7-8 0-16"/><path class="mk-buhar" d="M84 44q-7-8 0-16"/></g><g fill="#b23a26"><ellipse cx="66" cy="60" rx="60" ry="9"/><circle cx="8" cy="50" r="3"/><circle cx="128" cy="47" r="4"/><circle cx="118" cy="36" r="2.5"/><circle cx="20" cy="39" r="2.5"/></g><ellipse cx="54" cy="57" rx="22" ry="2.5" fill="#e07a5f" opacity=".7"/><g transform="rotate(74 112 50)"><path d="M118 44h5a6 6 0 0 1 0 12h-5" fill="none" stroke="#dfe9ff" stroke-width="4"/><path d="M96 38h24v16q0 8-8 8h-8q-8 0-8-8z" fill="#f4f7fd"/></g></svg>';
  const SMOKE = '<g class="mk-sigara"><path d="M28 46L15 43" stroke="#f4f7fd" stroke-width="2.8" stroke-linecap="round"/><path d="M28 46l-4-.9" stroke="#e0a25a" stroke-width="2.8" stroke-linecap="round"/><circle class="mk-kor" cx="14.5" cy="42.9" r="1.9" fill="#ff7a3c"/><g fill="none" stroke="#dfe9ff" stroke-width="1.5" stroke-linecap="round"><path class="mk-buhar" d="M13 38q-3-4 0-8t0-8"/><path class="mk-buhar b2" d="M11 38q3-4 0-8t0-8"/></g></g>';
  // Halleri gosteren esyalar; body'deki hal_<ad> sinifiyla gorunur. Ayni cizim ustteki logoya da konur (js/mascotlife.js)
  const PROPS = {
    is: '<g class="mk-pc"><path d="M20 49h24l2 10H18z" fill="#14213f" stroke="#dfe9ff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="32" cy="54" r="1.8" fill="#5fe0c0"/><path d="M14 60h36" stroke="#dfe9ff" stroke-width="2.6" stroke-linecap="round"/><circle class="mk-el" cx="20" cy="58.5" r="3.2" fill="#5c8bf0"/><circle class="mk-el b2" cx="44" cy="58.5" r="3.2" fill="#5c8bf0"/></g><path class="mk-ter" d="M47 20q3 4 0 5.5-3-1.5 0-5.500z" fill="#8fd3ff"/>',
    oyun: '<g class="mk-kolu"><path d="M23 47h18c5 0 8 4 9 9 .5 4-4 6-7 3l-2.5-3h-17l-2.5 3c-3 3-7.5 1-7-3 1-5 4-9 9-9z" fill="#f4f7fd" stroke="#14213f" stroke-width="1.6" stroke-linejoin="round"/><path d="M25 49.500v5M22.5 52h5" stroke="#24407f" stroke-width="2" stroke-linecap="round"/><circle class="mk-tus" cx="38" cy="53.5" r="1.7" fill="#ff5a66"/><circle class="mk-tus b2" cx="42" cy="50.5" r="1.7" fill="#3d6fdf"/><circle cx="16.5" cy="53" r="3.6" fill="#5c8bf0"/><circle cx="47.5" cy="53" r="3.6" fill="#5c8bf0"/></g>',
    muzik: '<g fill="#ffd23f" stroke="#ffd23f" stroke-width="1.8" stroke-linecap="round"><g class="mk-nota"><circle cx="6" cy="24" r="2.3"/><path d="M8.2 24v-9l5-1.5" fill="none"/></g><g class="mk-nota b2"><circle cx="54" cy="20" r="2.3"/><path d="M56.2 20v-9" fill="none"/></g><g class="mk-nota b3"><circle cx="58" cy="34" r="2"/><path d="M60 34v-8l3 2" fill="none"/></g></g>',
    doner: '<g class="mk-isir"><g transform="translate(6.5 9.5) rotate(-30 46 46) scale(.92)"><path d="M41 35q1-4 3-2.5 1-2.5 3-.5 2.5-1 3 1.500l1 3H41z" fill="#8a4b2a"/><circle cx="43.5" cy="34.5" r="1.5" fill="#e5483c"/><path d="M47 34q1.5-2.5 3 0" fill="none" stroke="#5fc36b" stroke-width="1.8" stroke-linecap="round"/><path d="M40.5 36.500q5.5-2 11 0V52h-11z" fill="#f0d3a0"/><path d="M42 40l2 1M47 39l2 1.500M44 44l2 .5" stroke="#c99a5b" stroke-width="1.2" stroke-linecap="round"/><path d="M39.8 46l12.4-2V57q0 3-3 3h-6.400q-3 0-3-3z" fill="#f4f7fd"/><path d="M40 50l12-2M40 54.500l12-2" stroke="#e5483c" stroke-width="1.4"/></g><circle cx="51.5" cy="57" r="3.6" fill="#5c8bf0"/></g><g fill="#c99a5b"><circle class="mk-kirinti" cx="38" cy="50" r="1"/><circle class="mk-kirinti b2" cx="35" cy="50" r=".8"/></g>',
    telefon: '<g class="mk-tel"><g transform="rotate(12 9 36)"><rect x="4.5" y="24" width="10" height="21" rx="2.4" fill="#14213f" stroke="#dfe9ff" stroke-width="1.4"/><rect x="6.2" y="27" width="6.6" height="13.5" rx=".8" fill="#5fe0c0"/><circle cx="9.5" cy="42.7" r=".9" fill="#dfe9ff"/></g><circle cx="10" cy="44" r="3.8" fill="#5c8bf0"/></g><g fill="none" stroke="#5fe0c0" stroke-width="1.7" stroke-linecap="round"><path class="mk-dalga" d="M1 30q-2 4 0 8"/><path class="mk-dalga b2" d="M-2.5 28q-3 6 0 12"/></g>',
    hapsir: '<g class="mk-hapsu" fill="#bfe3ff"><circle cx="30" cy="50" r="1.6"/><circle cx="24" cy="54" r="1.3"/><circle cx="37" cy="55" r="1.4"/><circle cx="31" cy="58" r="1"/><circle cx="41" cy="50" r="1.1"/></g>',
  };
  PROPS.dans = PROPS.muzik;
  // Is penceresinde yapilan ise gore elindeki alet; yoksa dizustu (is)
  PROPS.is_ciz = '<rect x="38" y="40" width="22" height="17" rx="1.500" fill="#f4f7fd" stroke="#b98a4e" stroke-width="2"/><path d="M42 58l-2 5M56 58l2 5" stroke="#b98a4e" stroke-width="2" stroke-linecap="round"/><circle cx="45" cy="47" r="2.500" fill="#ffd23f"/><path d="M41 54l6-5 4 3 4-5 3 7z" fill="#3fbf83"/><g class="mk-el"><path d="M28 57l11-6" stroke="#b98a4e" stroke-width="2.200" stroke-linecap="round"/><path d="M39 51l3-1.500" stroke="#e5483c" stroke-width="3.400" stroke-linecap="round"/><circle cx="28" cy="57" r="3.200" fill="#5c8bf0"/></g>';
  PROPS.is_kes = '<rect x="10" y="54" width="44" height="8" rx="2" fill="#3d6fdf" stroke="#14213f" stroke-width="1.200"/><path d="M17 54v8M24 54v8M31 54v8M38 54v8M45 54v8" stroke="#14213f" stroke-width="1"/><g class="mk-el"><path d="M36 58l10-11M46 58L36 47" stroke="#dfe9ff" stroke-width="2.200" stroke-linecap="round"/><circle cx="35" cy="45" r="2.600" fill="none" stroke="#e5483c" stroke-width="2"/><circle cx="47" cy="45" r="2.600" fill="none" stroke="#e5483c" stroke-width="2"/></g>';
  PROPS.is_dinle = '<path d="M18 52h28v10H18z" fill="#f4f7fd" stroke="#14213f" stroke-width="1.200"/><path d="M22 55.500h20M22 58.800h13" stroke="#8fa3cd" stroke-width="1.300" stroke-linecap="round"/><g class="mk-el"><path d="M40 60l7-8" stroke="#ffd23f" stroke-width="2.200" stroke-linecap="round"/><circle cx="47" cy="53" r="3.200" fill="#5c8bf0"/></g><g fill="none" stroke="#5fe0c0" stroke-width="1.800" stroke-linecap="round"><path class="mk-tus" d="M3 27q-4 6 0 12M61 27q4 6 0 12"/></g>';
  PROPS.is_ara = '<g class="mk-el"><circle cx="43" cy="50" r="7.500" fill="#bfe3ff" fill-opacity=".45" stroke="#dfe9ff" stroke-width="2.200"/><path d="M48.500 55.500l6 6" stroke="#b98a4e" stroke-width="3.200" stroke-linecap="round"/><circle cx="54" cy="61" r="3.200" fill="#5c8bf0"/></g>';
  const EV = root.ACMASCOTEVENTS;   // kedi, modem, kurye... (js/mascotevents.js)
  if (EV) Object.assign(PROPS, EV.PROPS);
  // Yalnizca o anki halin esyasi cizilir: gizli duran yuzlerce hareket de islemciyi yoruyordu (olcum: bir cekirdegin yarisi)
  let worn = '';
  const props = (skip) => Object.keys(PROPS).filter((k) => !/^is_/.test(k) && !(skip || []).includes(k)).map((k) => `<g class="mk-p p-${k}">${k === worn ? PROPS[k] : ''}</g>`).join('');
  const FACES = {   // gozlerin yerine gecen cizimler
    kizgin: '<ellipse cx="25" cy="34" rx="3.4" ry="3.8" fill="#fff"/><ellipse cx="39" cy="34" rx="3.4" ry="3.8" fill="#fff"/><circle cx="26" cy="34.500" r="1.700" fill="#7a1420"/><circle cx="38" cy="34.500" r="1.700" fill="#7a1420"/><path d="M19 26.500l10 4.500M45 26.500l-10 4.500" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
    mutlu: '<path d="M21 35q4-7 8 0M35 35q4-7 8 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
    saskin: '<circle cx="25" cy="32" r="5" fill="#fff"/><circle cx="39" cy="32" r="5" fill="#fff"/><circle cx="25" cy="32" r="1.8" fill="#1b2f66"/><circle cx="39" cy="32" r="1.8" fill="#1b2f66"/>',
    donmus: '<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"><path class="mk-spin" d="M25 32a1.2 1.2 0 0 1 2.2.6 2.8 2.8 0 0 1-5 1.2 4.3 4.3 0 0 1 4-5.6 5 5 0 0 1 4 4"/><path class="mk-spin" d="M39 32a1.2 1.2 0 0 1 2.2.6 2.8 2.8 0 0 1-5 1.2 4.3 4.3 0 0 1 4-5.6 5 5 0 0 1 4 4"/></g>',
  };
  const MOUTH = { kizgin: 'M25.5 46.500q6.500-5.500 13 0', saskin: 'M29.5 45a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0', donmus: 'M26 46q2-3 4 0t4 0t4 0', mutlu: 'M26 42q6 8 12 0' };
  // <use> kopyasinin parcalari tek tek oynatilamaz: figur sayfaya acik cizim olarak konur
  function live(px) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', px); s.setAttribute('height', px); s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('class', 'mk play');
    const g = (cls, html, to) => { const x = document.createElementNS(NS, 'g'); x.setAttribute('class', cls); x.innerHTML = html || ''; to.appendChild(x); return x; };   // yalnizca yukaridaki sabit cizimler
    g('mk-alt', PILLOW, s);
    const body = g('mk-body', '', s);
    Array.from(document.getElementById('maskot').childNodes).forEach((n) => body.appendChild(n.cloneNode(true)));
    g('mk-kizar', BURN, body);
    const look = g('mk-look', '', body);   // yuz (gozler + agiz) fareye doner; gozun kendisi kirpma hareketinde oldugu icin ayri grup
    [body.querySelector('.mk-eyes'), body.querySelector('path[d^="M27 44"]')].forEach((n) => look.appendChild(n));
    g('mk-face', '', look); g('mk-shut', SHUT + SMOKE, look); look.querySelector('path[d^="M27 44"]').classList.add('mk-mouth'); g('mk-ust', EXTRA + QUILT + props(), s);
    return s;
  }
  function dress(name, tool) {
    worn = PROPS[name] ? name : '';
    const own = PROPS[name + '_' + tool] ? name + '_' + tool : worn;
    document.querySelectorAll('.mk-p').forEach((x) => {
      const on = !!worn && x.classList.contains('p-' + worn);
      if ((on ? own : '') === (x.dataset.giyen || '') && on === !!x.firstChild) return;
      x.dataset.giyen = on ? own : ''; x.innerHTML = on ? PROPS[own] : '';   // yalnizca yukaridaki sabit cizimler
    });
  }
  function mood(s, name) {
    const eyes = s.querySelector('.mk-eyes'), mouth = s.querySelector('path[d^="M27 44"],path.mk-mouth');
    if (mouth && !mouth.dataset.d) { mouth.dataset.d = mouth.getAttribute('d'); mouth.classList.add('mk-mouth'); }
    s.classList.toggle('sinirli', name === 'kizgin');   // kizarir, tepesinden duman cikar, titrer
    eyes.style.display = name ? 'none' : '';
    s.querySelector('.mk-face').innerHTML = FACES[name] || '';   // yalnizca yukaridaki sabit cizimler
    if (mouth) mouth.setAttribute('d', MOUTH[name] || mouth.dataset.d);
  }
  const SAY_MS = 1300, OFFER_MS = 5000, LETTER_MS = 55;   // uzun laf daha uzun durur
  // Balon figurun yanina konur; figur ekranda degilse balon da gorunmez
  function place(s, b) {
    const r = s.getBoundingClientRect(), above = r.top - b.offsetHeight - 6;
    b.style.visibility = r.width && r.bottom > 0 && r.top < root.innerHeight ? '' : 'hidden';
    b.style.left = clamp(r.left + r.width / 2 - b.offsetWidth / 2, 6, root.innerWidth - b.offsetWidth - 6) + 'px';
    b.style.top = (above < 6 ? r.top + r.height / 2 - b.offsetHeight / 2 : above) + 'px';
    if (above < 6 && s.closest('.bothead')) b.style.top = r.bottom + 6 + 'px';   // sohbet basligindaki adi kapatmasin
    else if (above < 6) b.style.left = clamp(r.right + 6, 6, root.innerWidth - b.offsetWidth - 6) + 'px';   // ustte yer yoksa yanina: sekmeleri kapatmaz
  }
  // go: balona tiklaninca yapilacak is (teklifler)
  function say(s, text, go) {
    document.querySelectorAll('.mk-say').forEach((x) => x.remove());
    const b = document.createElement('div');
    b.className = 'mk-say' + (go ? ' teklif' : ''); b.textContent = T(text);
    if (go) b.addEventListener('click', () => { b.remove(); go(); });
    document.body.appendChild(b);
    place(s, b);
    // sayfa kayinca balon ekranda asili kalmaz, figurle birlikte gider
    const follow = () => {
      if (!b.isConnected) { root.removeEventListener('scroll', follow, true); root.removeEventListener('resize', follow); return; }
      if (s.isConnected) place(s, b);
    };
    root.addEventListener('scroll', follow, true); root.addEventListener('resize', follow);
    const ms = (go ? OFFER_MS : SAY_MS) + b.textContent.length * LETTER_MS;
    setTimeout(() => { b.remove(); follow(); }, ms);
    return ms;
  }
  const POKE = ['Gıdıklandım!', 'Buradayım!', 'Hop!', 'Efendim?', 'Dokunma, iş yapıyorum!', 'Tamam tamam, duydum!', 'Bir daha dürtsene!', 'Kulaklığım kaydı!'];
  const DIZZY = ['Başım döndü!', 'Yavaş, midem bulandı!', 'Dünya mı dönüyor, ben mi?', 'Dur, çayım dökülecek!'], THROWN = ['Uçuyorum!', 'Tut beni!', 'Yere bakma, yere bakma!', 'Yumuşak iniş lütfen!'], LANDED = ['Bir daha yapalım!', 'Ayaklarım yere bastı!', 'Güzel atıştı!', 'Oh, evim evim!'];
  const SPILT = ['Ah, aman, yandım!', 'Çayım! Güzelim çayım!', 'Yandım, su getirin!', 'O daha yeni demlenmişti!', 'Haşlandım resmen!', 'Bunu kim temizleyecek şimdi?'], AFTER = ['Yeni çay senden artık.', 'Bir daha elimde çay varken yapma!', 'Oh, biraz serinledim.', 'Olan çaya oldu...'];
  const ASLEEP = ['Ah, sonunda geldin!', 'Ama ne güzel uyuyordum!', 'Ne oluyor, deprem mi?', 'Beş dakika daha!', 'İnsan bir seslenir önce!', 'Tam rüyanın en güzel yeriydi!', 'Kalktım kalktım, sallama!'], TEA_HELD = ['Dikkat, elimde çay var!', 'Yavaş, dökülecek!', 'Çayımı bitirseydim bari!'];
  const bags = {};
  // Torba: listedeki butun laflar soylenmeden hicbiri tekrar etmez
  function pick(list) {
    const key = list[0], old = bags[key] || { left: [], last: null };
    let left = old.left.length ? old.left : list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (left.length > 1 && left[left.length - 1] === old.last) left = [old.last, ...left.slice(0, -1)];   // torba yenilenince son laf ust uste gelmesin
    const last = left[left.length - 1];
    bags[key] = { left: left.slice(0, -1), last };
    return last;
  }
  let held = false;

  function attach(s, size) {
    s.addEventListener('mousedown', (e) => {
      if (e.button || held) return;
      e.preventDefault(); root.getSelection().removeAllRanges();
      const r = s.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, turns = [];
      const was = document.body.classList, asleep = was.contains('uykuda');
      let tea = was.contains('molada'), fly = null, x = r.left, y = r.top, a = 0, va = 0, px = e.clientX, py = e.clientY, vx = 0, vy = 0, lastV = 0, dir = 0, last = 0, on = true, dizzy = false, burnt = false, raf = 0;
      held = true;
      const paint = (sx, sy) => { fly.style.transform = `translate(${x}px,${y}px) rotate(${a}deg) scale(${sx || 1},${sy || 1})`; };
      const lift = () => {
        fly = live(size); fly.classList.add('fly'); document.body.appendChild(fly);
        fly.style.transformOrigin = `${dx}px ${dy}px`; s.style.visibility = 'hidden';
        if (tea) fly.classList.add('cayli');
        wake();
        if (asleep || tea) say(fly, pick(asleep ? ASLEEP : TEA_HELD));
        mood(fly, 'saskin'); paint(); last = 0; raf = requestAnimationFrame(tick);
      };
      function tick(now) {
        const dt = last ? Math.min(0.032, (now - last) / 1000) : 0.016; last = now;
        if (!on) return;
        const nx = px - dx, ny = py - dy;
        vx = vx * 0.6 + (nx - x) / dt * 0.4; vy = vy * 0.6 + (ny - y) / dt * 0.4;
        const w = swing(a, va, (vx - lastV) * 0.5 + vx * 0.35, dt); a = w.a; va = w.va; lastV = vx;
        x = nx; y = ny; paint();
        if (!dizzy && shaken(turns, now)) { dizzy = true; mood(fly, 'donmus'); say(fly, pick(DIZZY)); }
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
        if (!fly) { held = false; if (asleep) { wake(); cheer(s, pick(ASLEEP)); } else poke(s); return; }
        toss();
      };
      function toss() {
        const box = { w: root.innerWidth, h: root.innerHeight, size };
        let st = { x: clamp(x, 0, box.w - size), y, vx: clamp(vx, -2200, 2200), vy: clamp(vy, -2200, 1800), a, va: va + vx * 0.15 }, t0 = 0, squash = 0, slow = 0;
        last = 0; fly.style.transformOrigin = '50% 100%';
        if (!dizzy && !tea && Math.hypot(st.vx, st.vy) > THROW_MIN) say(fly, pick(THROWN));
        const loop = (now) => {
          if (!t0) t0 = now;
          const dt = last ? Math.min(0.032, (now - last) / 1000) : 0.016; last = now;
          st = step(st, dt, box); squash = Math.max(squash * 0.8, Math.min(0.32, st.hit / 4200));
          if (tea && st.hit) { tea = false; burnt = true; spill(st.x + size / 2, box.h); fly.classList.remove('cayli'); fly.classList.add('yanik'); mood(fly, 'saskin'); say(fly, pick(SPILT)); }
          ({ x, y, a } = st); paint(1 + squash, 1 - squash);
          if (burnt && !slow) slow = now + BURN_SHOW;   // dokuldugu gorulsun, hemen kalkmasin
          if (now < slow) return requestAnimationFrame(loop);
          if ((now - t0) / 1000 < FLY_MAX && (Math.abs(st.vx) > 25 || Math.abs(st.vy) > 0 || y < box.h - size)) requestAnimationFrame(loop);
          else home();
        };
        requestAnimationFrame(loop);
      }
      function home() {   // yerine zipla
        const there = s.isConnected && s.getBoundingClientRect(), done = () => { fly.remove(); s.style.visibility = ''; held = false; if (s.isConnected) { mood(s, dizzy ? 'donmus' : burnt ? 'saskin' : 'mutlu'); s.classList.add('land'); if (burnt) { s.classList.add('yanik'); say(s, pick(AFTER)); setTimeout(() => s.classList.remove('yanik'), BURN_MS); } else if (!dizzy && Math.random() < 0.6) say(s, pick(LANDED)); setTimeout(() => { mood(s, ''); s.classList.remove('land'); }, dizzy || burnt ? DIZZY_MS : MOOD_MS); } };
        if (!there || !there.width) return done();
        if (!dizzy && !burnt) mood(fly, 'mutlu');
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
  const wake = () => { if (root.ACLIFE) root.ACLIFE.wake(); };
  function spill(x, floor) {
    const p = document.createElement('div');
    p.className = 'mk-dokuldu'; p.innerHTML = PUDDLE;   // sabit cizim
    p.style.left = clamp(x - 75, 0, Math.max(0, root.innerWidth - 150)) + 'px'; p.style.top = floor - 70 + 'px';
    document.body.appendChild(p); setTimeout(() => p.remove(), PUDDLE_MS);
  }
  // Ust uste hizli tiklanirsa titrer ve sitem eder
  const TAPS = 5, TAPS_MS = 2500, SHIVER_MS = 750;
  let taps = [];
  function poked(s) {
    const t = root.performance.now();
    taps = taps.concat(t).slice(-TAPS);
    if (!EV || !EV.burst(taps, t, TAPS, TAPS_MS)) return pick(POKE);
    taps = [];
    s.classList.add('sars'); setTimeout(() => s.classList.remove('sars'), SHIVER_MS);
    return pick(EV.SAY.hizli);
  }
  function poke(s) { cheer(s, poked(s)); }
  // Olaylarda butun figurlerin yuzu birlikte degisir ('': olagan yuz)
  function face(name) { document.querySelectorAll('svg.mk.play:not(.fly)').forEach((s) => mood(s, name)); }
  function cheer(s, text) {
    mood(s, 'mutlu'); s.classList.remove('hop'); s.getBoundingClientRect(); s.classList.add('hop');
    setTimeout(() => { mood(s, ''); s.classList.remove('hop'); }, MOOD_MS);
    return say(s, text);
  }
  // Yuz fareyi izler: ekran karesi basina en cok bir hesap. far: tam donus icin gereken uzaklik (px)
  const LOOK_FAR = 160, LOGO_X = 13, LOGO_Y = 8, LOGO_REST = 4000;
  function gaze(r, x, y, mx, my) {
    const dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / LOOK_FAR);
    return `translate(${(dx / d * k * mx).toFixed(2)} ${(dy / d * k * my).toFixed(2)})`;
  }
  let look = 0, at = null, rest = 0;
  document.addEventListener('mousemove', (e) => {
    at = e;
    if (look || calm.matches) return;
    look = requestAnimationFrame(() => {
      look = 0;
      document.querySelectorAll('svg.mk.play:not(.fly)').forEach((s) => { const r = s.getBoundingClientRect(); if (r.width) s.querySelector('.mk-look').setAttribute('transform', gaze(r, at.clientX, at.clientY, LOOK_X, LOOK_Y)); });
      const logo = document.querySelector('h1 svg.logo'), face = logo && logo.querySelector('.lg-yuz');
      if (!face) return;
      logo.classList.add('bakiyor'); face.setAttribute('transform', gaze(logo.getBoundingClientRect(), at.clientX, at.clientY, LOGO_X, LOGO_Y));
      clearTimeout(rest); rest = setTimeout(() => { logo.classList.remove('bakiyor'); face.removeAttribute('transform'); }, LOGO_REST);
    });
  }, { passive: true });
  root.ACMASCOT = { props, dress, cheer, say, pick, poked, face, make(px) { const s = live(px); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Chat Coliez'); attach(s, px); return s; } };
})(typeof window !== 'undefined' ? window : globalThis);
