// Coliez AutoCut - konusma yardimcilari: kufur bulucu, altyazi satirlari, konusma korumasi.
// Arayuzden bagimsiz; node'da test edilebilir (tests/speech.test.js).
(function (root) {
  // Varsayilan kufur listesi. Kurallar Turkce yazimla (ı/i ayrimi onemli) eslesir.
  const HELP = [
    '# Her satır bir kural.',
    '#   kelime*        → bu kökle başlayan her kelime (ekler dahil: siktir, sikeyim, siktiğim...)',
    '#   kelime         → sadece birebir bu kelime',
    '#   !kelime*       → istisna, asla sansürlenmez (örn. !götür* → "götürdü" sansürlenmez)',
    '#   kelime1 kelime2* → art arda söylenen iki kelime (ikisi de sansürlenir, örn. "geri zekalı")',
    '# # ile başlayan satırlar kapalıdır. Açmak için baştaki # işaretini sil.',
    '# Uzatılmış söyleyişler ("siktirrr", "ammına") kendiliğinden yakalanır.'
  ];
  // Kufurler (her zaman). Kokler Turkce yazimla (ı/i ayrimi onemli) eslesir.
  const DEFAULT_LIST = HELP.concat([
    '# --- cinsel küfürler ---',
    'sik*', 'hassiktir*', 'hasiktir*', 'skm', 'sktr', 'skrm', 'skeyim', 'skerim', 'sikerim',
    '!sikke*', '!siklo*', '!siklam*', '!siklet*', '!siklik*', '!siklus*', '!sikatif*', '!sikint*',
    'amk*', 'amq', 'aq', 'mk', 'mq', 'amın*', 'amına*', 'amina', 'aminakoy*', 'amcık*', 'amcığ*', 'amcik*', 'amcig*', 'amı', 'amkoy*',
    'amın* koy*', 'amın* kod*', 'amın* goy*', 'amına* koy*',
    'yarak*', 'yarağ*', 'yarra*', 'dalyarak*', 'dalyarağ*', 'dalyarrak*', 'dalyarrağ*',
    'taşak*', 'taşağ*', 'taşşak*', 'taşşağ*',
    'göt*', '!götür*', '!göteborg*', '!götik*',
    'ana* sik*', 'anan* sik*', 'avrad* sik*', 'bacı* sik*', 'sülale* sik*',
    '# --- ağır hakaretler / argo ---',
    'orospu*', 'orosbu*', 'orspu*', 'oruspu*', 'oç', 'orospu* çocu*',
    'piç*', 'kahpe*', 'kaltak*', 'kaltağ*', 'pezevenk*', 'pezeveng*', 'puşt*', 'ibne*', 'gavat*', 'yavşak*', 'yavşağ*',
    'sürtük*', 'sürtüğ*', 'kancık*', 'kancığ*', 'şıllık*', 'şıllığ*', 'kevaşe*', 'dürzü*',
    '# --- İngilizce ---',
    'fuck*', 'motherfuck*', 'shit*', 'bullshit*', 'bitch*', 'asshole*', 'dick', 'dickhead*', 'cunt*',
    'cock', 'cocksuck*', 'pussy*', 'whore*', 'slut*', 'wanker*', 'twat*', 'goddamn*',
    'nigger*', 'nigga*', 'faggot*', 'fag'
  ]).join('\n');
  // Hakaretler (istege bagli; Sansur sekmesinde acilir/kapanir)
  const INSULT_LIST = HELP.concat([
    '# --- hakaretler (isteğe bağlı) ---',
    'gerizekalı*', 'geri zekalı*', 'salak*', 'aptal*', 'mal', 'malsın*', 'yalak', 'yalaklar*',
    '!mal sahib*', '!mal varlığ*', '!mal mülk*', '!mal müdür*', '!mal alım*', '!mal satış*', 'ahmak*', 'budala*', 'dangalak*',
    'angut*', 'embesil*', 'avanak*', 'enayi*', 'mankafa*', 'beyinsiz*', 'denyo*', 'dallama*', 'zibidi*',
    'lavuk*', 'hödük*', 'şerefsiz*', 'serefsiz*', 'namussuz*', 'haysiyetsiz*', 'onursuz*', 'terbiyesiz*',
    'fahişe*', 'bok', 'boktan*', 'boku', 'bokunu', 'çük*',
    'idiot*', 'stupid*', 'moron*', 'retard*', 'dumbass*', 'bastard*',
    '# --- çok yaygın argo, istersen aç ---',
    '# lan', '# ulan'
  ]).join('\n');

  function trLower(s) {
    return String(s).replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
  }
  // Kelimenin sadece harf/rakam/* kismi (noktalama, kesme, tire atilir)
  function cleanWord(w) {
    return trLower(w).normalize('NFC').replace(/[^\p{L}\p{N}*]/gu, '');
  }

  function parseRules(text) {
    const rules = [];
    for (let line of String(text || '').split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === '#') continue;
      const neg = line[0] === '!';
      if (neg) line = line.slice(1).trim();
      const toks = line.split(/\s+/).map((tk) => ({ root: cleanWord(tk.replace(/\*+$/, '')), prefix: /\*$/.test(tk) })).filter((tk) => tk.root);
      if (!toks.length) continue;
      if (toks.length === 1) rules.push({ root: toks[0].root, prefix: toks[0].prefix, neg });
      else rules.push({ parts: toks, neg }); // ifade: art arda kelimeler
    }
    return rules;
  }

  const hit = (r, w) => (r.prefix ? w.startsWith(r.root) : w === r.root);
  const PHRASE_GAP = 0.6; // ifadedeki kelimeler arasi en fazla bosluk (sn)

  // Uzatilmis yazim: "ammına" -> "amına", "siktirrr" -> "siktir", "fuuuck" -> "fuck"
  const collapse = (w) => w.replace(/(\p{L})\1+/gu, '$1');

  // Whisper bazen kufuru kendisi yildizlar ("s***"): onu da kufur say.
  // Kelime hem oldugu gibi hem harf tekrarlari sadelestirilerek denenir; istisna ikisinden birine uyarsa kufur degildir.
  function isProfane(word, rules) {
    const raw = String(word || '');
    if (/\p{L}\*+/u.test(raw)) return true;
    const w = cleanWord(raw).replace(/\*/g, '');
    if (!w) return false;
    const forms = [w, collapse(w)];
    let pos = false;
    for (const r of rules) {
      if (r.parts || !forms.some((f) => hit(r, f))) continue;
      if (r.neg) return false;
      pos = true;
    }
    return pos;
  }

  // Kelime listesinde kufurleri isaretler. Ifade kurallari ("amına koyayım", "geri zekalı") art arda
  // soylenen kelimelerin hepsini isaretler; istisna ifadeler (!...) eslesen kelimelerin isaretini kaldirir.
  function findProfane(words, rules) {
    const flags = words.map((w) => isProfane(w.text, rules));
    const phrases = rules.filter((r) => r.parts);
    if (!phrases.length) return flags;
    const forms = words.map((w) => { const c = cleanWord(w.text).replace(/\*/g, ''); return [c, collapse(c)]; });
    const unflag = new Set();
    for (const r of phrases) {
      const n = r.parts.length;
      for (let i = 0; i + n <= words.length; i++) {
        let ok = true;
        for (let k = 0; k < n && ok; k++) {
          if (k > 0 && words[i + k].s - words[i + k - 1].e > PHRASE_GAP) ok = false;
          else if (!forms[i + k].some((f) => f && hit(r.parts[k], f))) ok = false;
        }
        if (!ok) continue;
        for (let k = 0; k < n; k++) { if (r.neg) unflag.add(i + k); else flags[i + k] = true; }
      }
    }
    unflag.forEach((i) => { flags[i] = false; });
    return flags;
  }

  // "siktir," -> "s*****,"  (bas/son noktalama korunur)
  function maskWord(word) {
    const m = String(word).match(/^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}*]*)$/u);
    if (!m || !m[2]) return word;
    const core = [...m[2]];
    return m[1] + core[0] + '*'.repeat(Math.max(1, core.length - 1)) + m[3];
  }

  // Whisper'in sessizlikte uydurdugu bilinen Turkce/Ingilizce kaliplar (YouTube altyazi artiklari)
  const HALLUCINATIONS = [/altyaz[ıi]\s*m\.?\s*k\.?/i, /alt\s*yaz[ıi].*(haz[ıi]rla|taraf[ıi]ndan)/i, /subtitles?\s+by/i];
  // Gercekten de soylenebilen kaliplar: yalnizca model duydugundan emin degilse uydurma sayilir
  const SAYABLE = [/izledi[ğg]iniz\s+i[çc]in\s+te[şs]ekk[üu]r/i, /abone\s+olmay[ıi]\s+unutmay[ıi]n/i, /thanks?\s+(you\s+)?for\s+watching/i];
  const SURE = 0.6;
  // near: hemen oncesinde / sonrasinda konusma var. Uydurma kalip sessizligin ortasinda cikar; konusmanin icindeyse kisik sesle gercekten soylenmistir
  const NEAR_SEC = 3;
  function isHallucination(text, words, near) {
    const t = trLower(text || ''); // "İ" /i ile "i" sayilmiyor, once kucult
    if (HALLUCINATIONS.some((re) => re.test(t))) return true;
    if (!SAYABLE.some((re) => re.test(t)) || (near && /abone/.test(t))) return false;   // 'izlediğiniz için teşekkürler' en sik uydurulan kaliptir: ona yakinlik yetmez
    const ps = (words || []).map((w) => w.p).filter((p) => Number.isFinite(p));
    return !ps.length || ps.reduce((a, p) => a + p, 0) / ps.length < SURE;
  }

  // Whisper segmentlerini duz kelime listesine cevirir (medya zamani). seg: segment numarasi.
  // ms/me: orijinal medya zamani (timeline'a tasindiktan sonra da dinleme icin kalir)
  function flattenWords(segs, offset, lang, detected) {
    const out = [];
    const off = offset || 0;
    segs.forEach((g, gi) => {
      const a = segs[gi - 1], b = segs[gi + 1], talk = (x) => !!x && !HALLUCINATIONS.concat(SAYABLE).some((re) => re.test(trLower(x.t || x.text || '')));
      if (isHallucination(g.t || g.text, g.words, (talk(a) && g.s - a.e < NEAR_SEC) || (talk(b) && b.s - g.e < NEAR_SEC))) return;
      const ws = g.words && g.words.length ? g.words : [{ s: g.s, e: g.e, w: g.t || g.text || '', p: 1 }];
      let prev = null;
      for (const w of ws) {
        if (!w.w || !(w.e > w.s - 1e-9)) continue;
        const s = w.s + off, e = Math.max(w.e, w.s + 0.02) + off, p = w.p === undefined ? 1 : w.p;
        // "10" + ".000" de birlesir. Whisper "NPC" + "'ler", "n" + "'olur", "," gibi parcalari ayri verir: onceki kelimeye yapistir
        if (prev && (GLUE.test(w.w) || (/\d$/.test(prev.text) && /^[.,]\d/.test(w.w)))) {
          prev.text += w.w; prev.e = Math.max(prev.e, e); prev.me = prev.e; prev.p = Math.min(prev.p, p);
          continue;
        }
        if (PUNCT_ONLY.test(w.w)) continue; // segment basinda tek basina "..." / "," : bos altyazi satiri olmasin
        prev = { s, e, ms: s, me: e, text: w.w, p, seg: gi };
        out.push(prev);
      }
    });
    fixTitleCase(out, isTurkish(lang, out.map((w) => w.text).join(' '), detected));
    return DICT.length ? applyDict(out, DICT) : out;
  }

  // Altyazi dili: Turkce buyuk/kucuk harf kurallari (i -> İ, ı -> I) yalnizca Turkcede. lang verilmezse Turkce (eski
  // davranis). 'auto' secildiyse once Whisper'in buldugu dil kullanilir (resolveLang: fw_transcribe ciktisindaki
  // "lang"); o da yoksa yedek: metinde Turkceye ozgu harf (ğ ı İ ş) ya da sik Turkce kelimeler (bir, ve, bu...) varsa Turkce.
  // Diger dillerde duz toUpperCase.
  const TR_ONLY = /[ğĞıİşŞ]/;
  const TR_WORDS = new Set(['bir', 've', 'bu', 'çok', 'ne', 'için']);
  const TR_WORD_MIN = 2, TR_WORD_SHARE = 0.04;
  function looksTurkish(sample) {
    const s = String(sample || '');
    if (TR_ONLY.test(s)) return true;
    const ws = s.replace(/İ/g, 'i').toLowerCase().match(/\p{L}+/gu) || [];
    const hits = ws.filter((w) => TR_WORDS.has(w)).length;
    return hits >= TR_WORD_MIN && hits / ws.length >= TR_WORD_SHARE;
  }
  // Panelde secilen dil + Whisper'in buldugu dil -> kullanilacak dil. Yalnizca 'auto' iken bulunan dil gecerli olur.
  function resolveLang(lang, detected) {
    const d = String(detected || '').trim().toLowerCase();
    return lang === 'auto' && /^[a-z]{2,3}$/.test(d) ? d : lang;
  }
  function isTurkish(lang, sample, detected) {
    const l = resolveLang(lang, detected);
    if (!l || l === 'tr') return true;
    if (l === 'auto') return looksTurkish(sample);
    return false;
  }
  const upperFor = (t, tr) => (tr ? String(t).toLocaleUpperCase('tr') : String(t).toUpperCase());

  // Whisper bazen bir segmentin Her Kelimesini Buyuk Harfle yazar. Boyle segmentlerde kelimeler kucultulur;
  // videonun normal segmentlerinde cumle ortasinda buyuk yazilan kelimeler (isimler: Samet, GTA) ve tamami
  // buyuk kisaltmalar korunur.
  const PUNCT_ONLY = /^[\s.,!?;:…\-–—"'’()\[\]]+$/;
  const TITLE_MIN_WORDS = 3, TITLE_RATIO = 0.7;
  const startsUpper = (t) => /^\p{Lu}/u.test(t);
  const isAcronym = (t, tr) => { const l = t.replace(/[^\p{L}]/gu, ''); return l.length >= 2 && l === upperFor(l, tr); };
  function fixTitleCase(words, tr) {
    const bySeg = new Map();
    for (const w of words) { if (!bySeg.has(w.seg)) bySeg.set(w.seg, []); bySeg.get(w.seg).push(w); }
    const titled = new Set(), names = new Set();
    for (const [seg, ws] of bySeg) {
      const rest = ws.slice(1).filter((w) => /\p{L}/u.test(w.text));
      const up = rest.filter((w) => startsUpper(w.text) && !isAcronym(w.text)).length;
      if (rest.length >= TITLE_MIN_WORDS - 1 && up / rest.length >= TITLE_RATIO) titled.add(seg);
    }
    if (!titled.size) return;
    for (const [seg, ws] of bySeg) {
      if (titled.has(seg)) continue;
      ws.forEach((w, i) => {
        if (i > 0 && startsUpper(w.text) && !SENT_END.test(ws[i - 1].text)) names.add(cleanWord(w.text));
      });
    }
    for (const w of words) {
      if (!titled.has(w.seg) || !startsUpper(w.text) || isAcronym(w.text, tr) || names.has(cleanWord(w.text))) continue;
      const c = w.text.charAt(0);
      w.text = (!tr ? c.toLowerCase() : c === 'I' ? 'ı' : c === 'İ' ? 'i' : c.toLocaleLowerCase('tr')) + w.text.slice(1);
    }
  }

  const GLUE = /^(['’][\p{L}]|[.,!?;:…)\]]+$)/u;
  const SENT_END = /[.!?…]$/;
  // Satir / cumle basi buyuk harf (Turkce: i -> İ, ı -> I; baska dillerde i -> I); maskeli/rakamli kelimeye dokunmaz
  function capFirst(t, tr) {
    const c = t.charAt(0);
    if (!/\p{Ll}/u.test(c)) return t;
    if (tr === false) return c.toUpperCase() + t.slice(1);
    return (c === 'i' ? 'İ' : c === 'ı' ? 'I' : c.toUpperCase()) + t.slice(1);
  }
  // Kelimelerden altyazi satirlari (timeline zamani, sirali kelimeler)
  // Uzunluk yuzunden bolunen cumlenin sonunda tek kelime yetim kalmasin: onceki satirin son kelimeleri
  // kisa satira tasinir ("Merhaba arkadaslar ben koreyiz" + "arkadaslar" -> "Merhaba arkadaslar ben" + "koreyiz arkadaslar").
  const ORPHAN_RATIO = 0.4;
  function balanceLines(lines, o) {
    const join = (arr) => arr.join(' ');
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1], b = lines[i];
      if (b.parts[0].seg !== a.last.seg || b.s - a.e > o.gap || o.isEnd(a.last)) continue;
      if (b.text.length >= o.maxChars * ORPHAN_RATIO || a.parts.length < 3) continue;
      while (a.parts.length > 2) {
        const w = a.parts[a.parts.length - 1], t = a.shown[a.shown.length - 1];
        const nb = t + ' ' + join(b.shown);
        if (nb.length > o.maxChars || nb.length > join(a.shown.slice(0, -1)).length) break;
        a.parts.pop(); a.shown.pop();
        b.parts.unshift(w); b.shown.unshift(t);
        if (b.e - w.s > o.maxDur) { b.parts.shift(); b.shown.shift(); a.parts.push(w); a.shown.push(t); break; }
      }
      a.text = join(a.shown); a.last = a.parts[a.parts.length - 1]; a.e = a.last.e;
      b.text = join(b.shown); b.s = b.parts[0].s;
    }
  }
  // "Ben sana arkadan gelirken vurmamisim" + "bilerek. Sen beni niye..." gibi: cumlenin son 1-3 kelimesi
  // sonraki satirin basina dusmusse cumle kendi satir(lar)ina toplanir, yeni cumle yeni satirdan baslar.
  const TAIL_MAX_WORDS = 3, TAIL_RATIO = 0.4;
  function mkLine(parts, shown) {
    return { s: parts[0].s, e: parts[parts.length - 1].e, text: shown.join(' '), parts, shown, last: parts[parts.length - 1] };
  }
  function bestSplit(parts, shown, o) {
    let best = -1, score = Infinity;
    for (let k = 1; k < parts.length; k++) {
      const l1 = shown.slice(0, k).join(' ').length, l2 = shown.slice(k).join(' ').length;
      if (l1 > o.maxChars || l2 > o.maxChars) continue;
      if (parts[k - 1].e - parts[0].s > o.maxDur || parts[parts.length - 1].e - parts[k].s > o.maxDur) continue;
      const sc = Math.abs(l1 - l2) - (/[,;:]$/.test(shown[k - 1]) ? 6 : 0); // virgulden bolmek daha dogal
      if (sc < score) { score = sc; best = k; }
    }
    return best;
  }
  function pullSentenceTails(lines, o) {
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1], b = lines[i];
      if (b.s - a.e > o.gap || o.isEnd(a.last) || b.parts[0].seg !== a.last.seg) continue;
      let k = 0;
      while (k < Math.min(TAIL_MAX_WORDS, b.parts.length - 1) && !o.isEnd(b.parts[k])) k++;
      if (k >= b.parts.length - 1 || !o.isEnd(b.parts[k])) continue;
      k++;
      if (b.shown.slice(0, k).join(' ').length > o.maxChars * TAIL_RATIO) continue;
      const parts = a.parts.concat(b.parts.slice(0, k)), shown = a.shown.concat(b.shown.slice(0, k));
      const rest = mkLine(b.parts.slice(k), b.shown.slice(k));
      const all = shown.join(' ');
      if (all.length <= o.maxChars && parts[parts.length - 1].e - parts[0].s <= o.maxDur) {
        lines.splice(i - 1, 2, mkLine(parts, shown), rest);
        continue;
      }
      const cut = bestSplit(parts, shown, o);
      if (cut < 0) continue;
      lines.splice(i - 1, 2, mkLine(parts.slice(0, cut), shown.slice(0, cut)), mkLine(parts.slice(cut), shown.slice(cut)), rest);
      i++;
    }
  }
  // Satir sonundaki tek nokta gosterilmez (YouTube altyazisi gibi); ? ! ... kalir
  const LONE_DOT = /([^.])\.$/;
  const SENT_GAP = 1.5, SEG_PAUSE = 0.5; // ayri bolum + kisa duraklama da cumle sonu sayilir
  function sentenceEnds(words) {
    const ends = new Set();
    words.forEach((w, i) => {
      const n = words[i + 1];
      if (SENT_END.test(w.text) || !n || n.s - w.e > SENT_GAP || (n.seg !== w.seg && (/^\p{Lu}/u.test(n.text) || n.s - w.e >= SEG_PAUSE))) ends.add(w);
    });
    return ends;
  }
  function buildLines(words, opts) {
    const o = Object.assign({ maxChars: 38, maxDur: 5, gap: 0.7, hold: 0.25, minDur: 0.7, mask: null, lang: '' }, opts || {});
    const tr = isTurkish(o.lang, words.map((w) => w.text).join(' '), o.detected);
    const ends = sentenceEnds(words);
    o.isEnd = (w) => ends.has(w);
    const lines = [];
    let cur = null;
    const flush = () => { if (cur && cur.parts.length) lines.push(cur); cur = null; };
    let sentStart = true, lastSeen = null;
    for (const w of words) {
      if (lastSeen && ends.has(lastSeen)) sentStart = true;
      let t = o.mask && o.mask(w) ? maskWord(w.text) : w.text;
      if (sentStart) t = capFirst(t, tr);
      sentStart = false; lastSeen = w;
      if (cur) {
        const len = cur.text.length + 1 + t.length;
        const prev = cur.last;
        const brk = len > o.maxChars || w.s - prev.e > o.gap || w.e - cur.s > o.maxDur ||
          (w.seg !== prev.seg && cur.text.length >= 8) ||
          (ends.has(prev) && cur.text.length >= o.maxChars * 0.45);
        if (brk) flush();
      }
      if (!cur) cur = { s: w.s, e: w.e, text: t, parts: [w], shown: [t], last: w }; // cumle ortasindan devam eden satir kucuk harfle baslar
      else { cur.text += ' ' + t; cur.e = w.e; cur.parts.push(w); cur.shown.push(t); cur.last = w; }
    }
    flush();
    balanceLines(lines, o);
    pullSentenceTails(lines, o);
    for (const l of lines) {
      const k = l.shown.length - 1;
      if (LONE_DOT.test(l.shown[k])) { l.shown[k] = l.shown[k].replace(LONE_DOT, '$1'); l.text = l.shown.join(' '); }
    }
    // gorunme suresi: biraz bekle, ama sonrakinin ustune binme
    for (let i = 0; i < lines.length; i++) {
      const next = i + 1 < lines.length ? lines[i + 1].s : Infinity;
      const want = Math.max(lines[i].e + o.hold, lines[i].s + o.minDur);
      lines[i].e = Math.max(lines[i].e, Math.min(want, next - 0.02));
    }
    // words: satirda gorunen haliyle (maskeli / buyuk harfli) kelimeler ve zamanlari - vurgulu altyazi icin
    return lines.map((l) => ({ s: l.s, e: l.e, text: l.text, src: l.parts, words: l.parts.map((w, i) => ({ s: w.s, e: w.e, text: l.shown[i], p: w.p })) }));
  }

  // ---------- vurgulu / animasyonlu altyazi (ASS, libass ile seffaf videoya cizilir) ----------
  const BS = String.fromCharCode(92); // ters bolu (ASS etiketleri)
  const assTime = (t) => {
    const cs = Math.max(0, Math.round(t * 100));
    const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60, c = cs % 100;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  };
  // #RRGGBB -> ASS &H00BBGGRR
  const assColor = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    const v = m ? m[1] : 'FFD400';
    return '&H00' + v.slice(4, 6) + v.slice(2, 4) + v.slice(0, 2);
  };
  const assText = (t) => String(t).replace(/[{}]/g, '').replace(new RegExp('\\' + BS, 'g'), '/');

  // Hazir altyazi stilleri. hi: aktif kelime vurgusu (color | glow | none), pop: belirme (line | word | none),
  // chunk: satiri en fazla N kelimelik parcalara boler (1 = tek kelime), box: yari saydam kutu, pos: varsayilan konum
  const ASS_PRESETS = {
    klasik: { font: 'Segoe UI Black', size: 1, hi: 'color', pop: 'line', outline: 1 },
    oyun: { font: 'Impact', size: 1.12, upper: true, hi: 'color', pop: 'word', outline: 1.7 },
    tiktok: { font: 'Arial Black', size: 1.08, upper: true, hi: 'color', pop: 'word', outline: 1.3, chunk: 3, pos: 'orta' },
    kutu: { font: 'Segoe UI Semibold', size: 0.9, hi: 'color', pop: 'none', box: true },
    neon: { font: 'Segoe UI Black', size: 1, hi: 'glow', pop: 'line', outline: 1 },
    sade: { font: 'Segoe UI Semibold', size: 0.85, hi: 'none', pop: 'none', outline: 0.6 },
    tek: { font: 'Arial Black', size: 1.5, upper: true, hi: 'none', pop: 'word', chunk: 1, outline: 1.5, pos: 'orta' }
  };
  // satiri kelime gruplarina bol (TikTok tarzi 2-3 kelime / tek kelime)
  function chunkLines(lines, n) {
    if (!n) return lines;
    const out = [];
    for (const l of lines) {
      const ws = l.words && l.words.length ? l.words : [{ s: l.s, e: l.e, text: l.text }];
      for (let i = 0; i < ws.length; i += n) {
        const part = ws.slice(i, i + n), last = i + n >= ws.length;
        out.push({ s: i === 0 ? l.s : part[0].s, e: last ? l.e : ws[i + n].s, text: part.map((w) => w.text).join(' '), words: part });
      }
    }
    return out;
  }

  // lines: buildLines ciktisi (timeline zamani, words ile). o: {w, h, font, color, size, preset, pos}
  function buildAss(lines, o) {
    const P = Object.assign({}, ASS_PRESETS.klasik, ASS_PRESETS[o.preset] || {});
    const W = Math.round(o.w || 1920), H = Math.round(o.h || 1080);
    const short = Math.min(W, H);
    const size = Math.round((o.size || 1) * P.size * (H > W ? 0.075 * W : 0.062 * H));
    const outline = P.box ? Math.max(4, Math.round(size * 0.22)) : Math.max(1, Math.round(short * 0.0045 * (P.outline || 1)));
    const shadow = P.box ? 0 : Math.max(1, Math.round(short * 0.002));
    const hi = assColor(o.color);
    const font = assText(o.font || P.font);
    const pos = !o.pos || o.pos === 'auto' ? P.pos || 'alt' : o.pos;
    const align = pos === 'ust' ? 8 : pos === 'orta' ? 5 : 2;
    const marginV = o.marginV != null ? Math.round(o.marginV) : pos === 'orta' ? (H > W ? Math.round(H * 0.18) : 0) : Math.round(H * (pos === 'ust' ? 0.06 : 0.085));
    const marginL = Math.round(o.marginL != null ? o.marginL : W * 0.06), marginR = Math.round(o.marginR != null ? o.marginR : W * 0.06);
    const outCol = P.box ? '&H60000000' : '&H00000000', backCol = P.box ? '&H60000000' : '&H64000000';
    const head = [
      '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      `Style: Coliez,${font},${size},&H00FFFFFF,&H00FFFFFF,${outCol},${backCol},-1,0,0,0,100,100,0,0,${P.box ? 3 : 1},${outline},${shadow},${align},${marginL},${marginR},${marginV},1`,
      '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
    ];
    const ev = [];
    const POP = BS + 'fscx88' + BS + 'fscy88' + BS + 't(0,140,' + BS + 'fscx100' + BS + 'fscy100)';
    const WPOP = BS + 'fscx118' + BS + 'fscy118' + BS + 't(0,110,' + BS + 'fscx100' + BS + 'fscy100)';
    const tr = isTurkish(o.lang, lines.map((l) => l.text).join(' '), o.detected);
    const show = (t) => assText(P.upper ? upperFor(t, tr) : t);
    const mark = (t) => {
      let on = '', off = '';
      if (P.hi === 'color') { on += `${BS}1c${hi}&`; off += `${BS}1c&H00FFFFFF&`; }
      if (P.hi === 'glow') { on += `${BS}1c${hi}&${BS}3c${hi}&${BS}blur4`; off += `${BS}1c&H00FFFFFF&${BS}3c&H00000000&${BS}blur0`; }
      if (P.pop === 'word') { on += WPOP; off += `${BS}fscx100${BS}fscy100`; }
      return on ? `{${on}}${show(t)}{${off}}` : show(t);
    };
    const src = chunkLines(lines, P.chunk);
    for (const l of src) {
      const ws = l.words && l.words.length ? l.words : [{ s: l.s, e: l.e, text: l.text }];
      // vurgu ve kelime animasyonu yoksa satir tek olay
      if (P.hi === 'none' && P.pop !== 'word') {
        const tags = BS + 'fad(70,90)' + (P.pop === 'line' ? POP : '');
        ev.push(`Dialogue: 0,${assTime(l.s)},${assTime(l.e)},Coliez,,0,0,0,,{${tags}}${ws.map((w) => show(w.text)).join(' ')}`);
        continue;
      }
      // kelime i vurgulu: [kelime i baslangici, sonraki kelime baslangici) - satir basi/sonu satirin kendi zamanlarina uzar
      for (let i = 0; i < ws.length; i++) {
        const a = i === 0 ? l.s : ws[i].s;
        const b = i + 1 < ws.length ? ws[i + 1].s : l.e;
        if (b - a < 0.01) continue;
        const txt = ws.map((w, j) => (j === i ? mark(w.text) : show(w.text))).join(' ');
        let tags = '';
        const first = i === 0, last = i === ws.length - 1;
        if (first || last) tags += BS + `fad(${first ? 70 : 0},${last ? 90 : 0})`;
        if (first && P.pop === 'line') tags += POP;
        ev.push(`Dialogue: 0,${assTime(a)},${assTime(b)},Coliez,,0,0,0,,${tags ? '{' + tags + '}' : ''}${txt}`);
      }
    }
    return head.concat(ev).join('\r\n') + '\r\n';
  }

  // Kesilmemesi gereken konusma araliklari (medya zamani). Dolgu kesimi aciksa "eee/ııı" kelimeleri korunmaz.
  const FILLER_WORD = /^(e+|ee+h*|ı+|i+|a+h*|ö+h*|u+h*|ü+h*|h+m+|ı+m+|m+|ee+m+|ay+)$/;
  function speechProtect(words, pad, skipFillers) {
    const iv = [];
    for (const w of words) {
      if (skipFillers && FILLER_WORD.test(cleanWord(w.text))) continue;
      iv.push([Math.max(0, w.s - pad), w.e + pad]);
    }
    iv.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const x of iv) {
      const l = out[out.length - 1];
      if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push(x.slice());
    }
    return out;
  }

  // Korumayi sesle dogrular: kesim icindeki korunan parca gercekten sessizse (Whisper kelime zamanini
  // sessizlige tasirmis) korunmaz. peakDb(a,b): araliktaki en yuksek seviye. cuts/prot normalize, sirali.
  // Donus: { cuts: korumali kesimler, rescued: korunan sn, dropped: sessiz diye korunmayan sn }
  function applyProtect(cuts, prot, peakDb, minPeak, minPiece) {
    const inter = sub2(cuts, sub2(cuts, prot)); // cuts ∩ prot
    const keep = [];
    let dropped = 0;
    for (const x of inter) {
      if (peakDb(x[0], x[1]) >= minPeak) keep.push(x); else dropped += x[1] - x[0];
    }
    const out = sub2(cuts, keep).filter(([s, e]) => e - s >= minPiece);
    const L = (l) => l.reduce((a, x) => a + x[1] - x[0], 0);
    return { cuts: out, rescued: L(cuts) - L(out), dropped };
  }
  // A - B (ikisi de sirali, ortusmesiz)
  function sub2(A, B) {
    const out = [];
    let j = 0;
    for (const [s, e] of A) {
      while (j < B.length && B[j][1] <= s) j++;
      let cur = s;
      for (let k = j; k < B.length && B[k][0] < e; k++) {
        if (B[k][0] > cur) out.push([cur, B[k][0]]);
        cur = Math.max(cur, B[k][1]);
        if (cur >= e) break;
      }
      if (cur < e) out.push([cur, e]);
    }
    return out;
  }

  // Sansur araligi: kelime + pay; cok uzun kelime zamani (Whisper hatasi) kirpilir
  function censorRange(w, padSec) {
    const MAXW = 1.4;
    let s = w.s, e = w.e;
    if (e - s > MAXW) s = e - MAXW;
    return [Math.max(0, s - padSec), e + padSec];
  }

  // Kufur zamanini Silero VAD konusma parcasina oturtur (Whisper kelime sinirlari kayabiliyor).
  // speech: sirali [[s,e]] (ayni zaman tabani). Ortusme yoksa kelime oldugu gibi kalir.
  function snapToSpeech(w, speech) {
    let best = null, bo = 0;
    for (const seg of speech || []) {
      if (seg[0] >= w.e) break;
      const o = Math.min(seg[1], w.e) - Math.max(seg[0], w.s);
      if (o > bo) { bo = o; best = seg; }
    }
    if (!best) return { s: w.s, e: w.e, snapped: false };
    const s = Math.max(w.s, best[0]);
    let e = Math.min(w.e, best[1]);
    if (best[1] > e && best[1] - e < 0.35) e = best[1]; // uzatilan son hece ("amınaaa")
    return e - s >= 0.08 ? { s, e, snapped: true } : { s: w.s, e: w.e, snapped: false };
  }

  // Ayni medya ani timeline'da birden cok yerde olabilir (kopya klip, bastaki fragman): bir kez dinlenir
  function uniqueMoments(words) {
    const seen = new Set();
    return words.filter((w) => { const k = `${w.key}|${w.ms.toFixed(3)}|${w.me.toFixed(3)}`; return !seen.has(k) && seen.add(k); });
  }

  // Ilk gecisteki aday kufurleri, kisa pencerede yeniden dinlenen sonuclarla eslestirir.
  // cands: [{s,e,...}] (medya zamani), wins: [{words:[{s,e,w,p}]}] (cands ile ayni sirada).
  // Donus: her aday icin {s,e,text,p,confirmed} + pencerede bulunan yeni kufurler (extra: true)
  function matchRefined(cands, wins, rules) {
    const out = [];
    const used = new Set();
    const heard = cands.map((c, i) => {
      const words = ((wins[i] && wins[i].words) || []).map((w) => ({ s: w.s, e: w.e, text: w.w, p: w.p, id: `${c.key}|${w.s.toFixed(2)}|${w.w}` }));
      const flags = findProfane(words, rules);
      return words.filter((_, j) => flags[j]);
    });
    // Yakin kufurler ayni pencereyi paylasir: once BUTUN adaylar, en yakin ciftten baslayarak eslesir. Sirayla eslenince
    // duyulmayan aday komsusunun kelimesini aliyor, kendi yeri sansursuz kaliyordu.
    const pairs = [], match = new Map();
    cands.forEach((c, i) => heard[i].forEach((w) => pairs.push({ i, w, d: Math.abs((w.s + w.e) / 2 - (c.s + c.e) / 2) })));
    pairs.sort((a, b) => a.d - b.d);
    for (const { i, w } of pairs) {
      if (match.has(i) || used.has(w.id)) continue;
      match.set(i, w); used.add(w.id);
    }
    cands.forEach((c, i) => {
      const w = match.get(i);
      out.push(w ? Object.assign({}, c, { s: w.s, e: w.e, text: w.text, p: Math.max(c.p, w.p), confirmed: true }) : Object.assign({}, c, { confirmed: false }));
    });
    cands.forEach((c, i) => {
      heard[i].forEach((w) => { // pencerede ilk geciste kacan kufur
        if (used.has(w.id)) return;
        if (out.some((o) => o.key === c.key && Math.min(o.e, w.e) - Math.max(o.s, w.s) > 0)) return;
        used.add(w.id);
        out.push(Object.assign({}, c, { s: w.s, e: w.e, ms: w.s, me: w.e, text: w.text, p: w.p, confirmed: true, extra: true }));
      });
    });
    return out.sort((a, b) => a.s - b.s);
  }

  // Yakin araliklari birlestirir (ayni klipte ust uste anahtar kare olmasin)
  function mergeRanges(list, gap) {
    const a = list.map((x) => [x[0], x[1]]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const x of a) {
      const l = out[out.length - 1];
      if (l && x[0] <= l[1] + gap) l[1] = Math.max(l[1], x[1]); else out.push(x);
    }
    return out;
  }

  const isFillerWord = (t) => FILLER_WORD.test(cleanWord(t));

  // ---------- duzeltme sozlugu ("Zannet = Samet") ----------
  // Her satir: yanlis = dogru (ayrac: =, =>, ->, →). Sol taraf bir ya da birkac kelime olabilir.
  // Eslesme buyuk/kucuk harf ve noktalama duyarsiz; kelimenin eki ve noktalamasi korunur (Zannet'e! -> Samet'e!).
  // # ile baslayan satir aciklamadir.
  const DICT_SPLIT = /\s*(?:=>|->|→|=)\s*/;
  function parseDict(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line[0] === '#') continue;
      const m = line.split(DICT_SPLIT);
      if (m.length !== 2 || !m[0].trim() || !m[1].trim()) continue;
      const from = m[0].trim().split(/\s+/).map(cleanWord).filter(Boolean);
      if (from.length) out.push({ from, to: m[1].trim() });
    }
    return out.sort((a, b) => b.from.length - a.from.length); // uzun ifade once
  }
  // Kelimeyi govde + kesmeli ek + sondaki noktalama olarak ayirir
  function splitWord(text) {
    const m = /^(.*?)(['’][\p{L}]+)?([^\p{L}\p{N}*]*)$/u.exec(String(text));
    return { base: cleanWord(m[1]), suffix: m[2] || '', tail: m[3] || '' };
  }
  function applyDict(words, dict) {
    if (!dict || !dict.length || !words.length) return words;
    const parts = words.map((w) => splitWord(w.text));
    const out = [];
    for (let i = 0; i < words.length;) {
      let hit = null;
      for (const r of dict) {
        const n = r.from.length;
        if (i + n > words.length) continue;
        let ok = true;
        for (let k = 0; k < n && ok; k++) {
          // ara kelimelerde ek / noktalama olmamali, sadece sondakinde olabilir
          ok = parts[i + k].base === r.from[k] && (k === n - 1 || (!parts[i + k].suffix && !parts[i + k].tail));
        }
        if (ok) { hit = r; break; }
      }
      if (!hit) { out.push(words[i]); i++; continue; }
      const n = hit.from.length, first = words[i], last = words[i + n - 1], lp = parts[i + n - 1];
      let to = /['’]/.test(hit.to) ? hit.to : hit.to + lp.suffix;
      if (/^\p{Lu}/u.test(first.text) && /^\p{Ll}/u.test(to)) to = to.charAt(0).toLocaleUpperCase('tr') + to.slice(1);
      const w = Object.assign({}, first, { e: last.e, text: to + lp.tail, p: 1, fixed: true });
      if (last.me !== undefined) w.me = last.me;
      out.push(w);
      i += n;
    }
    return out;
  }
  let DICT = [];
  const setDict = (text) => { DICT = parseDict(text); return DICT.length; };
  // Iki kelimenin harf farki (Levenshtein)
  function editDistance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // Sozluk yalnizca yanlis duyulan OZEL ISIMLERI ogrenir (Zannet -> Samet, Koreyiz -> Coliez): duzeltilen kelime buyuk
  // harfle yazilmissa. Kucuk harfli degisiklikler (ve -> ama, oluyor -> duruyor) o cumleye ozeldir, her videoya
  // uygulanacak kurala donusmemeli. Satirin ilk kelimesi cumle basi oldugu icin zaten buyuk yazilir: orada ayrica
  // harf benzerligi aranir.
  const LEARN_MIN_LEN = 3, LEARN_MAX_DIFF = 0.6;
  const soundsAlike = (a, b) => editDistance(a, b) / Math.max(a.length, b.length) <= LEARN_MAX_DIFF;
  // Duzeltme ekraninda degistirilen tek kelimeler sozluge eklenecek ciftler olarak doner
  function learnPairs(oldWords, newText) {
    const nw = String(newText).split(/\s+/).filter(Boolean);
    if (nw.length !== oldWords.length) return [];
    const out = [];
    oldWords.forEach((w, i) => {
      const a = splitWord(w.text), b = splitWord(nw[i]);
      if (a.base.length < LEARN_MIN_LEN || !b.base || a.base === b.base || /[\d*]/.test(a.base + b.base)) return;
      if (!/^\p{Lu}/u.test(nw[i]) || (i === 0 && !soundsAlike(a.base, b.base))) return;
      // ek eskide de varsa (Zannet'e -> Samet'e) govde ogrenilir; yoksa yazilan hali (listeri -> Lester'i)
      let to = nw[i].replace(/[^\p{L}\p{N}'’]+$/u, '');
      if (a.suffix) to = to.replace(/['’][\p{L}]+$/u, '');
      if (to) out.push(`${a.base} = ${to}`);
    });
    return out;
  }
  function addToDict(text, pairs) {
    const have = new Set(parseDict(text).map((r) => r.from.join(' ')));
    const add = pairs.filter((p) => { const k = parseDict(p)[0]; return k && !have.has(k.from.join(' ')) && have.add(k.from.join(' ')); });
    if (!add.length) return text;
    return (String(text || '').replace(/\s+$/, '') + (text && text.trim() ? '\n' : '') + add.join('\n') + '\n');
  }

  const api = { parseDict, applyDict, setDict, learnPairs, addToDict, isFillerWord, ASS_PRESETS, chunkLines, buildAss, assColor, DEFAULT_LIST, INSULT_LIST, snapToSpeech, uniqueMoments, matchRefined, applyProtect, findProfane, isHallucination, mergeRanges, trLower, cleanWord, parseRules, isProfane, maskWord, flattenWords, buildLines, speechProtect, censorRange, isTurkish, looksTurkish, resolveLang, upperFor };
  root.ACSPEECH = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
