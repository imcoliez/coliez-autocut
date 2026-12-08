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
  function bag(lines, i0, i1) {
    const m = new Map();
    for (let i = Math.max(0, i0); i < Math.min(lines.length, i1); i++) {
      for (const w of content(lines[i].text)) m.set(w, (m.get(w) || 0) + 1);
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
    const cands = [];
    for (let i = 1; i < lines.length; i++) {
      const gap = Math.max(0, lines[i].s - lines[i - 1].e);
      const lex = 1 - cosine(bag(lines, i - CH_WINDOW, i), bag(lines, i, i + CH_WINDOW));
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
    const bags = starts.map((st, k) => bag(lines, st.i, k + 1 < starts.length ? starts[k + 1].i : lines.length));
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
        while (g.e - t > o.maxShot) {
          out.push({ s: t, e: t + o.maxShot, cam: g.cam });
          const w = Math.min(g.e, t + o.maxShot + o.minShot);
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
      const body = block.slice(block.indexOf(m[0]) + m[0].length).trim().replace(/<[^>]+>/g, '').replace(/\n+/g, ' ');
      if (!body) continue;
      out.push({ s: toSec(m[1], m[2], m[3], m[4].padEnd(3, '0')), e: toSec(m[5], m[6], m[7], m[8].padEnd(3, '0')), text: body });
    }
    return out.sort((a, b) => a.s - b.s);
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

  const api = { tokens, content, ytTime, chapters, chaptersText, repeats, highlights, zoomMoments, cameraPlan, parseSrt, spreadWords, fillFrame, lcs };
  root.ACTOOLS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
