/* Sag tik menusu: tarayicinin "Geri / Yazdir / Sayfa kaynagi" menusu yerine panelin kendi menusu.
   Neyin ustune basildiysa ona uygun secenekler cikar; ok tuslari, Enter ve Esc ile de kullanilir. */
/* global window, document, module */
(function (root) {
  'use strict';
  const EDGE = 6;
  // Menu imlecin yaninda acilir ama pencereden tasmaz
  const place = (x, y, w, h, W, H) => ({ x: Math.max(EDGE, x + w + EDGE > W ? Math.min(x, W) - w : x), y: Math.max(EDGE, y + h + EDGE > H ? H - h - EDGE : y) });
  const api = { place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF) return;

  const { T, copyText, log } = root.ACF, $ = (id) => document.getElementById(id);
  const TEXT = /^(?:text|search|url|number|)$/;
  let menu = null, before = null;
  function close(back) { if (!menu) return; menu.remove(); menu = null; if (back && before && before.isConnected) before.focus(); }

  function editItems(box) {
    const has = box.selectionStart !== box.selectionEnd || box.type === 'number', locked = box.readOnly || box.disabled;
    const run = (cmd) => () => { box.focus(); document.execCommand(cmd); };
    return [
      { t: 'Kes', off: !has || locked, f: run('cut') }, { t: 'Kopyala', off: !has, f: run('copy') },
      { t: 'Yapıştır', off: locked, f: () => paste(box) }, { t: 'Tümünü seç', off: !box.value, f: () => { box.focus(); box.select(); } },
    ];
  }
  async function paste(box) {
    box.focus();
    try { if (document.execCommand('paste')) return; } catch (e) { /* asagidaki yol */ }
    try { document.execCommand('insertText', false, await root.navigator.clipboard.readText()); } catch (e) { log('ℹ ' + T('Yapıştırmak için Ctrl+V kullan.')); }
  }
  function coverItems(cv) {
    const short = !!cv.closest('[data-pane="shorts"]') && !!$('vr_cthumbs') && $('vr_cthumbs').contains(cv), ids = short ? ['vr_credraw', 'vr_cundo'] : ['th_redraw', 'th_undo'];
    const tick = cv.parentElement && cv.parentElement.querySelector('.thtick input'), press = (id) => () => { cv.click(); $(id).click(); };
    return [
      { t: 'Bu kapağı düzenle', f: () => cv.click() },
      tick && { t: tick.checked ? 'Seçimi kaldır' : 'Kaydetmek için seç', f: () => tick.click() },
      $(ids[0]) && { t: 'Yeniden çiz', f: press(ids[0]) }, $(ids[1]) && { t: 'Resmi geri al', f: press(ids[1]) },
    ];
  }
  function itemsFor(target) {
    const box = target.closest('input,textarea'), picked = String(root.getSelection() || '').trim(), cover = target.closest('canvas.thumb');
    if (box && (box.tagName === 'TEXTAREA' || TEXT.test(box.type))) return editItems(box);
    const own = root.ACBOT && root.ACBOT.rightClick ? root.ACBOT.rightClick(target) : [];
    const list = [picked && { t: 'Seçili yazıyı kopyala', f: () => copyText(picked) }].concat(own, cover ? coverItems(cover) : []).filter(Boolean);
    if (list.length) return list;
    const busy = root.ACF.isBusy();
    return [
      { t: 'Chat Coliez\'i aç', off: !root.ACBOT || $('bot').style.display !== 'none', f: () => root.ACBOT.show(true) },
      { t: 'Kaydı kopyala', off: !$('copylog'), f: () => $('copylog').click() },
      { t: 'Paneli yenile', off: busy, f: () => root.location.reload() },
    ];
  }
  // Resimli satir: solda resim, ustte ad, altta kucuk bilgi (kanal listesi)
  function rich(b, it) {
    const t = document.createElement('span'), n = document.createElement('b'), s = document.createElement('small');
    n.textContent = b.textContent; s.textContent = it.sub || ''; t.append(n, s); b.textContent = '';
    b.append(it.pic, t);
    if (it.on) { const k = document.createElement('i'); k.textContent = T('Etkin'); b.appendChild(k); }
  }
  function open(x, y, items) {
    close();
    before = document.activeElement;
    menu = document.createElement('div');
    menu.className = 'ctx'; menu.setAttribute('role', 'menu');
    items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = it.raw ? it.t : T(it.t);
      if (it.pic) rich(b, it); b.disabled = !!it.off; b.className = it.del ? 'del' : it.pic ? 'rich' + (it.on ? ' on' : '') : ''; b.setAttribute('role', 'menuitem');
      b.onmousedown = (e) => e.preventDefault();   // yazi kutusundaki secim kaybolmaz
      b.onclick = () => { close(); it.f(); };
      menu.appendChild(b);
    });
    document.body.appendChild(menu);
    const p = place(x, y, menu.offsetWidth, menu.offsetHeight, root.innerWidth, root.innerHeight);
    menu.style.left = p.x + 'px'; menu.style.top = p.y + 'px';
  }
  root.ACCTX = { open };
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (menu && menu.contains(e.target)) return;
    const r = e.target.getBoundingClientRect(), key = !e.clientX && !e.clientY;   // klavyedeki menu tusu
    open(key ? r.left + 10 : e.clientX, key ? r.bottom : e.clientY, itemsFor(e.target));
  });
  document.addEventListener('mousedown', (e) => { if (menu && !menu.contains(e.target)) close(); }, true);
  document.addEventListener('wheel', () => close(), { capture: true, passive: true });
  document.addEventListener('keydown', (e) => {
    if (!menu) return;
    const all = Array.from(menu.querySelectorAll('button:not(:disabled)')), at = all.indexOf(document.activeElement);
    if (e.key === 'Escape') close(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') all[(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + all.length) % all.length].focus();
    else if (e.key !== 'Enter' && e.key !== ' ') return;
    else if (at < 0) return close();
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  root.addEventListener('blur', () => close());
  root.addEventListener('resize', () => close());
})(typeof window !== 'undefined' ? window : globalThis);
