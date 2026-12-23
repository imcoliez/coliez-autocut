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
  const api = { bars, levelOf, fixOf, opening, FIXES };
  root.ACSHORTSCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
