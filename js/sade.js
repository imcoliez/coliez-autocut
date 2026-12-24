// Coliez Studio - SADE GORUNUM: Altyazi | Sansur gecisi ve kaydin gerektiginde acilmasi. Ayarlarin kendisine dokunmaz.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), KEY = 'coliez_subs_sub';
  const seg = $('subs_seg');
  if (!seg) return;
  const panes = { sub: $('pane_sub'), cens: $('pane_cens') }, btns = [...seg.querySelectorAll('button')];
  function show(k) {
    const on = panes[k] ? k : 'sub';
    for (const n of Object.keys(panes)) panes[n].classList.toggle('gizli', n !== on);
    btns.forEach((b) => b.classList.toggle('on', b.dataset.sub === on));
    try { localStorage.setItem(KEY, on); } catch (e) { /* hatirlanmaz */ }
  }
  btns.forEach((b) => b.addEventListener('click', () => show(b.dataset.sub)));
  let last = 'sub';
  try { last = localStorage.getItem(KEY) || 'sub'; } catch (e) { /* ilk hali */ }
  show(last);
  // alttaki son durum yazisina basinca kayit katlanmis olsa da acilir
  if ($('toast') && $('logdet')) $('toast').addEventListener('click', () => { $('logdet').open = true; $('logdet').scrollIntoView(); });
})();
