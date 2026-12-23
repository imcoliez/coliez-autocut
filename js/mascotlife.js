/* Figurun gunluk hayati: calisir, ara sira cay molasi verir ya da gerinir, uzun sure dokunulmazsa uyur, fareyi gorunce uyanir.
   Panelde bir is surerken mola da uyku da yoktur. Karar (mode) ayri: tests/mascotlife.test.js */
/* global window, document, module */
(function (root) {
  'use strict';
  const SLEEP_MS = 180000, WARN_MS = 140000, BREAK_EVERY = 100000, TEA_MS = 10000, STRETCH_MS = 2400, TICK_MS = 1000;
  // idle: son dokunustan beri; since: son moladan beri (ms). Molalar sirayla: cay, gerinme
  function mode(idle, since, count, busy) {
    if (busy) return '';
    if (idle >= SLEEP_MS) return 'uykuda';
    const tea = count % 2 === 0, len = tea ? TEA_MS : STRETCH_MS;
    return since >= BREAK_EVERY && since < BREAK_EVERY + len ? (tea ? 'molada' : 'gerinme') : '';
  }
  const over = (since, count) => since >= BREAK_EVERY + (count % 2 === 0 ? TEA_MS : STRETCH_MS);
  const api = { mode, over, SLEEP_MS, BREAK_EVERY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF) return;

  const { isBusy } = root.ACF, SAY = {
    molada: ['Çay almaya gidiyorum, sen de ister misin?', 'Bir çay molası, hemen dönüyorum!', 'Çay demlenmiş, kaçmaz bu!', 'İki yudum alıp geliyorum.', 'Çaysız kurgu olmaz!'],
    gerinme: ['Oh, belim açıldı!', 'Biraz esneyeyim.', 'Sen de bir gerin, iyi gelir.', 'Kollar yukarı!'],
    uyari: ['Bak uyuyacağım, gel artık!', 'Orada mısın? Gözlerim kapanıyor.', 'Bir şey yapmazsak uyurum ben.', 'Esniyorum, haberin olsun.', 'Beni unuttun galiba?'],
    uykuda: ['Ben biraz kestiriyorum.', 'İyi uykular bana.', 'Beş dakika, söz.'],
    woke: ['Uyumuyordum ki!', 'Geri döndün!', 'Gözlerimi dinlendiriyordum!', 'Rüyamda abone yağıyordu!', 'Nerede kalmıştık?', 'Günaydın, hazırım!'],
    busy: ['İş bende, sen keyfine bak.', 'Harıl harıl çalışıyorum!', 'Az kaldı, elim hızlıdır.', 'Bu iş bitsin, çay benden.'],
  }, TALK_EVERY = 90000;
  const now = () => root.performance.now();
  let warned = false, spoke = now(), touched = now(), rested = now(), count = 0, was = '', logo = null, held = false;
  // Ust logo sayfaya acik cizim olarak konur: resim (img) olarak kalirsa cay ve uyku parcalari acilip kapanamaz
  function liveLogo() {
    const img = document.querySelector('h1 img.logo'), text = root.require('fs').readFileSync(root.ACF.extDir() + '/img/logo.svg', 'utf8');
    const svg = new root.DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    if (svg.nodeName !== 'svg') return;
    svg.setAttribute('class', 'logo'); svg.setAttribute('aria-hidden', 'true');
    img.replaceWith(document.importNode(svg, true)); logo = true;
    const live = document.querySelector('h1 svg.logo');
    live.addEventListener('click', () => root.ACMASCOT.say(live, root.ACMASCOT.poked()));
  }
  try { liveLogo(); } catch (e) { root.ACF.log('ℹ logo: ' + e.message); }   // olmazsa resim olarak kalir
  // Laf, gorunen buyuk figurun ustunde; yoksa ustteki logonun altinda cikar
  function talk(kind) {
    const M = root.ACMASCOT, big = Array.from(document.querySelectorAll('svg.mk.play')).filter((x) => x.getBoundingClientRect().width > 40)[0], s = big || document.querySelector('h1 .logo');
    if (!M || !s) return;
    spoke = now();
    if (kind === 'woke' && big) M.cheer(big, M.pick(SAY.woke)); else M.say(s, M.pick(SAY[kind]));
  }
  function show(next) {
    if (next === was) return;
    if (next) talk(next);
    if (was) document.body.classList.remove(was);
    if (next) document.body.classList.add(next);
    was = next;
  }
  function tick() {
    const t = now(), busy = isBusy() || (root.ACBOT && root.ACBOT.running && root.ACBOT.running());
    if (busy) { touched = rested = t; if (t - spoke > TALK_EVERY) talk('busy'); }
    if (!warned && t - touched > WARN_MS && !was) { warned = true; talk('uyari'); }
    if (held) return;
    if (over(t - rested, count)) { rested = t; count++; }
    show(mode(t - touched, t - rested, count, busy));
  }
  function touch() {
    touched = now(); held = warned = false;
    if (was !== 'uykuda') return;
    rested = touched; show('');
    talk('woke');
  }
  ['mousemove', 'mousedown', 'keydown', 'wheel'].forEach((k) => document.addEventListener(k, touch, { capture: true, passive: true }));
  setInterval(() => { if (!document.hidden) tick(); }, TICK_MS);
  root.ACLIFE = { set(x) { held = true; show(x); }, hasLogo: () => !!logo };
})(typeof window !== 'undefined' ? window : globalThis);
