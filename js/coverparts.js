// Kapaktaki her yazinin (1. satir, 2. satir, bolum numarasi) ve logonun tek tek ayari: boy, egim, tarz / renk, yer.
// d.parts = {'0': {s, tilt, fx, col, x, y}, '1': {...}, no: {..., t}, logo: {s}}; bos parca kapagin genel ayarini kullanir.
(function (root) {
  'use strict';
  const KEYS = ['0', '1', 'no', 'logo'], S_MIN = 0.4, S_MAX = 2.5, TILT_MAX = 30, MOVE_MAX = 2000;
  const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
  const one = (p) => ({ s: num(p.s, 1, S_MIN, S_MAX), tilt: num(p.tilt, 0, -TILT_MAX, TILT_MAX), fx: /^[a-z]{1,16}$/.test(p.fx) ? p.fx : '', col: /^#[0-9a-f]{6}$/i.test(p.col) ? p.col : '',
    x: num(p.x, 0, -MOVE_MAX, MOVE_MAX), y: num(p.y, 0, -MOVE_MAX, MOVE_MAX), t: typeof p.t === 'string' ? p.t.slice(0, 20) : '' });
  // Kayittan / kapaktan gelen bilgi denetlenir; bilinmeyen anahtar atilir
  function read(parts) {
    const out = {};
    for (const k of KEYS) if (parts && typeof parts === 'object' && parts[k] && typeof parts[k] === 'object') out[k] = one(parts[k]);
    return out;
  }
  const get = (d, k) => one((d.parts && d.parts[k]) || {});
  const set = (d, k, change) => { d.parts = Object.assign({}, d.parts, { [k]: Object.assign(get(d, k), change) }); };
  const clear = (d, k) => { d.parts = Object.assign({}, d.parts); delete d.parts[k]; };
  // Yerler sifirlanir, boy ve renk kalir
  const unmove = (d) => { for (const k of ['0', '1']) if (d.parts && d.parts[k]) set(d, k, { x: 0, y: 0 }); };
  const inBox = (q, x, y) => !!q && x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h;
  // Tiklanan satir (en ustteki once); rows: [{slot, x, y, w, h}]
  const rowAt = (rows, x, y) => { const r = (rows || []).filter((q) => inBox(q, x, y)).pop(); return r ? String(r.slot) : ''; };
  const api = { read, get, set, clear, unmove, rowAt, KEYS };
  root.ACCOVERPARTS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  const T = (x) => (root.ACI18N && root.ACI18N.t ? root.ACI18N.t(x) : x);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  // Duzenleyicinin "hangi yazi" satiri. h: {cur, redraw, save, tall}
  api.ui = function (box, h, FXS) {
    let part = 'all', timer = null, waits = null;
    const names = [['all', 'Hepsi'], ['0', '1. satır'], ['1', '2. satır']].concat(h.tall ? [] : [['no', 'Numara']], [['logo', 'Logo']]);
    const seg = el('div', 'seg partseg'), body = el('div', 'partbody'), chips = {};
    const hint = el('div', 'hint', T('Bir yazıyı seç: boyunu, rengini, eğimini ve yerini yalnızca onun için değiştir. Kapakta sürükleyince yalnızca o oynar.'));
    names.forEach(([k, t]) => { const b = el('button', '', T(t)); b.type = 'button'; b.onclick = () => pick(k); chips[k] = b; seg.appendChild(b); });
    const row = (label, ...e) => { const r = el('div', 'row'); r.append(el('label', '', T(label)), ...e); body.appendChild(r); return r; };
    const range = (lo, hi, step) => { const i = el('input'); i.type = 'range'; i.min = lo; i.max = hi; i.step = step; return i; };
    const text = el('input'); text.type = 'text'; text.maxLength = 20; text.placeholder = T('boş = kendi numarası');
    const size = range(40, 250, 5), sizeV = el('span', 'val'), tilt = range(-TILT_MAX, TILT_MAX, 1), tiltV = el('span', 'val'), fx = el('select'), col = el('input', 'col');
    col.type = 'color';
    [['', 'Kapakla aynı']].concat(FXS, [['renk', 'Kendi rengim']]).forEach(([v, t]) => { const o = el('option', '', T(t)); o.value = v; fx.appendChild(o); });
    const rText = row('Numara yazısı', text), rSize = row('Boyut', size, sizeV), rTilt = row('Eğim', tilt, tiltV), rFx = row('Yazı tarzı', fx, col), off = el('button', 'sec', T('Bu parçayı sıfırla'));
    off.type = 'button';
    const m = el('div', 'mini'); m.appendChild(off); body.appendChild(m);
    box.append(el('div', 'partttl', T('Hangi yazıyı düzenliyorsun?')), seg, hint, body);
    const later = (d) => { clearTimeout(timer); if (waits && waits !== d) h.save(waits); waits = d; timer = setTimeout(() => { waits = null; h.save(d); }, 500); };   // baska kapaga gecilince oncekinin kaydi kaybolmaz
    const put = (change) => { const d = h.cur(); if (!d || part === 'all') return; set(d, part, change); h.redraw(d); later(d); show(); };
    text.oninput = () => put({ t: text.value });
    size.oninput = () => put({ s: size.value / 100 });
    tilt.oninput = () => put({ tilt: +tilt.value });
    fx.onchange = () => put(fx.value === 'renk' ? { col: col.value, fx: '' } : { fx: fx.value, col: '' });
    col.oninput = () => put({ col: col.value, fx: '' });
    off.onclick = () => { const d = h.cur(); if (!d || part === 'all') return; clear(d, part); if (part === 'logo') d.lOff = { x: 0, y: 0 }; if (part === 'no') d.eOff = { x: 0, y: 0 }; h.redraw(d); later(d); show(); };
    function show() {
      const d = h.cur();
      if (!d) return;
      const v = get(d, part);
      for (const k in chips) chips[k].classList.toggle('on', k === part);
      body.style.display = part === 'all' ? 'none' : '';
      hint.style.display = part === 'all' ? '' : 'none';
      rText.style.display = part === 'no' ? '' : 'none';
      rTilt.style.display = rFx.style.display = part === 'logo' ? 'none' : '';
      if (document.activeElement !== text) text.value = v.t;
      size.value = Math.round(v.s * 100); sizeV.textContent = size.value + '%';
      tilt.value = v.tilt; tiltV.textContent = v.tilt + '°';
      fx.value = v.col ? 'renk' : v.fx; col.style.display = v.col ? '' : 'none'; if (v.col) col.value = v.col;
      rSize.style.display = '';
    }
    function pick(k) { part = chips[k] ? k : 'all'; show(); }
    // Kapaga basilinca: satir secili moddaysa basilan satira gecer. Donus: tek basina suruklenecek satir | ''
    const grab = (d, x, y) => { const r = part === 'all' ? '' : rowAt(d.rBoxes, x, y); if (r) pick(r); return r; };
    show();
    return { show, pick, grab };
  };
})(typeof window !== 'undefined' ? window : this);
