// Coliez AutoCut - Araclar sekmesinin saf mantigi (Premiere/DOM bagimsiz, node ile test edilir).
// Bolumler, tekrar edilen cumleler, viral anlar, zoom anlari, kamera gecisi, SRT okuma.
(function (root) {
  'use strict';

  // ---------- metin yardimcilari ----------
  const trLower = (s) => String(s).replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
  const tokens = (text) => trLower(text).replace(/[^\p{L}\p{N}\s*]+/gu, ' ').split(/\s+/).filter(Boolean);

  // Basliklara ve konu tespitine katkisi olmayan kelimeler (TR + EN + oyun/sohbet dolgulari)
  const STOP = new Set((
    've veya ile ama fakat ancak bir iki bu şu o bunu şunu onu bunlar şunlar onlar buna şuna ona bunun şunun onun ' +
    'da de ki mi mı mu mü ne neden niye nasıl nerede nere hangi kim kime kimi ya yani işte hani şey şeyi şeyler ' +
    'çok daha en az biraz gibi için kadar sonra önce şimdi zaten artık hep her hiç bile sadece hemen tekrar ' +
    'var yok ben sen biz siz beni seni bizi sizi bana sana bize size benim senin bizim sizin kendi kendine ' +
    'olan olarak oldu olur olsun olmuş olacak oluyor değil evet hayır tamam peki hadi haydi bak baksana ' +
    'aga abi abla kanka kardeş lan ulan oha vay ay of off yaa ya yaaa he hee hı hm hmm eee ıı aa ah oh ' +
    'diyor dedi demek dedim diye gel git geldi gitti yap yaptı yapıyor yapalım yapacağız olmaz olur ' +
    'mesela acaba belki galiba sanki aslında gerçekten resmen falan filan neyse herhalde böyle şöyle öyle ' +
    'burada şurada orada buraya şuraya oraya burası şurası orası buradan oradan içinde üstüne altına ' +
    'the a an and or but to of in on at for with is are was were be it this that i you he she we they ' +
    'my your me so just like yeah ok okay oh no yes what how why'
  ).split(/\s+/));
  const content = (text) => tokens(text).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w) && !w.includes('*'));

  const cap = (w) => {
    const c = w.charAt(0);
    return (c === 'i' ? 'İ' : c === 'ı' ? 'I' : c.toUpperCase()) + w.slice(1);
  };
  const ytTime = (sec) => {
    const t = Math.max(0, Math.floor(sec)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    const p2 = (n) => (n < 10 ? '0' : '') + n;
    return h ? `${h}:${p2(m)}:${p2(s)}` : `${m}:${p2(s)}`;
  };

  function cosine(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (const [k, v] of a) { na += v * v; if (b.has(k)) dot += v * b.get(k); }
    for (const v of b.values()) nb += v * v;
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  }
  // words: her satirin content() listesi (satir basina bir kez hesaplanir)
  function bag(words, i0, i1) {
    const m = new Map();
    for (let i = Math.max(0, i0); i < Math.min(words.length, i1); i++) {
      for (const w of words[i]) m.set(w, (m.get(w) || 0) + 1);
    }
    return m;
  }

  // ---------- YouTube bolumleri ----------
  // lines: [{s,e,text}] (timeline zamani, sirali). total: video suresi (sn).
  // density: 'az' | 'normal' | 'cok'. Donus: [{s, title}] (ilki 0:00) ya da [] (video kisa).
  const CH_TARGET_SEC = { az: 300, normal: 180, cok: 100 };
  const YT_MIN_CHAPTERS = 3, YT_MIN_LEN = 10, CH_WINDOW = 6;
  function chapters(lines, total, density) {
    const dur = Math.max(total || 0, lines.length ? lines[lines.length - 1].e : 0);
    if (dur < YT_MIN_CHAPTERS * YT_MIN_LEN * 2 || lines.length < YT_MIN_CHAPTERS * 2) return [];
    const want = Math.max(YT_MIN_CHAPTERS, Math.min(40, Math.round(dur / (CH_TARGET_SEC[density] || CH_TARGET_SEC.normal))));
    const minLen = Math.max(YT_MIN_LEN, dur / (want * 2.5));
    const cands = [], words = lines.map((l) => content(l.text));
    for (let i = 1; i < lines.length; i++) {
      const gap = Math.max(0, lines[i].s - lines[i - 1].e);
      const lex = 1 - cosine(bag(words, i - CH_WINDOW, i), bag(words, i, i + CH_WINDOW));
      cands.push({ t: lines[i].s, i, score: 0.6 * lex + 0.4 * Math.min(1, gap / 3) });
    }
    cands.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const c of cands) {
      if (picked.length >= want - 1) break;
      if (c.t < minLen || dur - c.t < minLen) continue;
      if (picked.some((p) => Math.abs(p.t - c.t) < minLen)) continue;
      picked.push(c);
    }
    picked.sort((a, b) => a.t - b.t);
    const starts = [{ t: 0, i: 0 }].concat(picked);
    // basliklar: bolumde sik, diger bolumlerde seyrek gecen kelimeler (tf-idf)
    const bags = starts.map((st, k) => bag(words, st.i, k + 1 < starts.length ? starts[k + 1].i : lines.length));
    const df = new Map();
    for (const b of bags) for (const w of b.keys()) df.set(w, (df.get(w) || 0) + 1);
    return starts.map((st, k) => {
      const ranked = [...bags[k]].map(([w, n]) => [w, n * Math.log(1 + bags.length / df.get(w))]).sort((a, b) => b[1] - a[1]);
      const top = ranked.slice(0, 3).map(([w]) => cap(w));
      return { s: st.t, title: top.length ? top.join(' ') : `Bölüm ${k + 1}` };
    });
  }
  const chaptersText = (list) => list.map((c, k) => `${ytTime(k === 0 ? 0 : c.s)} ${c.title}`).join('\n');

  // ---------- tekrar edilen cumleler / yarim kalan baslangiclar ----------
  function lcs(a, b) {
    const dp = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      let prev = 0;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
        prev = tmp;
      }
    }
    return dp[b.length];
  }
  // lines: cumle benzeri satirlar. Donus: [{s, e, text, again, sim, kind:'tekrar'|'yarim'}]
  // [s, e): kesilecek aralik (ilk deneme + aradaki laf), e: tekrarin basi.
  const REP_LOOKAHEAD = 3, REP_MAX_GAP = 20, REP_MIN_TOKENS = 3, REP_SIM = 0.7, REP_KEEP_BEFORE = 0.08;
  function repeats(lines) {
    const toks = lines.map((l) => tokens(l.text));
    const out = [];
    let i = 0;
    while (i < lines.length) {
      let hit = null;
      for (let j = i + 1; j <= i + REP_LOOKAHEAD && j < lines.length; j++) {
        if (lines[j].s - lines[i].e > REP_MAX_GAP) break;
        const a = toks[i], b = toks[j];
        if (a.length < 2 || b.length < 2) continue;
        const prefix = a.length < b.length && a.length >= 2 && a.every((w, k) => w === b[k]);
        const sim = (2 * lcs(a, b)) / (a.length + b.length);
        if (prefix && j === i + 1) { hit = { j, sim: 1, kind: 'yarim' }; break; }
        if (a.length >= REP_MIN_TOKENS && sim >= REP_SIM) { hit = { j, sim, kind: 'tekrar' }; break; }
      }
      if (hit) {
        const e = Math.max(lines[i].s, lines[hit.j].s - REP_KEEP_BEFORE);
        out.push({ s: lines[i].s, e, text: lines[i].text, again: lines[hit.j].text, sim: Math.round(hit.sim * 100), kind: hit.kind });
        i = hit.j;
      } else i++;
    }
    return out;
  }

  // ---------- viral / en iyi anlar ----------
  const HYPE = new Set(('oha vay yok artık lan ulan aga abi ne nasıl hadi koş kaç öldü öldüm öl efsane inanılmaz olamaz ' +
    'aman eyvah yuh haha hahaha ahaha kahkaha bak geliyor gel gitti bitti kazandık kaybettik helal vur patla nooo noo ' +
    'yes wow omg what').split(/\s+/));
  // words: timeline kelimeleri [{s,e,text}]; loud(t0,t1) -> 0..1 yuksek ses orani (opsiyonel); curse(w) -> bool
  // Donus: en iyi n an [{s, e, score (0-100), text}]
  function highlights(words, total, opts) {
    const o = Object.assign({ len: 45, n: 5, step: 5, loud: null, curse: null }, opts || {});
    const dur = Math.max(total || 0, words.length ? words[words.length - 1].e : 0);
    if (dur < o.len || !words.length) return [];
    const wins = [];
    let lo = 0;
    for (let t = 0; t + o.len <= dur + 0.01; t += o.step) {
      while (lo < words.length && words[lo].s < t) lo++;
      let n = 0, hype = 0, curse = 0;
      for (let k = lo; k < words.length && words[k].s < t + o.len; k++) {
        n++;
        const w = trLower(words[k].text).replace(/[^\p{L}]/gu, '');
        if (HYPE.has(w) || /^(a?ha){2,}$/.test(w)) hype++;
        if (o.curse && o.curse(words[k])) curse++;
      }
      const loud = o.loud ? o.loud(t, t + o.len) : 0;
      wins.push({ s: t, e: t + o.len, rate: n / o.len, hype, curse, loud });
    }
    const z = (key) => {
      const v = wins.map((w) => w[key]), m = v.reduce((a, x) => a + x, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, x) => a + (x - m) * (x - m), 0) / v.length) || 1;
      return (x) => (x - m) / sd;
    };
    const zr = z('rate'), zh = z('hype'), zc = z('curse'), zl = z('loud');
    for (const w of wins) w.raw = zr(w.rate) + 1.5 * zh(w.hype) + 1.2 * zc(w.curse) + 1.3 * zl(w.loud);
    const sorted = wins.slice().sort((a, b) => a.raw - b.raw);
    const rank = new Map(sorted.map((w, k) => [w, k / Math.max(1, sorted.length - 1)]));
    const best = [];
    for (const w of wins.slice().sort((a, b) => b.raw - a.raw)) {
      if (best.length >= o.n) break;
      if (best.some((b) => w.s < b.e && b.s < w.e)) continue;
      best.push(w);
    }
    return best.map((w) => {
      const ws = words.filter((x) => x.s >= w.s && x.s < w.e);
      // pencereyi kelime sinirina oturt (cumle ortasinda baslamasin)
      const s = ws.length ? Math.max(0, ws[0].s - 0.3) : w.s;
      const e = ws.length ? Math.min(dur, ws[ws.length - 1].e + 0.5) : w.e;
      return { s, e, score: Math.round(60 + 39 * rank.get(w)), text: ws.slice(0, 14).map((x) => x.text).join(' ') };
    });
  }

  // ---------- viral skor (Shorts icin mutlak puan + karar + nedenler) ----------
  // Puan parcalari (toplam 100): kanca 25, enerji 20, tepki 20, tempo 15, akis (olu an yok) 10, uzunluk 10.
  const VS_HOOK_SEC = 3, VS_USE = 75, VS_OK = 55, VS_GAP = 2;
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const isHype = (t) => { const w = trLower(t).replace(/[^\p{L}]/gu, ''); return HYPE.has(w) || /^(a?ha){2,}$/.test(w); };
  // o: {words (bu anin kelimeleri, timeline zamani), s, e, loud(t0,t1) -> 0..1, curse(w) -> bool}
  // Donus: {score, verdict: 'use'|'ok'|'weak', parts: {hook, energy, react, pace, flow, length}, good: [{t, x}], bad: [{t, x}]} (t: sabit metin, x: sayi)
  function viralScore(o) {
    const ws = o.words || [], dur = Math.max(0.1, o.e - o.s), loud = o.loud || (() => 0);
    const good = [], bad = [];
    const first = ws.filter((w) => w.s < o.s + VS_HOOK_SEC);
    const hookHit = first.some((w) => isHype(w.text) || /[!?]/.test(w.text));
    const hookLoud = loud(o.s, o.s + VS_HOOK_SEC);
    const hook = Math.round(25 * clamp01((hookHit ? 0.55 : 0) + (first.length >= 4 ? 0.2 : first.length / 20) + hookLoud * 0.6));
    if (hook >= 18) good.push({ t: 'Güçlü başlangıç (ilk 3 sn)' }); else if (hook < 10) bad.push({ t: 'İlk 3 saniye zayıf' });
    const en = loud(o.s, o.e);
    const energy = Math.round(20 * clamp01(en * 2.5));
    if (energy >= 14) good.push({ t: 'Yüksek ses / tepki enerjisi' }); else if (energy < 6) bad.push({ t: 'Sesi sakin' });
    const hype = ws.filter((w) => isHype(w.text)).length, perMin = (hype * 60) / dur;
    const react = Math.round(20 * clamp01(perMin / 10));
    if (react >= 14) good.push({ t: 'Çok heyecan / kahkaha' }); else if (react < 5) bad.push({ t: 'Az tepki' });
    const rate = ws.length / dur;
    const pace = Math.round(15 * (rate >= 2 && rate <= 4.2 ? 1 : rate < 2 ? clamp01(rate / 2) : clamp01(1 - (rate - 4.2) / 3)));
    if (pace >= 12) good.push({ t: 'Akıcı konuşma temposu' }); else if (rate < 1.2) bad.push({ t: 'Konuşma az' });
    let gap = 0;
    for (let i = 1; i < ws.length; i++) gap = Math.max(gap, ws[i].s - ws[i - 1].e);
    if (ws.length) gap = Math.max(gap, ws[0].s - o.s, o.e - ws[ws.length - 1].e);
    const flow = Math.round(10 * clamp01(1 - Math.max(0, gap - VS_GAP) / 4));
    if (flow < 6) bad.push({ t: 'Sessiz boşluk var', x: `${Math.round(gap)} sn` });
    const length = dur <= 35 ? 10 : dur <= 60 ? 6 : 3;
    if (dur > 60) bad.push({ t: 'Shorts için uzun (60 sn üstü)' });
    const curse = o.curse ? ws.filter((w) => o.curse(w)).length : 0;
    if (curse) bad.push({ t: 'Küfür var: altyazıda maskele', x: String(curse) });
    const parts = { hook, energy, react, pace, flow, length };
    const score = Math.max(0, Math.min(100, hook + energy + react + pace + flow + length));
    const verdict = score >= VS_USE ? 'use' : score >= VS_OK ? 'ok' : 'weak';
    return { score, verdict, parts, good, bad };
  }

  // ---------- klip sinirlari: cumle ortasinda / kahkaha ortasinda kesme ----------
  // words: sirali [{s,e}] (timeline). s,e: istenen aralik. o: {gap (cumle arasi sessizlik), back, fwd (en fazla uzatma),
  //   loudAt(t) -> bool (o an ses hala yuksek mi; kahkaha / bagirma kuyrugu), minDur, total}
  // Donus: {s, e} - baslangic bir cumle basina, bitis cumle sonuna ve sesin dindigi yere oturur
  function snapClip(words, s, e, opts) {
    const o = Object.assign({ gap: 0.45, back: 2.5, fwd: 3, loudAt: null, total: Infinity, pre: 0.2, post: 0.3 }, opts || {});
    let a = s, b = e;
    // baslangic: kelime ortasindaysa kelimenin basina; sonra geriye dogru en yakin cumle basina (oncesinde sessizlik)
    let i = words.findIndex((w) => w.e > a);
    if (i >= 0 && words[i].s < a) a = words[i].s;
    if (i > 0) {
      let k = i;
      while (k > 0 && words[k].s - words[k - 1].e < o.gap && s - words[k - 1].s <= o.back) k--;
      if (k === 0 || words[k].s - words[k - 1].e >= o.gap) a = Math.min(a, words[k].s);
    }
    a = Math.max(0, a - o.pre);
    // bitis: kelime ortasindaysa kelime sonuna; sonra cumle bitene kadar (sonrasinda sessizlik) uzat
    let j = -1;
    for (let k = 0; k < words.length; k++) if (words[k].s < b) j = k; else break;
    if (j >= 0) {
      if (words[j].e > b) b = words[j].e;
      let k = j;
      while (k + 1 < words.length && words[k + 1].s - words[k].e < o.gap && words[k + 1].e - e <= o.fwd) k++;
      b = Math.max(b, words[k].e);
    }
    b += o.post;
    // ses hala yuksekse (kahkaha, bagirma) dinene kadar uzat
    if (o.loudAt) {
      const lim = e + o.fwd + 1;
      while (b < lim && o.loudAt(b)) b += 0.1;
    }
    return { s: a, e: Math.min(o.total, b) };
  }

  // ---------- yapay zekanin sectigi anlar ----------
  // Kelimeler -> modele giden numarali satirlar: cumle sonu, 0.6 sn'lik sessizlik ya da ML_CHARS'ta biter
  const ML_GAP = 0.6, ML_CHARS = 110, ML_MINCHARS = 12;
  function momentLines(words, loud) {
    const out = [];
    let cur = null;
    for (const w of words) {
      const t = String(w.text).trim();
      if (!t) continue;
      const stop = cur && (w.s - cur.e >= ML_GAP || cur.t.length + t.length > ML_CHARS || (/[.!?…]$/.test(cur.t) && cur.t.length >= ML_MINCHARS));
      if (!cur || stop) { cur = { s: w.s, e: w.e, t }; out.push(cur); } else { cur.t += ' ' + t; cur.e = Math.max(cur.e, w.e); }
    }
    return out.map((l) => Object.assign({ loud: loud ? Math.round(loud(l.s, l.e) * 100) / 100 : 0 }, l));
  }
  // Shorts araligi: olay butunuyle girer; uzunsa vurucu cumle ve tepkisi korunur, kisaysa oncesi (baglam) agirlikli uzar
  const MR_OVER = 1.25, MR_MIN = 0.6, MR_AFTER = 2.5, MR_LEAD = 1;
  function momentRange(m, len, total) {
    let s = m.s, e = m.e;
    if (e - s > len * MR_OVER) {
      e = Math.min(m.e, Math.max(m.hitEnd + MR_AFTER, s + len));
      s = Math.max(m.s, Math.min(e - len, m.hit - MR_LEAD));
      e = Math.min(e, Math.max(m.hitEnd, s + len * MR_OVER));
    }
    const lack = len * MR_MIN - (e - s);
    if (lack > 0) { s = Math.max(0, s - lack * 0.6); e = Math.min(total, Math.max(e, s + len * MR_MIN)); s = Math.max(0, Math.min(s, e - len * MR_MIN)); }   // videonun sonunda eksik kalan sure bastan tamamlanir
    return { s, e };
  }
  // Fragman parcasi: vurucu cumle, sigdigi kadar oncesindeki kurulum ve sonrasindaki tepki
  const TC_GAP = 0.35, TC_TAIL = 1;
  function teaserCut(words, m, opts) {
    const o = Object.assign({ min: 3.5, max: 8 }, opts || {});
    let s = m.hit;
    for (let k = words.length - 1; k >= 0; k--) {
      const w = words[k];
      if (w.s >= m.hit) continue;
      if (w.s < m.s - 0.05 || m.hitEnd - w.s > o.max - TC_TAIL) break;
      if (k === 0 || w.s - words[k - 1].e >= TC_GAP || /[.!?…]$/.test(String(words[k - 1].text))) s = w.s;
    }
    return teaserRange(words, s, Math.max(m.hitEnd, s + o.min - 0.5), Object.assign({}, o, { back: 0.6, fwd: 1.5 }));
  }
  // Fragman sirasi: en guclu an once (ilk saniyede yakalar), kalanlar videodaki sirasiyla
  function hookFirst(picks) {
    if (picks.length < 2) return picks.slice();
    const top = picks.reduce((a, b) => (b.score > a.score ? b : a));
    return [top].concat(picks.filter((p) => p !== top).sort((a, b) => a.s - b.s));
  }

  // ---------- basa fragman araligi ----------
  // Secilen viral pencereyi cumleye oturtur ve min..max saniyeye sigdirir: uzunsa sinirdan onceki son cumle sonunda biter,
  // kisaysa min sureye uzar. o: {min, max, total, gap, back, fwd, loudAt}
  function teaserRange(words, s, e, opts) {
    const o = Object.assign({ min: 10, max: 15, total: Infinity, gap: 0.45, back: 2.5, fwd: 3, loudAt: null, post: 0.3 }, opts || {});
    const r = snapClip(words, s, e, { gap: o.gap, back: o.back, fwd: o.fwd, loudAt: o.loudAt, total: o.total });
    let a = r.s, b = r.e;
    if (b - a > o.max) {
      const lim = a + o.max;
      let best = -1;
      for (let k = 0; k < words.length; k++) {
        const w = words[k], next = words[k + 1];
        if (w.s < a || w.e + o.post > lim) continue;
        if (!next || next.s - w.e >= o.gap) best = Math.max(best, w.e + o.post);
      }
      b = best >= a + o.min ? best : lim;
    }
    if (b - a < o.min) {
      b = Math.min(o.total, a + o.min);
      if (b - a < o.min) a = Math.max(0, b - o.min);
    }
    return { s: a, e: b };
  }

  // Fragman anlari: skor sirali adaylardan (s,e,score) birbirinden uzak, toplamda ~target sn olanlari secer; zaman sirasiyla dondurur.
  // o: {target, skip (bastan atlanacak sn), spread (iki an arasi en az sn), maxN, range(it) -> {s,e}}
  function teaserPicks(items, o) {
    const c = Object.assign({ target: 20, skip: 60, spread: 20, maxN: 4, until: Infinity, floor: 0, range: (it) => ({ s: it.s, e: it.e }) }, o || {});
    const out = [];
    let sum = 0;
    for (const it of items) {
      if (out.length >= c.maxN || sum >= c.target - 1.5) break;
      if (it.s < c.skip || it.e > c.until) continue;
      if (out.length >= 2 && it.score < c.floor) break;   // zayif anla uzatma: kisa ama guclu fragman
      const r = c.range(it);
      if (out.some((x) => r.s < x.e + c.spread && x.s < r.e + c.spread)) continue;
      if (out.length && sum + (r.e - r.s) > c.target + 3) continue;
      out.push({ s: r.s, e: r.e, score: it.score, hit: it.hit });
      sum += r.e - r.s;
    }
    if (!out.length && items.length) { const r = c.range(items[0]); out.push({ s: r.s, e: r.e, score: items[0].score, hit: items[0].hit }); }
    return out.sort((a, b) => a.s - b.s);
  }

  // ---------- zoom anlari ----------
  // lines: satirlar; gapSec: iki zoom arasi en az sure. Vurgulu satir: heyecan kelimesi, unlem, kufur ya da hizli konusma.
  function zoomMoments(lines, gapSec, curse) {
    const out = [];
    let last = -Infinity;
    for (const l of lines) {
      const ws = tokens(l.text);
      const rate = ws.length / Math.max(0.5, l.e - l.s);
      const hot = ws.some((w) => HYPE.has(w.replace(/[^\p{L}]/gu, ''))) || /!/.test(l.text) || rate > 3.2 || (curse && curse(l));
      if (!hot || l.s - last < gapSec) continue;
      out.push({ s: l.s, e: Math.min(l.e, l.s + 4) });
      last = l.s;
    }
    return out;
  }

  // ---------- kamera gecisi (konusmaciya gore) ----------
  // levels: her konusmaci icin dB dizisi (ayni zaman adimi step sn). Donus: [{s, e, cam}] cam: konusmaci indeksi, -1 = genis
  function cameraPlan(levels, step, opts) {
    const o = Object.assign({ minShot: 2.5, maxShot: 0, margin: 3, floor: -45, wide: false }, opts || {});
    const n = Math.max(0, ...levels.map((l) => l.length));
    if (!n || !levels.length) return [];
    const raw = new Array(n);
    let cur = 0;
    for (let i = 0; i < n; i++) {
      let best = -1, bv = -Infinity, sv = -Infinity;
      for (let k = 0; k < levels.length; k++) {
        const v = i < levels[k].length ? levels[k][i] : -100;
        if (v > bv) { sv = bv; bv = v; best = k; } else if (v > sv) sv = v;
      }
      if (bv > o.floor && bv - sv >= o.margin) cur = best;
      else if (o.wide && bv > o.floor && bv - sv < o.margin / 2) cur = -1; // ikisi birden konusuyor
      raw[i] = cur;
    }
    // ardisik ayni kamera -> parca
    let segs = [];
    for (let i = 0; i < n; i++) {
      if (segs.length && segs[segs.length - 1].cam === raw[i]) segs[segs.length - 1].e = (i + 1) * step;
      else segs.push({ s: i * step, e: (i + 1) * step, cam: raw[i] });
    }
    // kisa parcalar oncekine katilir (cok hizli kesme olmasin)
    const merged = [];
    for (const g of segs) {
      const p = merged[merged.length - 1];
      if (p && (g.e - g.s < o.minShot || p.cam === g.cam)) p.e = g.e;
      else merged.push({ ...g });
    }
    if (merged.length > 1 && merged[0].e - merged[0].s < o.minShot) { merged[1].s = merged[0].s; merged.shift(); }
    segs = merged;
    // cok uzun tek plan: araya genis aci
    if (o.wide && o.maxShot > 0) {
      const out = [];
      for (const g of segs) {
        if (g.cam < 0 || g.e - g.s <= o.maxShot) { out.push(g); continue; }
        let t = g.s;
        while (g.e - t >= o.maxShot + o.minShot) {   // araya giren genis aci da kisa kalmasin
          out.push({ s: t, e: t + o.maxShot, cam: g.cam });
          let w = t + o.maxShot + o.minShot;
          if (g.e - w < o.minShot) w = g.e;   // sonda bir anlik kamera parlamasi olmasin
          out.push({ s: t + o.maxShot, e: w, cam: -1 });
          t = w;
        }
        if (g.e - t > 0.01) out.push({ s: t, e: g.e, cam: g.cam });
      }
      segs = out;
    }
    return segs;
  }

  // ---------- SRT okuma ----------
  function parseSrt(text) {
    const toSec = (h, m, s, ms) => +h * 3600 + +m * 60 + +s + +ms / 1000;
    const out = [];
    for (const block of String(text).replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
      const m = /(\d+):(\d\d):(\d\d)[,.](\d{1,3})\s*-->\s*(\d+):(\d\d):(\d\d)[,.](\d{1,3})/.exec(block);
      if (!m) continue;
      const body = block.slice(block.indexOf(m[0]) + m[0].length).replace(/<[^>]+>|\{\\[^}]*\}/g, '').trim().replace(/\n+/g, ' ');
      if (!body) continue;
      out.push({ s: toSec(m[1], m[2], m[3], m[4].padEnd(3, '0')), e: toSec(m[5], m[6], m[7], m[8].padEnd(3, '0')), text: body });
    }
    return out.sort((a, b) => a.s - b.s);
  }
  // Metin dosyasi (Buffer) -> yazi: UTF-8, UTF-16 ya da eski Turkce Windows kodlamasi (ı, ş, ğ bozulmasin)
  function decodeText(buf) {
    if (buf[0] === 0xFF && buf[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
    if (buf[0] === 0xFE && buf[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1254').decode(buf); }
  }
  // Kelime zamani olmayan satira (SRT / elle duzeltilmis) kelimeleri esit dagitir: vurgulu altyazi icin
  function spreadWords(line) {
    const ws = String(line.text).split(/\s+/).filter(Boolean);
    const total = ws.reduce((a, w) => a + w.length + 1, 0) || 1;
    let t = line.s;
    const d = Math.max(0.05, line.e - line.s);
    return ws.map((w) => { const len = (d * (w.length + 1)) / total; const r = { s: t, e: t + len, text: w }; t += len; return r; });
  }

  // ---------- Shorts (9:16) cerceveleme ----------
  // Eski kareyi (ow x oh) dolduran goruntu yeni kareyi (nw x nh) tamamen kaplasin:
  // olcek carpani ve odak noktasina (0 sol .. 1 sag) gore yatay konum (yeni kare genisligine gore 0..1).
  function fillFrame(ow, oh, nw, nh, focusX) {
    const k = Math.max(nw / ow, nh / oh);
    const imgW = (ow * k) / nw; // yeni kare genisligi cinsinden goruntu genisligi
    const lim = Math.max(0, (imgW - 1) / 2);
    const fx = focusX == null ? 0.5 : focusX;
    const dx = Math.max(-lim, Math.min(lim, (0.5 - fx) * imgW));
    return { scaleMul: k, posX: 0.5 + dx };
  }

  // ---------- vurucu cumle (kapak yazisi, Shorts basligi) ----------
  // Kufur listesi disinda kalan argo; hitaplar ve dolgu kelimeleri satir basindan atilir
  // Kisa olanlar tam kelime aranir; digerlerinde ayni harflerle baslayan temiz kelimeler haric: lazim, gotur, sikke, sicra, boks
  const SLANG_RE = /^(?:(?:u?la+n+|la+|am[kq]+|a?q+|mk|oç(?:lar.*)?|sg)$|sıç(?!ra)|sik(?!ke|let|lon)|hassikt|piç|yarr|göt(?!ür)|bok(?!s))/;
  const LEAD_RE = /^((oğlum|olum|lan|ulan|ya|yaa|aga|abi|kanka|şey|ee+|hadi|tamam|evet|hayır|ama|ve|bir)\s+)+/i;
  const HYPE_RE = /(^|\s)(oha|vay|yok artık|olamaz|efsane|inanılmaz|nasıl|kaç|öldü|öldüm|gel|helal|eyvah|aman|yuh)(\s|$|[!?.,])/i;
  const isSlang = (w) => SLANG_RE.test(String(w).toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, ''));
  function trimWords(t, max) {
    const ws = String(t).split(/\s+/);
    let out = '';
    for (const w of ws) { if ((out + ' ' + w).trim().length > max) break; out = (out + ' ' + w).trim(); }
    return out || ws[0].slice(0, max);
  }
  // lines: [{text, bad}] (bad: kufur/argo iceriyor). Kisa, tam ve heyecanli satiri secer; BUYUK HARF, sonu ! ya da ?
  // lang: konusmanin dili; Turkce degilse i harfi İ yapilmaz (THIS IS)
  function punchLine(lines, maxLen, lang) {
    let best = null, bs = -Infinity;
    for (const l of lines) {
      if (l.bad) continue;
      const text = String(l.text).replace(LEAD_RE, '').replace(/[.,;:]+$/, '').trim();
      const n = text ? text.split(/\s+/).length : 0, len = text.length;
      if (n < 2) continue;
      // uzun satir kesilince yarim cumle olur: ceza
      const sc = (HYPE_RE.test(text) ? 3 : 0) + (/[!?]/.test(text) ? 1.5 : 0) + (len <= maxLen ? 3 : -2 - (len - maxLen) / 6) + Math.min(1.5, n / 3);
      if (sc > bs) { bs = sc; best = text; }
    }
    if (!best) return null;
    const short = best.length <= maxLen ? best : trimWords(best, maxLen);
    let out = !lang || lang === 'tr' ? short.toLocaleUpperCase('tr') : short.toUpperCase();
    if (!/[!?]$/.test(out)) out += '!';
    return out;
  }

  // ---------- Shorts ust yazi + kanal yazisi (ASS) ----------
  const assT = (t) => {
    const cs = Math.max(0, Math.round(t * 100));
    const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, sec = Math.floor(cs / 100) % 60, c = cs % 100;
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  };
  const assEsc = (t) => String(t).replace(/[{}\\]/g, '').replace(/\r?\n/g, '\\N');
  // #RRGGBB -> ASS &HAABBGGRR
  const assCol = (hex, alpha) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    const c = m ? m[1] : 'FFFFFF';
    return `&H${(alpha || '00')}${c.slice(4, 6)}${c.slice(2, 4)}${c.slice(0, 2)}`.toUpperCase();
  };
  const END_SEC = 2.5;
  // o: {w, h, dur, hook, hookDur (0 = butun klip), hookColor, hookBox, wm, end (son 2.5 sn yazisi)}. Yazi yoksa null
  // Bitis yazisi: renk, stil (kontur | kutu | serit), konum (orta | alt | ust), animasyon
  const END_ANIM = {
    pop: '{\\fad(200,0)\\fscx70\\fscy70\\t(0,250,\\fscx100\\fscy100)}',
    bounce: '{\\fad(120,0)\\fscx40\\fscy40\\t(0,180,\\fscx118\\fscy118)\\t(180,320,\\fscx100\\fscy100)}',
    fade: '{\\fad(450,0)}',
    pulse: '{\\fad(150,0)\\t(0,400,\\fscx110\\fscy110)\\t(400,800,\\fscx100\\fscy100)\\t(800,1200,\\fscx110\\fscy110)\\t(1200,1600,\\fscx100\\fscy100)}'
  };
  // Yazi her zaman acik konumla (\pos) yerlestirilir: altyaziyla cakismasin diye viral.js endY verir
  const END_Y_DEF = { ust: 0.2, orta: 0.5, alt: 0.72 };
  const endSize = (o, hs) => Math.round(hs * 1.1 * (+o.endSize || 100) / 100);
  function endStyle(o, W, H, hs) {
    const size = endSize(o, hs);
    const col = assCol(o.endColor || '#FFD600');
    if (o.endStyle === 'kutu') {
      const back = assCol(o.endBoxColor || '#000000', '30');
      return `Style: End,Impact,${size},${col},&H00FFFFFF,${back},&H00000000,-1,0,0,0,100,100,0,0,3,${Math.round(size * 0.25)},0,5,0,0,0,1`;
    }
    // kenarli; serit stilinde arkadaki tam genislik bant ayrica cizilir
    return `Style: End,Impact,${size},${col},&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,${Math.round(size * 0.1)},${o.endStyle === 'serit' ? 0 : 2},5,0,0,0,1`;
  }
  function overlayAss(o) {
    const W = o.w, H = o.h, hook = String(o.hook || '').trim(), wm = String(o.wm || '').trim(), endTxt = String(o.end || '').trim();
    if (!hook && !wm && !endTxt && !(o.flashes && o.flashes.length)) return null;
    const hs = Math.round(W * 0.082), ws = Math.round(W * 0.036);
    const box = o.hookBox !== false;
    const head = [
      '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      `Style: Hook,Impact,${hs},${assCol(o.hookColor)},&H00FFFFFF,${box ? '&H30000000' : '&H00000000'},&H30000000,-1,0,0,0,100,100,0,0,${box ? 3 : 1},${box ? Math.round(hs * 0.25) : Math.round(hs * 0.09)},0,8,${Math.round(W * 0.07)},${Math.round(W * 0.07)},${Math.round(H * 0.14)},1`,
      endStyle(o, W, H, hs),
      `Style: Dim,Arial,10,&H00000000,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
      `Style: Wm,Arial,${ws},&H40FFFFFF,&H00FFFFFF,&H80000000,&H00000000,-1,0,0,0,100,100,0,0,1,${Math.max(1, Math.round(ws * 0.08))},0,2,20,20,${Math.round(H * 0.205)},1`,
      '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
    ];
    const ev = [];
    const end = Math.max(0.1, o.dur);
    if (hook) {
      const he = o.hookDur > 0 ? Math.min(end, o.hookDur) : end;
      ev.push(`Dialogue: 1,${assT(0)},${assT(he)},Hook,,0,0,0,,{\\fad(150,200)}${assEsc(hook)}`);
    }
    if (wm) ev.push(`Dialogue: 0,${assT(0)},${assT(end)},Wm,,0,0,0,,${assEsc(wm)}`);
    // flas: vurgu anlarinda bir anlik beyaz parlama
    for (const t of o.flashes || []) {
      if (t < 0 || t >= end) continue;
      ev.push(`Dialogue: 3,${assT(t)},${assT(Math.min(end, t + 0.25))},Dim,,0,0,0,,{\\fad(0,220)\\1c&HFFFFFF&\\1a&H50&\\p1}m 0 0 l ${W} 0 ${W} ${H} 0 ${H}{\\p0}`);
    }
    if (endTxt) {
      const es = Math.min(end, Math.max(1, +o.endSec || END_SEC)), t0 = Math.max(0, end - es);
      // goruntuyu hafif karart: yazi one ciksin
      if (o.endDim) ev.push(`Dialogue: 1,${assT(t0)},${assT(end)},Dim,,0,0,0,,{\\fad(250,0)\\1a&H88&\\p1}m 0 0 l ${W} 0 ${W} ${H} 0 ${H}{\\p0}`);
      const y = Math.round(H * (o.endY > 0 ? o.endY : END_Y_DEF[o.endPos] || END_Y_DEF.orta));
      const pos = `{\\an5\\pos(${Math.round(W / 2)},${y})}`;
      if (o.endStyle === 'serit') {
        const bh = Math.round(endSize(o, hs) * 1.7), by = Math.round(y - bh / 2);
        ev.push(`Dialogue: 2,${assT(t0)},${assT(end)},Dim,,0,0,0,,{\\an7\\pos(0,${by})\\fad(150,0)\\1c&H${assCol(o.endBoxColor || '#000000').slice(4)}&\\1a&H18&\\p1}m 0 0 l ${W} 0 ${W} ${bh} 0 ${bh}{\\p0}`);
      }
      ev.push(`Dialogue: 2,${assT(t0)},${assT(end)},End,,0,0,0,,${pos}${END_ANIM[o.endAnim] || END_ANIM.pop}${assEsc(endTxt)}`);
    }
    return head.concat(ev).join('\n') + '\n';
  }

  // ---------- izleyiciyi tutan editler: vurgu zoom'u, sarsinti, flas ----------
  // lv: dB dizisi (saniyede perSec deger, timeline zamani). s..e: klip araligi (timeline). Donus: klibin en vurucu anlari
  // [{t (klip basindan sn, hiz oncesi), db, strong}] zamana gore sirali. Baslangic / bitise yakin anlar alinmaz.
  function punchMoments(lv, perSec, s, e, opts) {
    const o = Object.assign({ max: 4, gap: 2.5, pct: 0.85, edge: 0.8, minDb: -40 }, opts || {});
    const i0 = Math.max(0, Math.floor(s * perSec)), i1 = Math.min(lv.length, Math.ceil(e * perSec));
    if (i1 - i0 < 3) return [];
    const half = Math.max(1, Math.round(0.12 * perSec));
    const sm = [];
    for (let i = i0; i < i1; i++) {
      let m = -Infinity;
      for (let k = Math.max(i0, i - half); k <= Math.min(i1 - 1, i + half); k++) if (lv[k] > m) m = lv[k];
      sm.push(m);
    }
    const sorted = sm.filter((v) => v > -70).sort((a, b) => a - b);
    if (!sorted.length) return [];
    const thr = Math.max(o.minDb, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * o.pct))]);
    const top = sorted[sorted.length - 1];
    const cands = [];
    for (let j = 1; j < sm.length - 1; j++) {
      // yukselen kenar: sesin patladigi an (bir onceki degerden belirgin yuksek)
      if (sm[j] >= thr && sm[j] >= sm[j - 1] && sm[j] > sm[Math.max(0, j - half * 2)] + 1) cands.push({ j, db: sm[j] });
    }
    cands.sort((a, b) => b.db - a.db);
    const dur = (i1 - i0) / perSec, out = [];
    for (const c of cands) {
      // ses tepesinin basi: zoom patlamayla ayni anda baslasin
      let j = c.j;
      while (j > 0 && sm[j - 1] >= c.db - 3 && c.j - j < half * 3) j--;
      const t = j / perSec;
      if (t < o.edge || t > dur - o.edge) continue;
      if (out.some((x) => Math.abs(x.t - t) < o.gap)) continue;
      out.push({ t, db: c.db, strong: c.db >= top - 2 });
      if (out.length >= o.max) break;
    }
    return out.sort((a, b) => a.t - b.t);
  }
  // Zoom olaylari: vurgu anlarinda ani yakinlasma (amount), istenirse ritimli hafif zoom degisimi (rhythm sn)
  // Donus: [{t0, t1, z, shake}] cikti zamaninda (hiz uygulanmis), cakismasiz
  function zoomPlan(peaks, dur, opts) {
    const o = Object.assign({ amount: 1.2, hold: 1.1, shake: false, rhythm: 0, speed: 1 }, opts || {});
    const sp = o.speed || 1, ev = [];
    if (o.amount > 1.001) {
      for (const p of peaks) {
        const t0 = Math.max(0, p.t / sp - 0.04), t1 = Math.min(dur, t0 + o.hold);
        if (t1 - t0 > 0.3) ev.push({ t0, t1, z: o.amount, shake: !!(o.shake && p.strong) });
      }
    }
    if (o.rhythm > 0) {
      const z = 1 + Math.max(0.06, (o.amount - 1) * 0.4);
      for (let t = o.rhythm; t < dur - 1; t += o.rhythm * 2) {
        const t1 = Math.min(dur - 0.3, t + o.rhythm);
        if (!ev.some((x) => x.t0 < t1 + 0.2 && x.t1 > t - 0.2) && t1 - t > 0.8) ev.push({ t0: t, t1, z, shake: false });
      }
    }
    return ev.sort((a, b) => a.t0 - b.t0).slice(0, 24);
  }
  // ffmpeg zoompan ifadeleri ('it' = giris zamani sn). slow: tum klip boyunca yavas yakinlasma orani (0.06 = %6)
  const ZOOM_EASE = 0.1, SHAKE_SEC = 0.35;
  function zoomFilter(events, dur, o) {
    const f = (v) => (+v).toFixed(3);
    let z = o.slow > 0 ? `1+${f(o.slow)}*it/${f(Math.max(0.1, dur))}` : '1';
    for (const e of events) {
      z += `+${f(e.z - 1)}*between(it,${f(e.t0)},${f(e.t1)})*min(1,(it-${f(e.t0)})/${ZOOM_EASE})*min(1,(${f(e.t1)}-it)/${f(ZOOM_EASE * 1.5)})`;
    }
    let sx = '', sy = '';
    const amp = Math.round(o.w * 0.012);
    for (const e of events) {
      if (!e.shake) continue;
      const g = `between(it,${f(e.t0)},${f(e.t0 + SHAKE_SEC)})*(1-(it-${f(e.t0)})/${SHAKE_SEC})`;
      sx += `+${amp}*sin(it*71)*${g}`;
      sy += `+${amp}*cos(it*53)*${g}`;
    }
    if (z === '1' && !sx) return '';
    return `zoompan=z='max(1,${z})':x='max(0,min(iw-iw/zoom,iw/2-iw/zoom/2${sx}))':y='max(0,min(ih-ih/zoom,ih/2-ih/zoom/2${sy}))'` +
      `:d=1:s=${o.w}x${o.h}:fps=${o.fps}`;
  }

  // ---------- Shorts goruntu filtresi (ffmpeg) ----------
  // mode: crop (tam ekran kirp) | blur (bulanik arka plan, goruntunun tamami) | black (siyah bant). zoom >= 1, fx 0..1
  function shortsFilter(o) {
    const W = o.w, H = o.h, z = Math.max(1, o.zoom || 1), fx = Math.min(1, Math.max(0, o.fx == null ? 0.5 : o.fx)).toFixed(3);
    // Once kirp, sonra olcekle: buyuk kaynagin tamamini olceklemek yerine yalnizca gorunen kisim olceklenir (ayni kadraj,
    // eskiden scale -> crop; kaynak koordinatina cevrilmis hali). Genislik/yukseklik cift sayi (yuv420).
    const ev = (e, lim) => `min(${lim},2*round((${e})/2))`; // en yakin cift sayi, kaynaktan buyuk olamaz
    if (o.mode === 'blur' || o.mode === 'black') {
      // on plan: genislik W*z'ye olcekleyip W x min(.,H) kirpmanin esi: kaynaktan iw/z genislik, min(ih, iw*H/(W*z)) yukseklik
      const fg = `crop=w='${ev(`iw/${z}`, 'iw')}':h='${ev(`ow*${H}/${W}`, 'ih')}':x='(iw-ow)*${fx}':y='(ih-oh)/2',scale=${W}:-2`;
      if (o.mode === 'black') return `[${o.input}]${fg},pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`;
      const bg = `crop=w='${ev(`if(gt(a,${W}/${H}),ih*${W}/${H},iw)`, 'iw')}':h='${ev(`if(gt(a,${W}/${H}),ih,iw*${H}/${W})`, 'ih')}',scale=${W}:${H}`;
      return `[${o.input}]split[vb][vf];[vb]${bg},boxblur=24:2,eq=brightness=-0.07[vbg];` +
        `[vf]${fg}[vfg];[vbg][vfg]overlay=(W-w)/2:(H-h)/2,setsar=1`;
    }
    // tam ekran kirp: kaynaktan W/H oranli, z kadar dar pencere (yatayda fx'e gore, dikeyde ortadan), sonra W x H
    const cw = `if(gt(a,${W}/${H}),ih/${z}*${W}/${H},iw/${z})`, ch = `if(gt(a,${W}/${H}),ih/${z},iw/${z}*${H}/${W})`;
    return `[${o.input}]crop=w='${ev(cw, 'iw')}':h='${ev(ch, 'ih')}':x='(iw-ow)*${fx}':y='(ih-oh)/2',scale=${W}:${H},setsar=1`;
  }

  // ---------- Shorts goruntu parcalari ----------
  const MIN_PIECE = 0.04;
  // Sesi olusturan klip parcalarinin (clips) altina dusen goruntu parcalari (pic: video track'inin klipleri).
  // Goruntu olmayan yer {gap: true} olur: toplam sure sesle ayni kalir, ses kaymaz.
  function picturePieces(clips, pic, s, e) {
    const out = [], vids = pic.slice().sort((a, b) => a.start - b.start);
    const push = (p) => { if (p.d > 0.001) out.push(p); };
    for (const c of clips.slice().sort((a, b) => a.start - b.start)) {
      const a = Math.max(s, c.start), b = Math.min(e, c.end);
      if (b - a < MIN_PIECE) continue;
      let at = a;
      for (const v of vids) {
        const x = Math.max(at, v.start), y = Math.min(b, v.end);
        if (y - x < MIN_PIECE) continue;
        push({ gap: true, d: x - at });
        push({ media: v.media, m0: v.inPoint + (x - v.start), d: y - x });
        at = y;
      }
      push({ gap: true, d: b - at });
    }
    return out;
  }
  // ffmpeg: goruntu parcalarini [cv0] olarak birlestirir. base: ilk goruntu girisinin sirasi (bosluklar giris kullanmaz).
  // size {w, h}: parcalar farkli boyutta olabilirse hepsi buna oturtulur (concat ayni boyut ister)
  function pictureChains(pieces, o) {
    let k = o.base || 0;
    const fit = o.size ? `,scale=${o.size.w}:${o.size.h}:force_original_aspect_ratio=decrease,pad=${o.size.w}:${o.size.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p` : '';
    const out = pieces.map((p, i) => (p.gap
      ? `color=c=black:s=${o.size.w}x${o.size.h}:r=${o.fps}:d=${p.d.toFixed(3)},setsar=1,format=yuv420p[v${i}]`
      : `[${k++}:v:0]setpts=PTS-STARTPTS,fps=${o.fps}${fit}[v${i}]`));
    out.push(pieces.map((p, i) => `[v${i}]`).join('') + `concat=n=${pieces.length}:v=1:a=0[cv0]`);
    return out;
  }

  // Timeline zamani -> Shorts cikti zamani. Klipler arasindaki bosluk ciktida yoktur (parcalar art arda eklenir): bosluktan
  // sonraki yazi ve vurgular bosluk kadar kaymasin. dur: ciktinin suresi
  function timeMap(clips, s, e) {
    const segs = [];
    let dur = 0;
    for (const c of clips.slice().sort((a, b) => a.start - b.start)) {
      const a = Math.max(s, c.start), b = Math.min(e, c.end);
      if (b - a < MIN_PIECE) continue;
      segs.push({ a, b, off: dur });
      dur += b - a;
    }
    const at = (t) => { const g = segs.find((x) => t < x.b); return g ? g.off + Math.max(0, t - g.a) : dur; };
    return { dur, at };
  }

  const api = { timeMap, picturePieces, pictureChains, tokens, content, ytTime, chapters, chaptersText, repeats, highlights, zoomMoments, cameraPlan, parseSrt, decodeText, spreadWords, fillFrame, lcs, isSlang, trimWords, punchLine, overlayAss, shortsFilter, viralScore, snapClip, teaserRange, teaserPicks, momentLines, momentRange, teaserCut, hookFirst, punchMoments, zoomPlan, zoomFilter };
  root.ACTOOLS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
