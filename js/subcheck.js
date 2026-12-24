// Altyazi denetimi: kurulumla gelen yerel yapay zeka (scripts/sub_check.py) dokumu bir kez bastan okur, yanlis duyulan
// kelimeleri duzeltir. Duzeltme dokumun kendisine yazilir: timeline altyazisi, SRT, fragman, Shorts ve kapak ayni
// duzeltilmis metni kullanir. Kelime zamanlari degismez. Model yoksa ya da hata verirse dokum oldugu gibi kalir.
(function () {
  'use strict';
  const R = typeof window !== 'undefined' && window.ACTRUST ? window.ACTRUST : require('./subtrust.js');
  const VERSION = 3;          // denetim kurallari degisirse eski dokumler yeniden denetlenir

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
        if (parts.length === n) src.forEach((w, j) => words.push(Object.assign({}, w, { w: parts[j] }, f.broken ? { p: 0 } : null)));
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
  // Harfi karismis soz: geriye kalan parca ('guligעל' -> 'gulig') kelime degildir. Guveni 0 yazilir: Shorts ve fragman onu ikinci dinleyisten alir, yoksa yazmaz
  const broken = (word) => FOREIGN.test(String(word).replace(/[\u0400-\u04FF]/g, (c) => LOOKALIKE[c] || c));
  function foreignFixes(segs) {
    const out = [];
    segs.forEach((s, seg) => (s.words || []).forEach((w, k) => { const to = R.spelled(latinOnly(w.w)); if (to !== String(w.w)) out.push({ seg, k, n: 1, to, from: w.w, broken: broken(w.w) }); }));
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

  // ---------- iki bagimsiz dinleyis (Shorts ve fragman satirlari) ----------
  // Ilk dokum esastir: kelime ve zaman kaybolmaz. Ikinci dinleyis yalnizca ilkinin emin olmadigi yerde, kendisi daha eminse
  // ve cumleye oturuyorsa (yazi modeli secer) onun yerine gecer. Ikinci dinleyisin duymadigi sozler oldugu gibi kalir.
  const STREET = [[/y([oö])r/g, 'y$1'], [/yoru/g, 'yo'], [/you(?=[mz])/g, 'yo'], [/yosun(?!uz)/g, 'yon'], [/acağ?[ıi]?(?=[mz])/g, 'ıca'], [/eceğ?[ıi]?(?=[mz])/g, 'ice'], [/yeyi(?=[mn])/g, 'yi'],
    [/([uo])radan/g, '$1rdan'], [/([uo])rada/g, '$1rda'], [/neo(?=lu|ld)/g, 'no'], [/neya(?=p)/g, 'na'], [/oğlu(?=m)/g, 'olu'], [/değilmi/g, 'dimi']];
  // Yalnizca agiz farki olan yazilar ('geliyor' / 'geliyo') ayni cikar (scripts/text_tools.py street ile ayni)
  function street(text) {
    const ws = String(text).replace(/['’]/g, '').toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu) || [];
    return STREET.reduce((s, r) => s.replace(r[0], r[1]), ws.map((w) => (w === 'bir' ? 'bi' : w)).join(''));
  }
  const SURE = 0.9, GARBAGE = 0.05, NOTHING = 0.02, PICK_MIN = 0.45, ALONE_MIN = 0.8, ALONE_OLD = 0.5, AS_SURE = 0.95, SHORT_WORD = 3, FAR_SEC = 0.6, BLOCK_MAX = 10;
  const CREDIT = /altyaz|^m\.?$|^\.?k\.?$|abone|izledi/i;   // sessizlikte uydurulan kaliplar
  const mid = (ws) => Math.exp(ws.reduce((a, w) => a + Math.log(Math.max(1e-4, w.p === undefined ? 1 : w.p)), 0) / ws.length);
  // Ayni sesin iki yazisi birbirine benzer ('koydu' / 'koydum'). Benzemiyorsa ikinci dinleyis baska bir sozu duymustur
  const ALIKE = 0.6, LOOP_MIN = 6;
  function likeness(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - row[b.length] / Math.max(1, a.length, b.length);
  }
  // Ses tanimanin takilmasi ('nın nın nın nın...'): ayni ses defalarca, ikinci dinleyiste hic yok
  function stuck(a, b) {
    const n = {}, ks = a.map((w) => street(w.text));
    ks.forEach((k) => { n[k] = (n[k] || 0) + 1; });
    const top = Object.keys(n).reduce((x, y) => (n[y] > n[x] ? y : x), ks[0]);
    return a.length >= LOOP_MIN && n[top] >= a.length / 2 && !b.some((w) => street(w.w) === top);
  }
  // first: [{text, p, ms, me}], second: [{w, p, s, e}] (ikisi de medya zamani) -> ayrilan yerler [{i, n, b: [kelime]}]
  function differences(first, second) {
    const a = first.map((w) => street(w.text)), b = second.map((w) => street(w.w)), N = a.length, M = b.length;
    const near = (i, j) => Math.abs(first[i].ms - second[j].s) < 1.5;
    const L = Array.from({ length: N + 1 }, () => new Uint16Array(M + 1));
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) L[i][j] = a[i] && a[i] === b[j] && near(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [];
    let i = 0, j = 0, i0 = 0, j0 = 0;
    const cut = () => {
      if (i > i0) {
        const lo = first[i0].ms - FAR_SEC, hi = first[i - 1].me + FAR_SEC;
        const b = second.slice(j0, j).filter((w) => w.s >= lo && w.e <= hi);
        while (b.length && i0 && street(b[0].w) === a[i0 - 1]) b.shift();   // komsu soz iki kez yazilmasin ('Kaleci kaleci')
        while (b.length && i < N && street(b[b.length - 1].w) === a[i]) b.pop();
        out.push({ i: i0, n: i - i0, b });
      }
    };
    while (i < N && j < M) {
      if (a[i] && a[i] === b[j] && near(i, j)) { cut(); i++; j++; i0 = i; j0 = j; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    i = N; j = M;
    cut();
    return out;
  }
  // Sorulmaya deger mi. bad(yazi): kufur (sansur kelimeleri degismez)
  function askable(first, d, bad) {
    const a = first.slice(d.i, d.i + d.n), ta = a.map((w) => w.text).join(' '), tb = d.b.map((w) => w.w).join(' ');
    if (!d.b.length || d.b.length > BLOCK_MAX || street(ta) === street(tb)) return false;
    const loop = stuck(a, d.b);
    if (d.n > BLOCK_MAX && !loop) return false;
    if (a.every((w) => (w.p === undefined ? 1 : w.p) >= SURE) || a.some((w) => w.fixed) || /[\d*]/.test(ta + tb) || bad(ta) || bad(tb)) return false;
    if (R.sacred(tb) && !R.sacred(ta)) return false;   // dini soz ikinci dinleyisten hic eklenmez
    if (FOREIGN.test(tb) || d.b.some((w) => CREDIT.test(w.w))) return false;
    return loop || mid(a) < GARBAGE || likeness(street(ta), street(tb)) >= ALIKE;
  }
  // pick: 'a' | 'b' | '' (yazi modeli kararsiz ya da yok)
  function takeSecond(first, d, pick) {
    const a = first.slice(d.i, d.i + d.n), pa = mid(a), pb = mid(d.b);
    if ((pa < GARBAGE || stuck(a, d.b)) && pb >= ALONE_OLD) return true;
    // Anlamli duran ilk yazi kolay degismez: kelime eksilmez, tek kelimede ikinci dinleyis en az ilki kadar emin olur
    // ('Hormon' / 'sormon'), cok kisa kelime ('yan' / 'yal') ancak cok eminse degisir
    if (d.b.length < d.n) return false;
    if (d.n === 1 && d.b.length === 1) {
      if (pb < pa * AS_SURE || (street(d.b[0].w).length <= SHORT_WORD && pb < ALONE_MIN)) return false;
    }
    if (pick === 'b') return pb >= PICK_MIN && pb >= pa * 0.6;
    return pick !== 'a' && pb >= ALONE_MIN && pa < ALONE_OLD;
  }
  // Secilenler yazilir: yeni kelimeler eskilerin tam yerine (ayni baslangic ve bitis) oturur
  function mergeSecond(first, diffs) {
    const at = new Map(diffs.map((d) => [d.i, d])), out = [];
    for (let i = 0; i < first.length; i++) {
      const d = at.get(i);
      if (!d) { out.push(first[i]); continue; }
      const old = first.slice(i, i + d.n), a = old[0], z = old[d.n - 1];
      i += d.n - 1;
      if (!d.b.length) continue;
      const tail = (String(z.text).match(/[.,!?…]+$/) || [''])[0], texts = d.b.map((w) => String(w.w));
      texts[texts.length - 1] = texts[texts.length - 1].replace(/[.,!?…]+$/, '') + tail;
      if (/^\p{Ll}/u.test(a.text) && /^\p{Lu}/u.test(texts[0])) texts[0] = texts[0].charAt(0).toLocaleLowerCase('tr') + texts[0].slice(1);
      else if (/^\p{Lu}/u.test(a.text)) texts[0] = texts[0].charAt(0).toLocaleUpperCase('tr') + texts[0].slice(1);
      if (texts.length === d.n) { texts.forEach((t, k) => out.push(Object.assign({}, old[k], { text: t, p: d.b[k].p }))); continue; }
      const all = texts.reduce((n, t) => n + t.length, 0);
      let done = 0;
      texts.forEach((t, k) => {
        const f0 = done / all, f1 = (done += t.length) / all, on = (x, y, f) => x + (y - x) * f;
        out.push(Object.assign({}, a, { text: t, p: d.b[k].p, s: on(a.s, z.e, f0), e: on(a.s, z.e, f1), ms: on(a.ms, z.me, f0), me: on(a.ms, z.me, f1) }));
      });
    }
    return out;
  }
  // Ses tanimanin sifir guvenle yazdigi ve ikinci dinleyisin hic duymadigi sozler uydurmadir ('successes', 'circulating')
  const invented = (first, d) => !d.b.length && first.slice(d.i, d.i + d.n).every((w) => w.p !== undefined && w.p < NOTHING);

  const api = { street, differences, askable, takeSecond, mergeSecond, invented, applyFixes, pickByAudio, lineTexts, latinOnly, broken, foreignFixes, nameFixes, soundDiff, readings, preFix, keepIn, VERSION };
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
  // Iki dinleyisi birlestirir. groups: [{first: [kelime], second: [kelime]}] -> [yeni first] (kelime sayisi / yeri disinda alanlar korunur)
  const CTX = 7;
  async function second(groups, media, label, tr) {
    const rules = A.curseRules(), bad = (t) => A.S.findProfane(String(t).split(/\s+/).map((x, i) => ({ text: x, s: i, e: i + 1 })), rules).some(Boolean);
    const asks = [], drop = groups.map(() => []);
    groups.forEach((g, gi) => {
      for (const d of differences(g.first, g.second)) {
        if (invented(g.first, d)) drop[gi].push(d);
        else if (askable(g.first, d, bad)) asks.push({ gi, d });
      }
    });
    let picks = null;
    const st = window.ACSTUDIO, llama = st && st.P.llama(), model = st && st.P.llm(), py = st && st.P.mainPy();
    if (tr && asks.length && enabled() && llama && model && py) {
      const dir = path.join(A.outDir(), 'altyazi_denetim'), inp = path.join(dir, 'secim.json'), out = path.join(dir, 'secim_sonuc.json');
      const cut = (ws) => ws.map((w) => w.text).join(' ');
      try {
        fs.mkdirSync(dir, { recursive: true });
        try { fs.unlinkSync(out); } catch (e) { /* yok */ }
        fs.writeFileSync(inp, JSON.stringify({ game: gameOf(media, groups.map((g) => ({ words: g.first.map((w) => ({ w: w.text })) }))), names: [st.creator()].filter(Boolean),
          choices: asks.map(({ gi, d }) => { const f = groups[gi].first; return { once: cut(f.slice(Math.max(0, d.i - CTX), d.i)), a: cut(f.slice(d.i, d.i + d.n)), b: d.b.map((w) => w.w).join(' '), sonra: cut(f.slice(d.i + d.n, d.i + d.n + CTX)) }; }) }), 'utf8');
        $('info').textContent = `${label}: ${T('altyazı yapay zekâyla denetleniyor')}`;
        await st.run(py, [st.P.script('sub_check.py'), '--input', inp, '--out', out, '--llama', llama, '--model', model], 'info', null);
        picks = JSON.parse(fs.readFileSync(out, 'utf8')).picks || null;
      } catch (e) {
        if (A.isCancelled && A.isCancelled()) throw e;
        A.log('⚠ ' + T('Altyazı denetlenemedi, ilk döküm kullanılıyor: ') + e.message);
      }
    }
    const took = asks.filter(({ gi, d }, i) => takeSecond(groups[gi].first, d, picks ? picks[i] : ''));
    A.log(`✔ ${label}: ${T('Altyazı yapay zekâyla denetlendi')}: ${took.length} ${T('kelime düzeltildi')}` +
      (took.length ? ' (' + took.slice(0, 8).map(({ gi, d }) => `${groups[gi].first.slice(d.i, d.i + d.n).map((w) => w.text).join(' ')} → ${d.b.map((w) => w.w).join(' ')}`).join(', ') + (took.length > 8 ? '...' : '') + ')' : ''));
    let lost = 0, eng = 0;
    const res = groups.map((g, gi) => {
      const merged = mergeSecond(g.first, took.filter((x) => x.gi === gi).map((x) => x.d).concat(drop[gi]));
      if (!tr) return merged;
      const both = R.putEnglish(merged, g.second.en, bad), ok = R.trusted(both, g.second);
      eng += both.filter((w) => w.sure).length; lost += both.length - ok.length;
      return ok;
    });
    if (lost || eng) A.log(`ℹ ${label}: ${lost} ${T('emin olunmayan söz yazılmadı')}` + (eng ? `, ${eng} ${T('İngilizce söz İngilizce yazıldı')}` : ''));
    return res;
  }
  // Kurallar Turkce icin: baska dildeki dokume dokunulmaz
  const wants = (tr, lang) => enabled() && tr.chk !== VERSION && A.S.resolveLang(lang, tr.lang) === 'tr';
  window.ACSUBCHECK = { run, second, latinOnly, broken, wants, enabled, VERSION };
})();
