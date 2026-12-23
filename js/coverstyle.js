// Kapak tarzi: secilen kapaklardan ogrenir, sonraki videolarin kapaklarini o tarzda dagitir. Bilgi yalnizca bu bilgisayarda durur.
(function () {
  'use strict';
  const LOOKS = [['aksiyon', 'Aksiyon, ışıklı karakter'], ['kahraman', 'Aydınlık ve canlı'], ['destan', 'Altın ışık ve kıvılcım'], ['film', 'Gün batımı'], ['soguk', 'Parlak mavi'], ['yakin', 'Yakın plan'], ['temiz', 'Sade aydınlık'], ['gece', 'Gece']];
  const FXS = [['altin', 'Altın'], ['celik', 'Çelik'], ['ates', 'Ateş'], ['kan', 'Kan kırmızısı'], ['buz', 'Buz'], ['klasik', 'Gümüş beyaz'], ['neon', 'Neon'], ['zehir', 'Zehir yeşili']];
  const RAW = 'kare';                       // yapay zekasiz: videodaki kare
  const FIRST = [['aksiyon', 'altin'], ['aksiyon', 'kan'], ['destan', 'altin'], ['aksiyon', 'klasik'], ['yakin', 'ates'], ['kahraman', 'altin'], ['aksiyon', 'buz'], ['soguk', 'altin'], ['film', 'klasik'], ['aksiyon', 'ates']];
  const KEEP = 30, FADE = 0.8, SMALL = 0.08; // en cok kayit, eskiyen secimin agirligi, bunun altindaki pay sayilmaz
  const ids = (list) => list.map((x) => x[0]);
  const okLook = (v) => v === RAW || ids(LOOKS).includes(v), okFx = (v) => ids(FXS).includes(v);
  const nameOf = (list, id) => (list.find((x) => x[0] === id) || [id, id])[1];

  // Bozuk ya da eski kayit panelin acilmasini engellemez
  function parse(text) {
    try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v.filter((p) => p && okLook(p.look) && okFx(p.fx)).slice(-KEEP) : []; } catch (e) { return []; }
  }
  const gameKey = (g) => String(g || '').trim().toLocaleLowerCase('tr');
  // Ayni videoda son secilen gecerlidir. g: hangi oyunda secildi (ad bilinmiyorsa bos). spot: yalnizca elle degistirildiyse
  function record(picks, video, s) {
    if (!okLook(s.look) || !okFx(s.fx)) return picks;
    const p = { v: String(video || ''), look: s.look, fx: s.fx };
    if (Number.isInteger(s.spot) && s.spot >= 0) p.spot = s.spot;
    if (gameKey(s.game)) p.g = gameKey(s.game);
    return picks.filter((x) => x.v !== p.v).concat(p).slice(-KEEP);
  }
  // [{key, share}] buyukten kucuge
  function shares(picks, keyOf) {
    const m = new Map();
    let sum = 0;
    picks.forEach((p, i) => { const k = keyOf(p); if (k === null) return; const w = Math.pow(FADE, picks.length - 1 - i); m.set(k, (m.get(k) || 0) + w); sum += w; });
    const all = [...m].map(([key, w]) => ({ key, share: w / sum })).sort((a, b) => b.share - a.share), big = all.filter((x) => x.share >= SMALL), t = big.reduce((a, x) => a + x.share, 0);
    return big.map((x) => ({ key: x.key, share: x.share / t }));
  }
  // n yeri paylara gore dagitir (en buyuk kalan)
  function deal(list, n) {
    const rows = list.map((x) => ({ key: x.key, n: Math.floor(x.share * n), rest: (x.share * n) % 1 }));
    let left = n - rows.reduce((a, r) => a + r.n, 0);
    [...rows].sort((a, b) => b.rest - a.rest).forEach((r) => { if (left > 0) { r.n++; left--; } });
    return rows.flatMap((r) => Array(r.n).fill(r.key));
  }
  // n kapagin tarzi. Secim yoksa hepsi farkli; secim varsa HEPSI secilen tarz(lar)da
  // Yapay zekasiz kare hicbir zaman tarz sayilmaz: onerilerin hepsi cizilir
  const drawn = (picks) => picks.filter((p) => p.look !== RAW);
  // game verilirse yalnizca o oyunda secilenler sayilir: bir oyunun tarzi baska oyunun kapagina tasinmaz
  const ofGame = (picks, game) => (game === undefined ? picks : picks.filter((p) => gameKey(p.g) === gameKey(game)));
  function plan(n, all, game) {
    const picks = ofGame(drawn(all), game);
    if (!picks.length) return Array.from({ length: n }, (_, i) => ({ look: FIRST[i % FIRST.length][0], fx: FIRST[i % FIRST.length][1], spot: -1 }));
    const styles = deal(shares(picks, (p) => p.look + '|' + p.fx), n);
    const last = picks.slice(-3), spot = last.length && last.every((p) => p.spot === last[0].spot && p.spot !== undefined) ? last[0].spot : -1; // yer: son secimlerin hepsi ayniysa
    return styles.map((k) => ({ look: k.split('|')[0], fx: k.split('|')[1], spot }));
  }
  // Panelde gosterilen ozet: en cok secilen tarz
  function summary(all, game) {
    const picks = ofGame(drawn(all), game);
    const top = shares(picks, (p) => p.look + '|' + p.fx)[0];
    return top ? { look: top.key.split('|')[0], fx: top.key.split('|')[1], n: picks.length } : null;
  }
  // Kac ayri andan kare alinacak: cok secenekte ayni an ikinci bir tarzla da cizilir (hem hizli hem en iyi anlar kalir)
  const momentCount = (n) => (n > 5 ? Math.max(5, Math.ceil(n * 0.6)) : n);
  // Kaynak kare ne kadar yakindan kirpilsin
  const ZOOM = { yakin: 1.8, kahraman: 1.45, temiz: 1.3, kare: 1.2 };
  // Karakterin cevresindeki isik cizgisi bu tarzlarda kendiliginden gelir
  const GLOWS = ['aksiyon', 'yakin', 'destan'];
  const zoomOf = (look) => ZOOM[look] || 1.35;

  const api = { LOOKS, FXS, RAW, parse, record, plan, summary, shares, deal, momentCount, zoomOf, GLOWS, nameOf, okLook, okFx };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ACCOVERSTYLE = api;
})();
