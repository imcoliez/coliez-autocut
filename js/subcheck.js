// Altyazi denetimi: kurulumla gelen yerel yapay zeka (scripts/sub_check.py) dokumu bir kez bastan okur, yanlis duyulan
// kelimeleri duzeltir. Duzeltme dokumun kendisine yazilir: timeline altyazisi, SRT, fragman, Shorts ve kapak ayni
// duzeltilmis metni kullanir. Kelime zamanlari degismez. Model yoksa ya da hata verirse dokum oldugu gibi kalir.
(function () {
  'use strict';
  const VERSION = 1;          // denetim kurallari degisirse eski dokumler yeniden denetlenir

  // segs + fixes -> yeni segs. n > 1: kelimeler tek kelimede birlesir (sonuncunun bitis zamani korunur)
  function applyFixes(segs, fixes) {
    const bySeg = new Map();
    for (const f of fixes || []) { if (!bySeg.has(f.seg)) bySeg.set(f.seg, []); bySeg.get(f.seg).push(f); }
    return segs.map((sg, i) => {
      const list = bySeg.get(i);
      if (!list || !sg.words) return sg;
      const at = new Map(list.map((f) => [f.k, f])), words = [];
      for (let k = 0; k < sg.words.length; k++) {
        const f = at.get(k), n = f ? Math.max(1, f.n | 0) : 1;
        if (!f || !f.to || k + n > sg.words.length) { words.push(sg.words[k]); continue; }
        const parts = String(f.to).trim().split(/\s+/), src = sg.words.slice(k, k + n);
        if (parts.length === n) src.forEach((w, j) => words.push(Object.assign({}, w, { w: parts[j] })));
        else words.push(Object.assign({}, src[0], { e: src[n - 1].e, w: parts.join(' ') }));
        k += n - 1;
      }
      return Object.assign({}, sg, { words, t: words.map((w) => w.w).join(' ') });
    });
  }

  // Son sozu ses soyler. scores: her oneri icin [eski yazinin sese uyumu, yeni yazininki] (log olasilik; yuksek = daha uygun).
  // Ses tanima kendi ilk duydugunu biraz kayirir, o yuzden kucuk bir pay taninir: az harf degisiyorsa cok, cok degisiyorsa az.
  const NEAR = 0.26, MARGIN_NEAR = 5, MARGIN_FAR = 3;
  function pickByAudio(fixes, scores) {
    const ok = fixes.map((f, i) => ({ f, gain: scores[i] ? scores[i][1] - scores[i][0] : -Infinity }))
      .filter((x) => x.gain >= -(x.f.fark <= NEAR ? MARGIN_NEAR : MARGIN_FAR)).sort((a, b) => b.gain - a.gain);
    const used = new Set(), out = [];
    for (const { f } of ok) {      // ayni yere birden cok oneri: sese en uygunu
      const cells = Array.from({ length: f.n }, (_, j) => f.seg + ':' + (f.k + j));
      if (cells.some((c) => used.has(c))) continue;
      cells.forEach((c) => used.add(c));
      out.push(f);
    }
    return out;
  }
  // Onerinin satiri: [eski yazi, yeni yazi]
  function lineTexts(seg, f) {
    const w = seg.words.map((x) => x.w);
    return [w.join(' '), w.slice(0, f.k).concat([f.to], w.slice(f.k + f.n)).join(' ')];
  }

  const api = { applyFixes, pickByAudio, lineTexts, VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.ACF) return;

  const A = window.ACF, T = A.T;
  const fs = require('fs'), path = require('path');
  const $ = (id) => document.getElementById(id);
  const enabled = () => !$('subai') || $('subai').checked;
  function badWords(segs) {
    const words = [];
    for (const s of segs) for (const w of s.words || []) words.push({ text: w.w });
    const f = A.S.findProfane(words, A.curseRules()), out = new Set();
    words.forEach((w, i) => { if (f[i]) out.add(String(w.text).toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]/g, '')); });
    return [...out].filter((x) => x.length >= 3);
  }
  const gameOf = (media, segs) => (window.ACTHUMB ? window.ACTHUMB.gameOf(media, '', segs.reduce((l, x) => l.concat((x.words || []).map((w) => ({ text: w.w }))), [])) : '');

  // segs -> duzeltilmis segs | null (denetlenemedi: cagiran eskisini kullanir ve sonra yeniden dener)
  // stream: ses izi; words'teki s/e medya zamaninda
  async function run(segs, media, stream, label) {
    const st = window.ACSTUDIO;
    if (!enabled() || !st) return null;
    const llama = st.P.llama(), model = st.P.llm(), py = st.P.mainPy();
    if (!llama || !model || !py) return null;
    if (!segs.some((s) => s.words && s.words.length)) return segs;
    const dir = path.join(A.outDir(), 'altyazi_denetim');
    const inp = path.join(dir, 'istek.json'), out = path.join(dir, 'sonuc.json');
    try {
      fs.mkdirSync(dir, { recursive: true });
      try { fs.unlinkSync(out); } catch (e) { /* yok */ }
      fs.writeFileSync(inp, JSON.stringify({ game: gameOf(media, segs), names: [st.creator()].filter(Boolean), bad: badWords(segs),
        segs: segs.map((s) => ({ words: (s.words || []).map((w) => ({ w: w.w, p: w.p })) })) }), 'utf8');
      $('info').textContent = `${label}: ${T('altyazı yapay zekâyla denetleniyor')}`;
      await st.run(py, [st.P.script('sub_check.py'), '--input', inp, '--out', out, '--llama', llama, '--model', model], 'info', null);
      const ideas = JSON.parse(fs.readFileSync(out, 'utf8')).fixes || [];
      const scores = await A.scoreTexts(ideas.map((f) => {
        const ws = segs[f.seg].words;
        return { media, stream, lo: Math.max(0, ws[0].s - 0.3), hi: ws[ws.length - 1].e + 0.3, texts: lineTexts(segs[f.seg], f) };
      }), label);
      const fixes = scores ? pickByAudio(ideas, scores) : [];
      A.log(`✔ ${T('Altyazı yapay zekâyla denetlendi')}: ${fixes.length} ${T('kelime düzeltildi')}` +
        (fixes.length ? ' (' + fixes.slice(0, 8).map((f) => `${f.from} → ${f.to}`).join(', ') + (fixes.length > 8 ? '...' : '') + ')' : ''));
      return applyFixes(segs, fixes);
    } catch (e) {
      if (A.isCancelled && A.isCancelled()) throw e;
      A.log('⚠ ' + T('Altyazı denetlenemedi, ilk döküm kullanılıyor: ') + e.message);
      return null;
    }
  }
  // Kurallar Turkce icin: baska dildeki dokume dokunulmaz
  const wants = (tr, lang) => enabled() && tr.chk !== VERSION && A.S.resolveLang(lang, tr.lang) === 'tr';
  window.ACSUBCHECK = { run, wants, enabled, VERSION };
})();
