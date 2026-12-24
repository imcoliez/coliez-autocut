// Coliez Studio - cizgi simgeler: sekmeler, ana sayfa adimlari, kisayol kutulari ve arac basliklari.
// Yalnizca sus: simge yuklenmezse yazilar ve dugmeler aynen calisir.
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  // 24x24, yalnizca cizgi; her deger bir path
  const P = {
    home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
    cut: 'M8.5 8.5L20 19M8.5 15.5L20 5M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    subs: 'M3 6h18v12H3zM7 12h4M14 12h3M7 15h2M12 15h5',
    shorts: 'M7 3h10v18H7zM10.5 9.5v5l4-2.5z',
    pub: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5',
    chan: 'M4 20V11M10 20V5M16 20v-7M21 20H3',
    tools: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
    set: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10.2 5.6L10.5 3.1L13.5 3.1L13.8 5.6L15.3 6.3L17.2 4.7L19.3 6.8L17.7 8.7L18.4 10.2L20.9 10.5L20.9 13.5L18.4 13.8L17.7 15.3L19.3 17.2L17.2 19.3L15.3 17.7L13.8 18.4L13.5 20.9L10.5 20.9L10.2 18.4L8.7 17.7L6.8 19.3L4.7 17.2L6.3 15.3L5.6 13.8L3.1 13.5L3.1 10.5L5.6 10.2L6.3 8.7L4.7 6.8L6.8 4.7L8.7 6.3z',
    mute: 'M4 9.5v5h4l5 4v-13l-5 4zM17 10l4 4M21 10l-4 4',
    mic: 'M12 15a3 3 0 0 0 3-3V7a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM6 11.5a6 6 0 0 0 12 0M12 17.5V21M9 21h6',
    zoom: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20M10.5 8v5M8 10.5h5',
    fade: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 4v16M15 6v12M18 8.5v7',
    film: 'M3 5h18v14H3zM8 5v14M16 5v14M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5',
    bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
    file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
    image: 'M3 5h18v14H3zM8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM4 18l5-5 3 3 4-5 5 6',
    text: 'M4 6h16M4 11h16M4 16h10',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
    repeat: 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3',
    camera: 'M3 7h12v10H3zM15 11l6-3v8l-6-3z',
    swap: 'M3 6h8v12H3zM13 6h8v12h-8zM9 12h6',
    game: 'M7.5 7h9a5 5 0 0 1 5 5.5c0 2.5-.8 5-2.8 5-1.600 0-2.200-2-3.700-2h-6c-1.500 0-2.100 2-3.700 2-2 0-2.800-2.500-2.800-5A5 5 0 0 1 7.500 7zM8.500 10v3.500M6.800 11.700h3.500M15 11h.5M17.500 12.800h.5',
    folder: 'M3 6h6l2 2h10v11H3z'
  };
  const AT = [
    ['.stepx', { all_cut: 'cut', all_cens: 'mute', all_zoom: 'zoom', all_fade: 'fade', all_teaser: 'film', all_calls: 'bell', all_srt: 'file', all_tlsubs: 'subs', all_shorts: 'shorts', all_thumb: 'image', all_meta: 'text' }],
    ['details.tool', { box_1: 'text', box_2: 'bell', tl_ch: 'list', tl_rep: 'repeat', tl_zoom: 'zoom', tl_sh: 'shorts', tl_cam: 'camera', tl_tr: 'swap', tl_edge: 'fade', tl_lib: 'folder', tl_tts: 'mic' }]
  ];

  function icon(name, cls) {
    const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', P[name]); s.appendChild(p);
    return s;
  }
  const chip = (name) => { const c = document.createElement('span'); c.className = 'chip'; c.appendChild(icon(name)); return c; };

  document.querySelectorAll('.tab[data-tab]').forEach((b) => { if (P[b.dataset.tab]) b.insertBefore(icon(b.dataset.tab), b.firstChild); });
  document.querySelectorAll('.tile[data-go]').forEach((b) => { if (P[b.dataset.go]) b.insertBefore(chip(b.dataset.go), b.firstChild); });
  document.querySelectorAll(AT[0][0]).forEach((l) => { const i = l.querySelector('input'), n = i && AT[0][1][i.id]; if (n) i.insertAdjacentElement('afterend', chip(n)); });
  const game = document.querySelector('.gamerow');
  if (game) game.insertBefore(chip('game'), game.firstChild);
  document.querySelectorAll(AT[1][0]).forEach((d) => { const n = AT[1][1][d.id], s = d.querySelector('summary'); if (n && s) s.insertBefore(icon(n), s.firstChild); });
  window.ACICON = { icon };
})();
