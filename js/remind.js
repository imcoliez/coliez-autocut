// Hatirlatma: kesim ya da "Hepsini yap" bitince, bu videonun Shorts'u ya da kapagi yoksa render almadan once hatirlatir.
// Durum ayrica saklanmaz: videonun cikti klasorune bakilir, yapilan sey kendiliginden dusulur.
(function (root) {
  'use strict';
  // files: {shorts: [adlar], covers: [adlar]}, drafts: secilmeyi bekleyen kapak var mi -> gosterilecek metin ve dugmeler | null
  function plan(files, drafts) {
    const noShorts = !(files.shorts || []).some((f) => /\.mp4$/i.test(f) && !/\.tmp\.mp4$/i.test(f));
    const noCover = !(files.covers || []).some((f) => /^kapak_\d+\.(png|jpe?g)$/i.test(f));
    if (!noShorts && !noCover) return null;
    const text = noShorts && noCover && !drafts ? 'Render almadan önce: bu videodan Shorts çıkarmadın ve kapak yapmadın. Yapmak ister misin?'
      : noCover && drafts ? (noShorts ? 'Render almadan önce: kapaklar hazır ama seçip kaydetmedin, Shorts da çıkarmadın.' : 'Render almadan önce: kapaklar hazır ama seçip kaydetmedin.')
        : noShorts ? 'Render almadan önce: bu videodan Shorts çıkarmadın. Yapmak ister misin?' : 'Render almadan önce: bu videonun kapağını yapmadın. Yapmak ister misin?';
    return { text, shorts: noShorts, cover: noCover, pick: noCover && !!drafts };
  }
  const api = { plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  const A = root.ACF;
  if (!A || typeof document === 'undefined') return;
  const fs = require('fs'), path = require('path'), { $, T } = A;
  let shown = null;   // {name, source}

  const list = (dir) => { try { return fs.readdirSync(dir); } catch (e) { return []; } };
  function state() {
    const base = shown && A.videoFound(shown.name, shown.source);
    return plan({ shorts: base ? list(path.join(base, 'Shorts')) : [], covers: base ? list(path.join(base, 'Kapak')) : [] }, !!(root.ACTHUMB && root.ACTHUMB.waiting && root.ACTHUMB.waiting(shown && shown.name)));
  }
  function hide() { shown = null; $('remind').style.display = 'none'; }
  function button(text, fn, cls) {
    const b = document.createElement('button');
    b.className = cls || 'sec'; b.textContent = T(text); b.onclick = fn;
    return b;
  }
  function open(sub, start) {
    document.querySelector('.tab[data-tab=shorts]').click();
    const seg = document.querySelector(`#sh_seg [data-sub=${sub}]`);
    if (seg) seg.click();
    if (start) $(start).click();
  }
  function draw(sure) {
    const p = shown && state();
    if (!p) return hide();
    const row = $('remind_btns');
    row.textContent = '';
    $('remind_text').textContent = T(sure ? 'Emin misin? Video bunlar olmadan render alınacak.' : p.text);
    if (sure) {
      row.appendChild(button('Evet, böyle kalsın', hide));
      row.appendChild(button('Vazgeç', () => draw(false)));
    } else {
      if (p.shorts) row.appendChild(button('Shorts çıkar', () => { if (!A.isBusy()) open('tl_vir', 'vr_auto'); }, ''));
      if (p.cover) row.appendChild(button(p.pick ? 'Kapağı seç' : 'Kapak yap', () => { if (!A.isBusy()) open('tl_th', p.pick ? null : 'th_go'); }, ''));
      row.appendChild(button('Geç', () => draw(true)));
    }
    $('remind').style.display = '';
  }
  // Kesim / "Hepsini yap" bitti: acik sequence'in videosuna bakilir
  async function check() {
    try {
      const name = JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name || '';
      // cikti klasoru dinlenen kaynagin adiyla acilir; ayri mikrofon A2 / A3'te olabilir
      const sources = [];
      for (let t = 0; t < 4; t++) {
        try { for (const c of JSON.parse(String(await A.evalJSX(`toolTrackClips("a",${t})`))).clips || []) if (c.media && !sources.includes(c.media)) sources.push(c.media); } catch (e) { break; }
      }
      if (!name || !sources.length) return;
      shown = { name, source: sources.find((s) => A.videoFound(name, s)) || sources[0] };
      draw(false);
    } catch (e) { /* sequence yok: hatirlatacak bir sey de yok */ }
  }
  root.ACREMIND = { check, refresh: () => { if (shown) draw(false); } };
})(typeof window !== 'undefined' ? window : this);
