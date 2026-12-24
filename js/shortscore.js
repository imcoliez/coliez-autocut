// Shorts aninin puan karti: puanin alt basliklari, neden secildigi, nasil basladigi ve nasil daha iyi olacagi.
// Yapay zekanin notlari (scripts/moments.py) varsa onlar, yoksa ses ve kelime olcumleri (tools-core viralScore) gosterilir.
(function (root) {
  'use strict';
  const QUOTE_MAX = 90;
  const pct = (v, max) => Math.max(0, Math.min(100, Math.round((100 * (Number(v) || 0)) / max)));

  // it: {vs: {parts}, notes: {ilgi, net, vurus, paylas} | yok} -> [{name, tip, value 0..100}]
  function bars(it) {
    const p = (it.vs && it.vs.parts) || {}, n = it.notes || null, out = [];
    out.push({ name: 'Kanca', tip: 'İlk saniyelerde durdurur mu, sonunu merak ettirir mi?', value: n ? pct(n.ilgi, 10) : pct(p.hook, 25) });
    if (n) {
      out.push({ name: 'Anlaşılırlık', tip: 'Videonun öncesini bilmeyen biri ne olduğunu anlar mı?', value: pct(n.net, 10) });
      out.push({ name: 'Doruk', tip: 'Komik, şaşırtıcı ya da heyecanlı bir zirve var mı?', value: pct(n.vurus, 10) });
      if (n.paylas) out.push({ name: 'Paylaşılma', tip: 'İzleyen arkadaşına gönderir mi, yorumda tartışır mı?', value: pct(n.paylas, 10) });
    }
    out.push({ name: 'Enerji', tip: 'Ses yüksekliği, kahkaha ve tepki', value: pct((p.energy || 0) + (p.react || 0), 40) });
    out.push({ name: 'Tempo', tip: 'Konuşma hızı ve sessiz boşluklar', value: pct((p.pace || 0) + (p.flow || 0), 25) });
    return out;
  }
  const levelOf = (v) => (v >= 65 ? 'use' : v >= 45 ? 'ok' : 'weak');

  // Olcumlerin buldugu eksik -> ne yapilabilecegi (yapay zekanin onerisi yoksa)
  const FIXES = {
    'İlk 3 saniye zayıf': 'Başa kanca yazısı koy ya da başlangıcı vurucu cümleye yaklaştır.',
    'Sesi sakin': 'Vurgu zoom\'unu ve ses netleştirmeyi aç.',
    'Az tepki': 'Tepkinin olduğu yeri kaçırmamak için klibi biraz uzat.',
    'Konuşma az': 'Daha kısa klip uzunluğu seç.',
    'Sessiz boşluk var': 'Klip uzunluğunu kısalt, boş yer dışarıda kalsın.',
    'Shorts için uzun (60 sn üstü)': 'Klip uzunluğunu 30 saniyeye indir.',
    'Küfür var: altyazıda maskele': 'Sansürü ve altyazı maskesini açık bırak.'
  };
  function fixOf(it) {
    if (it.tip) return it.tip;
    const b = ((it.vs && it.vs.bad) || []).find((r) => FIXES[r.t]);
    return b ? FIXES[b.t] : '';
  }
  // Klibin ilk cumlesi: izleyenin duyacagi ilk soz
  function opening(words, s, e) {
    let t = '';
    for (const w of words || []) {
      if (w.e <= s || w.s >= e) continue;
      const next = (t ? t + ' ' : '') + String(w.text || '').trim();
      if (next.length > QUOTE_MAX) return t + '...';
      t = next;
      if (/[.!?]$/.test(t) && t.length > 12) break;
    }
    return t;
  }

  // ---------- Shorts basligi = dosya adi ("BURASI ÇOK BÜYÜK LAN! #shorts.mp4") ----------
  const TITLE_MAX = 55, TITLE_MIN = 12, PATH_MAX = 240, PATH_TAIL = 32, SAME_SPAN = 0.5;
  const upper = (t, tr) => (tr === false ? String(t).toUpperCase() : String(t).toLocaleUpperCase('tr'));
  // Mirildanma / gurultu yanlis duyulunca ayni hece tekrarlanir ("nın nın nın nın"): baslik olmaz. "KAÇ KAÇ KAÇ!" gecerli kalir
  const BABBLE = 4;
  function babble(text) {
    const n = new Map();
    return (String(text).toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu) || []).some((w) => { n.set(w, (n.get(w) || 0) + 1); return n.get(w) >= BABBLE; });
  }
  // Gosterilen baslik: buyuk harf, sonda tek ! ya da ?
  function titleOf(text, tr) {
    const s = String(text || '').replace(/#\S*/g, ' ').replace(/[\u0000-\u001f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[\s.,;:…-]+$/, '');
    if (!/\p{L}/u.test(s) || babble(s)) return '';
    return upper(/[!?]$/.test(s) ? s.replace(/[!?]+$/, (m) => (m.includes('?') ? '?' : '!')) : s + (/(^|\s)m[ıiuü](y[ıiuü][mz]|s[ıiu]n|yd[ıiuü]|ym[ıiuü]ş)?$/i.test(s) ? '?' : '!'), tr);
  }
  // Windows'ta gecerli dosya adi (uzantisiz). n: ayni baslikli baska Shorts varsa sira
  function fileBase(title, dir, n) {
    const room = Math.max(TITLE_MIN, Math.min(TITLE_MAX, PATH_MAX - PATH_TAIL - String(dir || '').length));
    let s = String(title).replace(/%\s*(\d+)/g, 'YÜZDE $1').replace(/(\d+)\s*%/g, 'YÜZDE $1').replace(/\?/g, '!').replace(/[<>:"/\\|*%#\u0000-\u001f]/g, ' ').replace(/!+/g, '!').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
    if (s.length > room) s = (s.slice(0, room + 1).replace(/\s+\S*$/, '').slice(0, room).replace(/[\s.,!-]+$/, '') || s.slice(0, room)) + '!';
    return `${s || 'SHORTS'}${n > 1 ? ' ' + n : ''} #shorts`;
  }
  const KIND_TAG = { komik: 'komik', gerilim: 'gerilim', aksiyon: 'aksiyon', saskinlik: 'oyunanları', basari: 'zafer', kayip: 'oyunanları' };
  function tagsOf(game, kind) {
    const g = String(game || '').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '');
    return ['#shorts', g ? '#' + g : '#oyun', '#' + (KIND_TAG[kind] || 'oyunanları')];
  }
  // Anin en vurucu TAM cumlesi (yapay zeka baslik yazamadiysa). words: [{text, s, e, p, seg}], bad(w): kufur / argo
  const HYPE = /(^|\s)(oha|vay|yok artık|olamaz|inanılmaz|nasıl|neden|niye|kaç|öldü|öldüm|geliyor|kaçtı|bitti|patladı)(\s|$)/i;
  const OPEN_END = /(^|\s)(ve|ama|çünkü|diye|için|gibi|ile|de|da|ki|bir|bu|şu|o|en|çok|daha|her|ne|hangi|şimdi|yani)$/i, OPEN_START = /^(ve|ama|çünkü|yani|ondan|diye|ki)\s/i;
  function bestSentence(words, bad) {
    const out = [];
    let cur = [];
    (words || []).forEach((w, i) => {
      cur.push(w);
      const n = words[i + 1];
      if (!n || /[.!?…]$/.test(w.text) || n.s - w.e > 0.6 || (n.seg !== w.seg && /^\p{Lu}/u.test(n.text))) { out.push(cur); cur = []; }
    });
    const good = out.map((ws) => ({ text: ws.map((w) => String(w.text).trim()).join(' ').replace(/[.,;:…]+$/, ''), n: ws.length, bad: ws.some((w) => bad(w)), p: Math.min(...ws.map((w) => (w.p === undefined ? 1 : w.p))) }))
      .filter((l) => !l.bad && l.n >= 3 && l.n <= 9 && l.text.length <= TITLE_MAX && l.p >= 0.35 && !OPEN_END.test(l.text) && !OPEN_START.test(l.text));
    const score = (l) => (HYPE.test(l.text) ? 3 : 0) + (/[!?]$/.test(l.text) ? 1.5 : 0) + 3 * l.p + Math.min(2, l.n / 3);
    return good.sort((a, b) => score(b) - score(a)).map((l) => l.text);
  }
  // Ayni an mi: ayni kayitta buyuk olcude ayni aralik (yeniden cikarilan Shorts kendi eski dosyasinin yerine gecer)
  function sameSpan(a, b) {
    if (!a || !b || String(a.media).toLowerCase() !== String(b.media).toLowerCase()) return false;
    const both = Math.min(a.b, b.b) - Math.max(a.a, b.a), all = Math.max(a.b, b.b) - Math.min(a.a, b.a);
    return all > 0 && both / all >= SAME_SPAN;
  }
  // items: [{span, cands: [baslik, ...]}], old: klasorun kaydi [{file, title, media, a, b}], has(ad): dosya var mi
  // -> [{title, base}] : ayni an eski adini korur, baska bir Shorts'un dosyasina asla yazilmaz
  function nameAll(items, old, has, dir) {
    const taken = new Set(), key = (s) => s.toUpperCase(), res = items.map(() => null);
    items.forEach((it, i) => {
      const o = old.find((x) => !babble(x.title) && sameSpan(x, it.span) && !taken.has(key(x.file)) && has(x.file));
      if (o) { taken.add(key(o.file)); res[i] = { title: o.title, base: o.file.replace(/\.mp4$/i, '') }; }
    });
    items.forEach((it, i) => {
      if (res[i]) return;
      const free = (b) => !taken.has(key(b + '.mp4')) && !has(b + '.mp4') && !has(b + '_kapak.json');
      const list = it.cands.filter(Boolean).concat(it.cands.some(Boolean) ? [] : ['EN İYİ AN!']);
      let got = list.map((title) => ({ title, base: fileBase(title, dir) })).find((x) => free(x.base));
      for (let n = 2; !got; n++) { const base = fileBase(list[0], dir, n); if (free(base)) got = { title: list[0], base }; }
      taken.add(key(got.base + '.mp4'));
      res[i] = got;
    });
    return res;
  }
  const api = { bars, levelOf, fixOf, opening, FIXES, titleOf, fileBase, tagsOf, bestSentence, nameAll };
  root.ACSHORTSCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
