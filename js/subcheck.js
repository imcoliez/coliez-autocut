// Altyazi denetimi: kurulumla gelen yerel yapay zeka (scripts/sub_check.py) dokumu bir kez bastan okur, yanlis duyulan
// kelimeleri duzeltir. Duzeltme dokumun kendisine yazilir: timeline altyazisi, SRT, fragman, Shorts ve kapak ayni
// duzeltilmis metni kullanir. Kelime zamanlari degismez. Model yoksa ya da hata verirse dokum oldugu gibi kalir.
(function () {
  'use strict';
  const VERSION = 2;          // denetim kurallari degisirse eski dokumler yeniden denetlenir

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

  // ---------- modelden once, modelsiz duzeltmeler ----------
  // Ses tanima bazen kelimeye Kore, Kiril, Arap harfi karistiriyor ('aldanmış스타hran'). En uzun Latin parca kalir;
  // hic Latin harf yoksa soz anlasilmamistir: '(?)'. Kelime silinmez, zamani degismez.
  const FOREIGN = /(?!\p{Script=Latin})\p{L}[\p{L}\p{M}]*/u;
  const LOOKALIKE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', А: 'A', Е: 'E', О: 'O', Р: 'P', С: 'C', Х: 'X', В: 'B', К: 'K', М: 'M', Н: 'H', Т: 'T' };   // Kiril ikizleri
  function latinOnly(word) {
    let s = String(word);
    if (!FOREIGN.test(s)) return s;
    if (/\p{Script=Latin}/u.test(s)) s = s.replace(/[\u0400-\u04FF]/g, (c) => LOOKALIKE[c] || c);
    const parts = s.split(/(?:(?!\p{Script=Latin})[\p{L}\p{M}])+/u);
    if (parts.length === 1) return s;
    const best = parts.reduce((a, b) => (b.replace(/[^\p{L}]/gu, '').length > a.replace(/[^\p{L}]/gu, '').length ? b : a), '');
    const tail = (s.match(/[.,!?…]+$/) || [''])[0];
    return best ? (best.endsWith(tail) ? best : best + tail) : '(?)' + tail;
  }
  function foreignFixes(segs) {
    const out = [];
    segs.forEach((s, seg) => (s.words || []).forEach((w, k) => { const to = latinOnly(w.w); if (to !== String(w.w)) out.push({ seg, k, n: 1, to, from: w.w }); }));
    return out;
  }

  // Kisinin kendi adi: 'ben Kuleyaz' -> 'ben Coliez'. Yalnizca kendini tanitirken ve ad Turkce okunusuyla neredeyse ayniysa.
  const low = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, '');
  const VOWEL = 'aeıioöuüâîû';
  const SOUND = {};
  ['bp', 'dt', 'kgq', 'cçj', 'sşz', 'vfw', 'mn'].forEach((g) => [...g].forEach((c) => { SOUND[c] = g[0]; }));
  const alike = (a, b) => (VOWEL.includes(a) && VOWEL.includes(b)) || (!!SOUND[a] && SOUND[a] === SOUND[b]);
  // Adin olasi okunuslari: 'Coliez' -> 'koliyez' (yabanci), 'coliyez' (yazildigi gibi)
  function readings(name) {
    const s = low(name).replace(/ph/g, 'f').replace(/sh/g, 'ş').replace(/ch/g, 'ç').replace(/ck/g, 'k').replace(/th/g, 't').replace(/oo/g, 'u').replace(/ee/g, 'i')
      .replace(/x/g, 'ks').replace(/w/g, 'v').replace(/q/g, 'k');
    const glide = (t) => t.replace(/([iıeü])(?=[aeıioöuü])/g, (m, a, i, all) => (all[i + 1] === a ? a : a + 'y')).replace(/(.)\1/g, '$1');
    return [...new Set([glide(s.replace(/c(?=[ei])/g, 's').replace(/c/g, 'k')), glide(s)])];
  }
  const SOFT = 'yhğ';
  const bones = (s) => [...s].filter((c) => !VOWEL.includes(c) && !SOFT.includes(c)).map((c) => SOUND[c] || c).join('');
  // 0 = ayni ses, 1 = ilgisiz. Unsuz iskeleti ve ilk harf tutmuyorsa hic yakin sayilmaz
  function soundDiff(heard, said) {
    if (!heard || heard[0] !== said[0] || bones(heard) !== bones(said)) return 1;
    const add = (c) => (SOFT.includes(c) ? 0.5 : 0.6);
    let row = [0];
    for (const c of said) row.push(row[row.length - 1] + add(c));
    for (const a of heard) {
      const next = [row[0] + add(a)];
      [...said].forEach((b, j) => next.push(Math.min(row[j + 1] + add(a), next[j] + add(b), row[j] + (a === b ? 0 : alike(a, b) ? 0.4 : 1))));
      row = next;
    }
    return row[row.length - 1] / Math.max(heard.length, said.length);
  }
  const GREETING = /^(merhaba|selam|hoş(gel|$))/, NAME_MIN = 4, NEAR_NAME = 0.25, NEAR_SPLIT = 0.2, GREET_BACK = 8;
  function nameFixes(segs, names) {
    const flat = [], out = [];
    segs.forEach((s, seg) => (s.words || []).forEach((w, k) => flat.push({ seg, k, w: String(w.w), low: low(w.w) })));
    for (const name of (names || []).filter((n) => low(n).length >= NAME_MIN)) {
      const said = readings(name), own = low(name), parts = String(name).trim().split(/\s+/).length;
      flat.forEach((b, i) => {
        if (!/^(ben|adım|ismim)$/.test(b.low) || /[.!?…]$/.test(b.w)) return;
        const greeted = flat.slice(Math.max(0, i - GREET_BACK), i).some((x) => GREETING.test(x.low));
        let best = null;
        for (let n = 1; n <= parts + 1; n++) {
          const ws = flat.slice(i + 1, i + 1 + n);
          if (ws.length < n || ws.some((x) => x.seg !== ws[0].seg)) break;
          const heard = ws.map((x) => x.low).join('');
          if (heard === own && n === parts) return;                                        // zaten dogru
          if (!greeted && (n !== parts || !/^\p{Lu}/u.test(ws[0].w))) continue;            // selam yoksa buyuk harfle yazilmis ozel ad olmali
          if (n === 1 && flat.some((x, j) => x.low === heard && x.w === heard && (!flat[j - 1] || flat[j - 1].low !== 'ben'))) continue;   // videoda baska yerde de gecen siradan sozcuk
          const d = Math.min(...said.map((s) => soundDiff(readings(heard)[1] || readings(heard)[0], s)));
          if (d <= (n === parts ? NEAR_NAME : NEAR_SPLIT) && (!best || d < best.d)) best = { d, n, ws };
        }
        if (!best) return;
        const lead = best.ws[0].w.match(/^[^\p{L}]*/u)[0], tail = best.ws[best.n - 1].w.match(/[^\p{L}]*$/u)[0];
        out.push({ seg: best.ws[0].seg, k: best.ws[0].k, n: best.n, to: lead + name + tail, from: best.ws.map((x) => x.w).join(' ') });
      });
    }
    return out;
  }
  // Donus { segs, fixes }: once yabanci harfler, sonra ad
  function preFix(segs, names) {
    const a = foreignFixes(segs), one = applyFixes(segs, a), b = nameFixes(one, names);
    return { segs: applyFixes(one, b), fixes: b.concat(a) };
  }
  // Denetim yarida kalirsa bu kesin duzeltmeler yine de altyaziya girsin: cagiranin elindeki kelimeler yerinde degisir
  function keepIn(segs, fixed) {
    segs.forEach((s, i) => {
      if (!s.words || fixed[i] === s) return;
      s.words.splice(0, s.words.length, ...fixed[i].words);
      if ('t' in s) s.t = fixed[i].t;
    });
  }

  const api = { applyFixes, pickByAudio, lineTexts, latinOnly, foreignFixes, nameFixes, soundDiff, readings, preFix, keepIn, VERSION };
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
  async function run(raw, media, stream, label) {
    const st = window.ACSTUDIO;
    if (!enabled() || !st) return null;
    const names = [st.creator()].filter(Boolean), first = preFix(raw, names), segs = first.segs;
    const llama = st.P.llama(), model = st.P.llm(), py = st.P.mainPy();
    if (!llama || !model || !py) { keepIn(raw, segs); return null; }
    if (!segs.some((s) => s.words && s.words.length)) return segs;
    const dir = path.join(A.outDir(), 'altyazi_denetim');
    const inp = path.join(dir, 'istek.json'), out = path.join(dir, 'sonuc.json');
    try {
      fs.mkdirSync(dir, { recursive: true });
      try { fs.unlinkSync(out); } catch (e) { /* yok */ }
      fs.writeFileSync(inp, JSON.stringify({ game: gameOf(media, segs), names, bad: badWords(segs),
        segs: segs.map((s) => ({ words: (s.words || []).map((w) => ({ w: w.w, p: w.p })) })) }), 'utf8');
      $('info').textContent = `${label}: ${T('altyazı yapay zekâyla denetleniyor')}`;
      await st.run(py, [st.P.script('sub_check.py'), '--input', inp, '--out', out, '--llama', llama, '--model', model], 'info', null);
      const ideas = JSON.parse(fs.readFileSync(out, 'utf8')).fixes || [];
      const scores = await A.scoreTexts(ideas.map((f) => {
        const ws = segs[f.seg].words;
        return { media, stream, lo: Math.max(0, ws[0].s - 0.3), hi: ws[ws.length - 1].e + 0.3, texts: lineTexts(segs[f.seg], f) };
      }), label);
      const heard = scores ? pickByAudio(ideas, scores) : [], fixes = first.fixes.concat(heard);
      A.log(`✔ ${T('Altyazı yapay zekâyla denetlendi')}: ${fixes.length} ${T('kelime düzeltildi')}` +
        (fixes.length ? ' (' + fixes.slice(0, 8).map((f) => `${f.from} → ${f.to}`).join(', ') + (fixes.length > 8 ? '...' : '') + ')' : ''));
      return applyFixes(segs, heard);
    } catch (e) {
      if (A.isCancelled && A.isCancelled()) throw e;
      A.log('⚠ ' + T('Altyazı denetlenemedi, ilk döküm kullanılıyor: ') + e.message);
      keepIn(raw, segs);
      return null;
    }
  }
  // Kurallar Turkce icin: baska dildeki dokume dokunulmaz
  const wants = (tr, lang) => enabled() && tr.chk !== VERSION && A.S.resolveLang(lang, tr.lang) === 'tr';
  window.ACSUBCHECK = { run, wants, enabled, VERSION };
})();
