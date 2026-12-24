// Coliez AutoCut - Viral anlar -> dikey Shorts MP4. Anlar timeline zamaninda bulunur; MP4 ffmpeg ile dogrudan kaynak
// medyadan cikarilir (timeline'daki kesimler korunur): aralik klip parcalarina bolunur, parcalar birlestirilir,
// secilen arka plan duzeniyle 9:16'ya oturtulur, altyazi / ust yazi / kanal yazisi gomulur.
(function () {
  'use strict';
  const A = window.ACF, X = window.ACTOOLS, U = window.ACTOOLS_UI;
  if (!A || !X || !U) return;
  const { $, T, log, fmt, ytTime, S, sourceJob, timelineWords } = A;
  const { jsx, seqInfo, el, btn, timeCell, focusName, timelineLevels, percentile } = U;
  const fs = require('fs');
  const path = require('path');

  const SHORT_W = 1080, SHORT_H = 1920, SHORT_SUB_SIZE = 1.3, HOOK_MAX = 26;
  const QUALITY = {
    high: ['-preset', 'medium', '-crf', '18'],
    normal: ['-preset', 'veryfast', '-crf', '20'],
    fast: ['-preset', 'ultrafast', '-crf', '23']
  };
  const FADE_IN = 0.25, FADE_OUT = 0.4;
  const PREF_IDS = ['vr_clogo', 'vr_clogosize', 'vr_subedit', 'vr_len', 'vr_n', 'vr_onlyuse', 'vr_style', 'vr_subsize', 'vr_subpos', 'vr_subcol', 'vr_mask', 'vr_focus', 'vr_bg', 'vr_zoom',
    'vr_vivid', 'vr_sharp', 'vr_mirror', 'vr_speed', 'vr_bar', 'vr_barcol', 'vr_lead', 'vr_tail', 'vr_snap', 'vr_relisten', 'vr_nofill', 'vr_clean',
    'vr_hook', 'vr_hooktxt', 'vr_hookdur', 'vr_hookcol', 'vr_hookbox', 'vr_wm', 'vr_end', 'vr_norm', 'vr_fade', 'vr_cover', 'vr_q', 'vr_fps',
    'vr_preset', 'vr_pz', 'vr_shake', 'vr_flash', 'vr_slowzoom', 'vr_rhythm',
    'vr_panel', 'vr_panelbtn', 'vr_endon', 'vr_endpre', 'vr_endcol', 'vr_endstyle', 'vr_endboxcol', 'vr_endpos', 'vr_endanim', 'vr_endsec', 'vr_enddim', 'vr_endsize'];
  // Hazir ayarlar: tek secimle bircok ayari birden degistirir (sonra istenen ayar tek tek degistirilebilir)
  const PRESETS = {
    viral: { vr_bg: 'crop', vr_zoom: '100', vr_vivid: '25', vr_sharp: true, vr_style: 'tiktok', vr_subpos: 'orta', vr_pz: '120', vr_shake: true, vr_flash: false,
      vr_slowzoom: true, vr_rhythm: true, vr_bar: 'bottom', vr_endon: true, vr_hook: true, vr_hookdur: '3', vr_speed: '1', vr_snap: true, vr_norm: true, vr_clean: true },
    enerjik: { vr_bg: 'crop', vr_zoom: '105', vr_vivid: '40', vr_sharp: true, vr_style: 'oyun', vr_subpos: 'orta', vr_pz: '130', vr_shake: true, vr_flash: true,
      vr_slowzoom: true, vr_rhythm: true, vr_bar: 'bottom', vr_endon: true, vr_hook: true, vr_hookdur: '3', vr_speed: '1.1', vr_snap: true, vr_norm: true, vr_clean: true },
    sade: { vr_bg: 'blur', vr_zoom: '100', vr_vivid: '0', vr_sharp: false, vr_style: 'klasik', vr_subpos: 'alt', vr_pz: '0', vr_shake: false, vr_flash: false,
      vr_slowzoom: false, vr_rhythm: false, vr_bar: 'none', vr_endon: false, vr_hook: false, vr_hookdur: '0', vr_speed: '1', vr_snap: true, vr_norm: true, vr_clean: true }
  };
  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    for (const [id, v] of Object.entries(p)) {
      const e = $(id);
      if (!e) continue;
      if (e.type === 'checkbox') e.checked = v; else e.value = v;
      e.dispatchEvent(new Event(e.type === 'checkbox' || e.tagName === 'SELECT' ? 'change' : 'input'));
    }
    $('vr_preset').value = name;
  }
  const BAR_H = 14, PREF_KEY = 'coliezautocut_viral';
  let vrState = null;

  let applying = false;
  // 1.3.x kayitlari: hazir ayar yoktu (kullanicinin ayarlari "ozel" sayilir), bitis yazisi serbest metindi
  (function migrate() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(PREF_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || 'vr_preset' in o) return;
    o.vr_preset = 'ozel';
    const old = String(o.vr_end || '').trim();
    // bitis yazisi artik her Shorts'ta varsayilan olarak acik ("Devamı kanalda!")
    o.vr_endon = true;
    o.vr_endpre = !old ? 'Devamı kanalda!' : ['Devamı kanalda!', 'Abone olmayı unutma!', 'Sonu için kanala bak!', 'Tamamı kanalda!'].includes(old) ? old : 'ozel';
    localStorage.setItem(PREF_KEY, JSON.stringify(o));
  })();
  U.bindPrefs(PREF_KEY, PREF_IDS, (id) => {
    if (id === 'vr_hook') hookUi();
    if (id === 'vr_endon' || id === 'vr_endpre' || id === 'vr_endstyle') endUi();
    // sifirlama sirasinda (applying) hazir ayar yeniden uygulanmaz; varsayilan degerler zaten "viral"
    if (id === 'vr_preset') { if (!applying) { applying = true; applyPreset($('vr_preset').value); applying = false; } } else if (!applying && PRESETS.viral[id] !== undefined) $('vr_preset').value = 'ozel';
  });
  U.showVal('vr_focus', (v) => focusName(+v));
  U.showVal('vr_subsize', (v) => v + '%');
  U.showVal('vr_zoom', (v) => v + '%');
  U.showVal('vr_lead', (v) => (+v).toFixed(1) + ' sn');
  U.showVal('vr_tail', (v) => (+v).toFixed(1) + ' sn');
  U.showVal('vr_vivid', (v) => v + '%');
  U.showVal('vr_endsize', (v) => v + '%');
  $('vr_setreset').onclick = () => {
    applying = true;
    for (const id of PREF_IDS) {
      const e = $(id);
      if (e.type === 'checkbox') e.checked = e.defaultChecked;
      else if (e.tagName === 'SELECT') { const d = [...e.options].find((x) => x.defaultSelected) || e.options[0]; e.value = d.value; } else e.value = e.defaultValue;
      e.dispatchEvent(new Event(e.type === 'checkbox' || e.tagName === 'SELECT' ? 'change' : 'input'));
    }
    applying = false;
    hookUi(); endUi();
  };
  function hookUi() { $('vr_hookbox_row').style.display = $('vr_hook').checked ? 'block' : 'none'; }
  hookUi();
  function endUi() {
    $('vr_endbox').style.display = $('vr_endon').checked ? 'block' : 'none';
    $('vr_end').style.display = $('vr_endpre').value === 'ozel' ? '' : 'none';
    $('vr_endboxcol').style.display = $('vr_endstyle').value === 'kontur' ? 'none' : '';
  }
  endUi();
  // Bitis yazisi: hazir metin ya da kullanicinin yazdigi
  const endText = () => {
    if (!$('vr_endon').checked) return '';
    const v = $('vr_endpre').value;
    return v === 'ozel' ? $('vr_end').value.trim() : T(v);
  };

  const VERDICT = { use: 'Bunu kesin kullan', ok: 'Kullanılabilir', weak: 'Zayıf' };
  const PART_NAMES = [['hook', 'Kanca', 25], ['energy', 'Enerji', 20], ['react', 'Tepki', 20], ['pace', 'Tempo', 15], ['flow', 'Akış', 10], ['length', 'Uzunluk', 10]];
  const reasonText = (r) => T(r.t) + (r.x ? ` (${r.x})` : '');
  function scoreTitle(v) {
    const parts = PART_NAMES.map(([k, name, max]) => `${T(name)}: ${v.parts[k]}/${max}`).join('\n');
    const good = v.good.map((r) => '+ ' + reasonText(r)).join('\n'), bad = v.bad.map((r) => '- ' + reasonText(r)).join('\n');
    return [`${T('Viral skor')}: ${v.score}/100 · ${T(VERDICT[v.verdict])}`, parts, good, bad].filter(Boolean).join('\n');
  }
  const isOpen = (it, k) => (it.open === undefined ? k === 0 : it.open);
  // Puan karti: karar, alt basliklar, neden secildi, ilk soz, nasil daha iyi olur. Kapaliyken tek satir
  function scoreCard(it, k) {
    const C = window.ACSHORTSCORE, v = it.vs, open = isOpen(it, k), card = el('div', 'why ' + v.verdict + (open ? ' full' : ''));
    const head = el('div', 'whyhd'), notes = v.good.slice(0, 2).map((r) => '+ ' + reasonText(r)).concat(v.bad.slice(0, 2).map((r) => '- ' + reasonText(r)));
    head.appendChild(el('b', '', T(VERDICT[v.verdict])));
    head.appendChild(document.createTextNode(open ? '' : ' · ' + (it.why || notes.join(' · '))));
    head.appendChild(el('span', 'more', open ? T('Kapat') : T('Ayrıntı')));
    head.onclick = () => { it.open = !open; renderVr(); };
    card.appendChild(head);
    if (!open) return card;
    const grid = el('div', 'bars');
    for (const b of C.bars(it)) {
      const name = el('span', 'bn', T(b.name)), line = el('span', 'bl'), fill = el('i', C.levelOf(b.value));
      name.title = line.title = T(b.tip);
      fill.style.width = b.value + '%';
      line.appendChild(fill);
      grid.append(name, line, el('span', 'bv', String(b.value)));
    }
    card.appendChild(grid);
    const say = (title, text) => { if (text) { const p = el('p'); p.appendChild(el('b', '', T(title))); p.appendChild(document.createTextNode(' ' + text)); card.appendChild(p); } };
    say('Neden bu an?', it.why || v.good.map(reasonText).join(', '));
    const first = C.opening(vrState.words, it.s, it.e);
    say('İlk duyulan söz:', first && `"${first}"`);
    if (it.why && v.good.length) say('Artıları:', v.good.map(reasonText).join(', '));
    if (v.bad.length) say('Eksileri:', v.bad.map(reasonText).join(', '));
    say('Daha iyi olması için:', it.tip || T(C.fixOf(it)));
    return card;
  }
  // Kucuk dikey onizleme: cikmis MP4 varsa o, yoksa timeline'daki parcalardan hazirlanan kopya. Kutu bir kez kurulur, liste yenilenince ayni kalir
  function hoverOf(it) {
    if (!window.ACHOVER) return null;
    const key = it.file || '';
    if (it.hov && it.hovKey === key) return it.hov;
    const vr = vrState;
    it.hovKey = key;
    it.hov = window.ACHOVER.box(() => {
      if (it.file && fs.existsSync(it.file)) return { file: it.file, v: Math.round(fs.statSync(it.file).mtimeMs) };   // ayni ada yeniden cikarilan Shorts da yenilenir
      const [s, e] = it.range || rangeOf(it);
      return { video: piecesOf(picOf(vr), s, e), audio: piecesOf(vr.f.clips, s, e), focus: +$('vr_focus').value / 100 };
    }, openBig);
    return it.hov;
  }
  function renderVr() {
    const box = $('vr_list');
    box.textContent = '';
    if (!vrState || !vrState.items.length) { $('vr_acts').style.display = 'none'; return; }
    vrState.items.forEach((it, k) => {
      const row = el('div', 'trow');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = it.on !== false; cb.onchange = () => { it.on = cb.checked; };
      row.appendChild(cb);
      const v = it.vs;
      const badge = el('span', 'vs ' + v.verdict, String(v.score));
      badge.title = scoreTitle(v);
      row.appendChild(badge);
      row.appendChild(timeCell(vrState.seqId, it.s));
      const tx = el('span', 'tx', `${k + 1}. ` + (it.file ? '✔ ' + (it.title || path.basename(it.file)) : it.text));
      tx.title = `${ytTime(it.s)} - ${ytTime(it.e)}\n${it.text}` + (it.file ? '\n' + it.file : '');
      tx.style.cursor = 'pointer';
      tx.onclick = () => { it.open = !isOpen(it, k); renderVr(); };
      row.appendChild(tx);
      if (it.file && fs.existsSync(it.file)) row.appendChild(btn('▶', () => previewVr(it), T('Çıkan Shorts\'u burada izle')));
      row.appendChild(btn('MP4', () => exportVr([it]), T('Bu anı dikey MP4 olarak çıkar')));
      row.appendChild(btn(T('Seq'), () => shortsVr(it, k), T('Bu andan Premiere\'de dikey sequence oluştur')));
      box.appendChild(row);
      const line = el('div', 'momline'), hov = hoverOf(it);
      if (hov) line.appendChild(hov);
      line.appendChild(scoreCard(it, k));
      box.appendChild(line);
    });
    $('vr_acts').style.display = 'flex';
    if (!A.isBusy()) loadPreviews();
  }
  // Resimler liste acilinca sirayla hazirlanir (is surerken degil: kodlama ve yapay zeka yavaslamasin)
  function loadPreviews() { for (const it of (vrState && vrState.items) || []) if (it.hov) it.hov.load(); }
  // Cikan MP4'u panelin icinde oynatir
  const previewVr = (it) => openBig(it.file);
  function openBig(file) {
    const v = $('vr_prev');
    v.src = A.fileUrlOf(file) + '?' + Date.now();
    v.style.display = 'block';
    v.play().catch(() => { /* kullanici oynatir */ });
    v.scrollIntoView({ block: 'nearest' });
  }
  // Anlar bulunduktan sonra kesim / fragman yapildiysa zamanlar kaymistir: yanlis yere marker ya da sequence konmaz
  async function sameTimeline() {
    const info = await seqInfo();
    if (info.seqId !== vrState.seqId || Math.abs(info.end - vrState.end) > 0.05) throw new Error(T('Timeline anlar bulunduktan sonra değişmiş. "Sadece anları bul"a yeniden bas.'));
    return info;
  }
  const markVr = (items) => sourceJob(async () => {
    await sameTimeline();
    const q = await jsx('toolMarkers', { seqId: vrState.seqId, items: items.map((x) => ({ s: x.s, e: x.e, name: `Viral ${x.score}/100 · ${T(VERDICT[x.vs.verdict])}`, comment: x.text })), color: 5 });
    return `${q[0]} ${T('marker eklendi')}`;
  }, 'vr_stat', null, T('Marker ekleniyor'), true);
  const shortsVr = (it, k) => sourceJob(async () => {
    const info = await sameTimeline();
    const base = `${A.baseVideoName(info.name) || info.name} - Viral ${k + 1}`;
    const [s, e] = rangeOf(it);
    const q = await jsx('toolSubseq', { seqId: vrState.seqId, s, e, name: base + ` (${T('yatay')})` });
    await A.evalJSX(`app.project.openSequence(${JSON.stringify(q[1])})`);
    const sub = await seqInfo();
    const v = await jsx('toolShorts', { seqId: sub.seqId, w: SHORT_W, h: SHORT_H, fx: +$('vr_focus').value / 100, useInOut: false, name: base });
    return `${T('Dikey sequence oluşturuldu')}: ${v[0]}`;
  }, 'vr_stat', null, T('Shorts oluşturuluyor'), true);

  // Timeline degisim imzasi: kaynak kliplerin sayisi ve konumlari (kesim / ekleme / tasima ile degisir)
  function clipSig(clips) {
    let h = 0;
    for (const c of clips || []) h = (h * 31 + Math.round(c.start * 100) * 7 + Math.round(c.end * 100) * 13 + Math.round(c.inPoint * 100)) % 2147483647;
    return `${(clips || []).length}:${h}`;
  }
  const AI_WEIGHT = 0.7, AI_USE = 65, AI_OK = 45;
  async function findVr(f, opts) {
    const tw = await timelineWords(f.clips, [], true, T('Viral anlar'));
    if (!tw.words.length) return null;
    const info = await seqInfo();
    const lv = await timelineLevels(f.clips, info.end, T('Ses seviyesi'));
    const loudThr = percentile(lv, 0.9, -70);
    const step = 1 / A.WIN;
    const loud = (t0, t1) => {
      let n = 0, hit = 0;
      for (let i = Math.floor(t0 * step); i < Math.min(lv.length, Math.ceil(t1 * step)); i += 5) { n++; if (lv[i] >= loudThr) hit++; }
      return n ? hit / n : 0;
    };
    const flags = S.findProfane(tw.words, A.curseRules());
    const idx = new Map(tw.words.map((w, i) => [w, i]));
    const len = (opts && opts.len) || +$('vr_len').value, n = (opts && opts.n) || +$('vr_n').value;
    const curse = (w) => !!flags[idx.get(w)];
    // once yapay zeka: olayi anlayarak secer. Yetmezse (ya da kurulu degilse) ses + kelime puanlamasi tamamlar.
    const game = (window.ACTHUMB ? window.ACTHUMB.gameOf(f.clips[0] && f.clips[0].media, info.name, tw.words) : '');
    const smart = window.ACMOMENTS ? await window.ACMOMENTS.find({ words: tw.words, clips: f.clips, loud, game, lang: tw.lang, covers: (opts && opts.covers) || 0, whys: opts && (opts.teaser || opts.detached) ? 0 : n,
      bad: window.ACCOVERTEXT ? window.ACCOVERTEXT.badWords({ flags: new Set(tw.words.filter((w, i) => flags[i])) }) : [] }) : null;
    const noAi = !smart && !!(window.ACMOMENTS && window.ACMOMENTS.failed && window.ACMOMENTS.failed());
    const items = [];
    for (const m of smart || []) {
      if (items.length >= n) break;
      const r = opts && opts.teaser ? { s: m.s, e: m.e } : X.momentRange(m, len, info.end);
      if (!items.some((x) => r.s < x.e && x.s < r.e)) items.push(Object.assign({}, m, r, { ai: m.score, text: m.event }));
    }
    if (items.length < n) {
      for (const h of X.highlights(tw.words, info.end, { len, n: n * 2, loud, curse })) if (items.length < n && !items.some((x) => h.s < x.e && x.s < h.e)) items.push(h);
    }
    if (!items.length) throw new Error(T('Video bu klip uzunluğu için çok kısa.'));
    // mutlak viral skor: en iyisi uste; zayif olanlar secili gelmez
    for (const it of items) {
      it.vs = X.viralScore({ words: tw.words.filter((w) => w.s >= it.s && w.e <= it.e), s: it.s, e: it.e, loud, curse });
      if (it.ai != null) {
        // olayin kendisi belirleyici, ses ve tempo yardimci
        const score = Math.round(it.ai * AI_WEIGHT + it.vs.score * (1 - AI_WEIGHT));
        it.vs = Object.assign({}, it.vs, { score, verdict: score >= AI_USE ? 'use' : score >= AI_OK ? 'ok' : 'weak' });
      }
      it.score = it.vs.score;
      it.on = $('vr_onlyuse').checked ? it.vs.verdict === 'use' : it.vs.verdict !== 'weak';
    }
    items.sort((a, b) => b.vs.score - a.vs.score);
    if (!items.some((x) => x.on)) items[0].on = true;
    const st = { seqId: f.info.seqId, name: info.name, game, noAi, end: info.end, f, lv, loudThr, words: tw.words, flags: new Set(tw.words.filter((w, i) => flags[i])), items,
      lang: tw.lang || (A.detectedLang ? A.detectedLang() : ''), len, n, sig: clipSig(f.clips), pic: await pictureClips(f.clips) };
    // detached: kapak gibi baska araclar kendi anlarini ister; Shorts listesi (vrState) degistirilmez, durum dondurulur
    if (opts && opts.detached) return st;
    vrState = st;
    renderVr();
    return items;
  }

  const PIC_TRACKS = 3;
  // Konusma dosyasinda goruntu yoksa (ayri mikrofon kaydi) goruntu ilk dolu video track'inden alinir. null: ses dosyasi yeterli
  async function pictureClips(clips) {
    let missing = false;
    for (const m of new Set((clips || []).map((c) => c.media))) if (!(await A.probeMedia(m)).video) missing = true;
    if (!missing) return null;
    for (let t = 0; t < PIC_TRACKS; t++) {
      const raw = JSON.parse(String(await A.evalJSX(`toolTrackClips("v",${t})`)));
      const list = (raw.clips || []).filter((c) => c.media && fs.existsSync(c.media));
      if (list.length) return list;
    }
    return [];
  }
  const picOf = (vr) => vr.pic || vr.f.clips;

  // Timeline araligi -> medya parcalari (bitisik parcalar birlesir)
  function piecesOf(clips, s, e) {
    const out = [];
    for (const c of clips.slice().sort((a, b) => a.start - b.start)) {
      const a = Math.max(s, c.start), b = Math.min(e, c.end);
      if (b - a < 0.04) continue;
      const m0 = c.inPoint + (a - c.start), d = b - a, p = out[out.length - 1];
      if (p && p.media === c.media && Math.abs(p.m0 + p.d - m0) < 0.02) p.d += d;
      else out.push({ media: c.media, stream: c.stream || 1, m0, d });
    }
    return out;
  }
  // Anin en vurucu kisa cumlesi (kufurlu / argo satirlar alinmaz): kapak yazisi ve Shorts ust yazisi
  function momentLine(vr, s, e, maxLen) {
    const ws = vr.words.filter((w) => w.s >= s && w.e <= e);
    const lines = S.buildLines(ws, { maxChars: 40, maxDur: 6, gap: 0.6, lang: $('sublang').value, detected: vr.lang });
    let i = 0;
    const cand = lines.map((l) => {
      const n = l.words.length, src = ws.slice(i, i + n);
      i += n;
      return { text: l.text, bad: src.some((w) => vr.flags.has(w) || X.isSlang(w.text)) };
    });
    return X.punchLine(cand, maxLen, isTr(vr.lang) ? 'tr' : 'en');
  }
  // Klip araligi: basa / sona pay, sonra cumle basina / sonuna ve sesin dindigi yere oturtulur
  const SNAP_GAP = 0.45, SNAP_BACK = 2.5, SNAP_FWD = 3;
  function rangeOf(it) {
    const s = Math.max(0, it.s - (+$('vr_lead').value || 0));
    const e = Math.min(vrState.end || it.e, it.e + (+$('vr_tail').value || 0));
    if (!$('vr_snap').checked) return [s, e];
    const lv = vrState.lv, step = 1 / A.WIN, thr = vrState.loudThr;
    const loudAt = (t) => { const i = Math.round(t * step); return i < lv.length && lv[i] >= thr; };
    const r = X.snapClip(vrState.words, s, e, { gap: SNAP_GAP, back: SNAP_BACK, fwd: SNAP_FWD, loudAt, total: vrState.end || e });
    return [r.s, r.e];
  }
  const speed = () => Math.min(1.5, Math.max(1, +$('vr_speed').value || 1));

  // ---------- altyazi: klip icin ikinci dinleyis ----------
  // Secilen anlarin emin olunmayan yerleri buyuk modelle, kisa pencerede bastan dinlenir. Ilk dokum esastir (ikinci dinleyis bazen
  // butun cumleyi atliyor); ikincisi yalnizca daha emin oldugu yerde kelimeyi duzeltir (js/subcheck.js second). Zamanlar kaymaz.
  // Cikan kelimeler cikti zamaninda (0 = klip basi, hiz oncesi) it.subWords'e yazilir.
  const SUB_PAD = 3, WIN_MAX = 28, WIN_GAP = 6, DOUBT_P = 0.88;
  const isTr = (lang) => S.resolveLang($('sublang').value, lang) === 'tr' || $('sublang').value === 'auto' && !lang;
  // parcalar -> dinlenecek pencereler: araya giren kisa sessizlikle birlikte tek pencere (her kesim icin ayri dinlemekten hizli ve isabetli)
  function hearWindows(pieces) {
    const out = [];
    for (const p of pieces.slice().sort((a, b) => (a.media === b.media ? a.m0 - b.m0 : a.media < b.media ? -1 : 1))) {
      const w = out[out.length - 1], hi = p.m0 + p.d;
      if (w && w.media === p.media && w.stream === p.stream && p.m0 - w.b <= WIN_GAP && Math.max(w.b, hi) - w.a <= WIN_MAX - 2 * SUB_PAD) w.b = Math.max(w.b, hi);
      else for (let a = p.m0; a < hi - 0.05; a += WIN_MAX - 2 * SUB_PAD) out.push({ media: p.media, stream: p.stream, a, b: Math.min(hi, a + WIN_MAX - 2 * SUB_PAD) });
    }
    return out.map((w) => ({ media: w.media, stream: w.stream, a: w.a, b: w.b, lo: Math.max(0, w.a - SUB_PAD), hi: w.b + SUB_PAD }));
  }
  const speechCard = () => { try { return fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'ColiezAutoCut', 'runtime', 'speech', 'encoder_turbo_fp16.onnx.ok')); } catch (e) { return false; } };
  // lists: [{words, pieces}] -> [duzeltilmis words] | null (ikinci dinleyis kapali / yapilamadi). words'te s/e her zaman tabaninda olabilir, ms/me medya zamani
  async function hearTwice(lists, vr, label) {
    const C = window.ACSUBCHECK;
    if (!$('vr_relisten').checked || !A.relisten || !C || !C.second) return null;
    const inside = (w, x) => x.media === w.media && (x.stream || 1) === (w.stream || 1) && (x.ms + x.me) / 2 >= w.a && (x.ms + x.me) / 2 < w.b;
    const wins = [], groups = [];
    lists.forEach((l, li) => {
      for (const w of hearWindows(l.pieces)) {
        const first = l.words.filter((x) => inside(w, x));
        if (first.some((x) => (x.p !== undefined && x.p < DOUBT_P) || window.ACTRUST.sacred(x.text))) { wins.push(Object.assign(w, { soft: window.ACTRUST.softRuns(first) })); groups.push({ li, first }); }   // hepsi net duyulmussa yeniden dinlenmez
      }
    });
    if (!wins.length) return null;
    if (speechCard() && window.ACSTUDIO && window.ACSTUDIO.cool) window.ACSTUDIO.cool();   // dinleme kartta 10 kat hizli: bosta bekleyen yazi modeli yer acar
    const res = await A.relisten(wins, label);
    if (!res) return null;
    groups.forEach((g, i) => { g.second = (res[i] || []).filter((x) => x.e > wins[i].a - 0.3 && x.s < wins[i].b + 0.3); g.second.en = (res[i] || []).en; });
    const fixed = await C.second(groups, wins[0].media, label, isTr(res.lang || vr.lang));
    return lists.map((l, li) => {
      const gone = new Set(), add = [];
      groups.forEach((g, i) => { if (g.li === li) { g.first.forEach((w) => gone.add(w)); add.push(...fixed[i]); } });
      return l.words.filter((w) => !gone.has(w)).concat(add).sort((x, y) => x.s - y.s);
    });
  }
  async function prepareSubs(items) {
    for (const it of items) { it.subWords = null; it.subEdited = false; it.range = rangeOf(it); it.pieces = piecesOf(vrState.f.clips, it.range[0], it.range[1]); }
    if ($('vr_style').value === 'none') return;
    const got = await hearTwice(items.map((it) => ({ words: firstWords(it).map((o) => o.x), pieces: it.pieces })), vrState, T('Shorts altyazısı'));
    if (got) items.forEach((it, i) => { it.subWords = got[i]; });
  }
  // Ilk transkriptin klipteki kelimeleri, cikti zamaninda: [{w: orijinal, x: tasinmis}] (timeline boslugundaki soz atilir)
  const cleanWord = (w) => { const C = window.ACSUBCHECK; return { text: C.latinOnly(w.text), p: C.broken(w.text) ? 0 : w.p }; };
  const readable = (w) => w.p !== 0;   // 0: harfi karismis, ikinci dinleyis de bulamadi (js/subcheck.js broken)
  function firstWords(it) {
    const [s, e] = it.range, map = X.timeMap(vrState.f.clips, s, e), C = window.ACSUBCHECK;
    const tr = C && C.latinOnly && isTr(vrState.lang);   // yabanci harf hicbir yoldan altyaziya girmez
    return vrState.words.filter((w) => w.e > s + 0.05 && w.s < e - 0.05).map((w) => ({ w, x: { ...w, ...(tr ? cleanWord(w) : null), s: map.at(w.s), e: map.at(w.e) } })).filter((o) => o.x.e - o.x.s > 0.01);
  }
  // Klibin altyazi kelimeleri (cikti zamani, hiz oncesi) ve kufur bayraklari
  function clipWords(it) {
    let ws, flags;
    if (it.subWords && (it.subWords.length || it.subEdited)) {   // kullanici butun satirlari sildiyse altyazi istemiyor demektir
      ws = it.subWords;
      const f = S.findProfane(ws, A.curseRules()), bad = new Set(ws.filter((w, i) => f[i]));
      flags = (w) => bad.has(w);
    } else {
      const first = firstWords(it);
      ws = isTr(vrState.lang) ? window.ACTRUST.trusted(first.map((o) => o.x), null) : first.map((o) => o.x);   // ikinci dinleyis yok: yalnizca guvenilen sozler
      // isaret kelimenin kendisine baglidir: asagida dolgu sozleri ayiklaninca siralar kayar
      const bad = new Set(first.filter((o) => vrState.flags.has(o.w)).map((o) => o.x));
      flags = (w) => bad.has(w);
    }
    ws = ws.filter(readable);
    if ($('vr_nofill').checked) ws = ws.filter((w) => !S.isFillerWord(w.text));
    return { ws, flags };
  }
  // Shorts ve Instagram Reels guvenli alani (ustte ~250, altta ~350 piksel, sagda dugmeler): yazilar uygulamanin altinda kalmasin
  function safeMargins(pos) {
    const m = { marginL: SHORT_W * 0.07, marginR: SHORT_W * 0.15 };
    if (pos === 'alt') m.marginV = SHORT_H * 0.24;
    else if (pos === 'ust') m.marginV = SHORT_H * ($('vr_hook').checked ? 0.265 : 0.14);
    return m;
  }
  function shortAss(it, dir, tag) {
    const style = $('vr_style').value;
    if (style === 'none') return null;
    const sp = speed();
    const { ws: src, flags } = clipWords(it);
    const ws = src.map((w) => ({ ...w, s: w.s / sp, e: w.e / sp }));
    if (!ws.length) return null;
    const masked = $('vr_mask').checked;
    const subsize = +$('vr_subsize').value || 100;
    const maxChars = Math.max(12, Math.min(32, Math.round((26 * 100) / subsize)));
    const lines = S.buildLines(ws, { maxChars, maxDur: 3.5, gap: 0.5, minDur: 0.6, mask: masked ? (w) => flags(src[ws.indexOf(w)]) : null, lang: $('sublang').value, detected: vrState.lang });
    const file = path.join(dir, `${tag}.ass`);
    const size = (SHORT_SUB_SIZE * subsize) / 100, pos = $('vr_subpos').value;
    fs.writeFileSync(file, S.buildAss(lines, Object.assign({ w: SHORT_W, h: SHORT_H, color: $('vr_subcol').value, size, preset: style, pos, lang: $('sublang').value, detected: vrState.lang }, safeMargins(pos))), 'utf8');
    return file;
  }
  // Bitis yazisi altyaziyla ayni yerdeyse altyazinin ustune kaydirilir (yazilar ust uste binmesin)
  const END_Y = { ust: 0.2, orta: 0.5, alt: 0.72 }, END_Y_AWAY = { ust: 0.4, orta: 0.34, alt: 0.56 };
  function endY() {
    const p = $('vr_endpos').value;
    return $('vr_style').value !== 'none' && $('vr_subpos').value === p ? END_Y_AWAY[p] : END_Y[p];
  }
  // Klibin vurgu anlari (ses patlamalari): zoom / sarsinti / flas buraya gelir. t: cikti zamani, at: timeline zamani
  function punchOf(it) {
    const [s, e] = it.range;
    const map = X.timeMap(vrState.f.clips, s, e);
    return X.punchMoments(vrState.lv, 1 / A.WIN, s, e, { max: Math.max(1, Math.round(map.dur / 6)), gap: 3, minDb: vrState.loudThr - 4 })
      .map((p) => Object.assign({}, p, { at: s + p.t, t: map.at(s + p.t) }));
  }
  function overlayFile(it, dir, tag) {
    let hook = '';
    if ($('vr_hook').checked) hook = $('vr_hooktxt').value.trim() || momentLine(vrState, it.s, it.e, HOOK_MAX) || '';
    const txt = X.overlayAss({
      w: SHORT_W, h: SHORT_H, dur: it.pieces.reduce((a, p) => a + p.d, 0) / speed(), hook: isTr(vrState.lang) ? hook.toLocaleUpperCase('tr') : hook.toUpperCase(), hookDur: +$('vr_hookdur').value,
      hookColor: $('vr_hookcol').value, hookBox: $('vr_hookbox').checked, wm: $('vr_wm').value, end: endText(),
      endColor: $('vr_endcol').value, endStyle: $('vr_endstyle').value, endBoxColor: $('vr_endboxcol').value, endPos: $('vr_endpos').value,
      endAnim: $('vr_endanim').value, endSec: +$('vr_endsec').value, endDim: $('vr_enddim').checked, endSize: +$('vr_endsize').value, endY: endY(),
      flashes: $('vr_flash').checked ? (it.punch || []).filter((p) => p.strong).map((p) => p.t / speed()) : []
    });
    if (!txt) return null;
    const file = path.join(dir, `${tag}_ust.ass`);
    fs.writeFileSync(file, txt, 'utf8');
    return file;
  }

  // ---------- abone paneli ----------
  // Bagli kanalin adi ve resmiyle her Shorts'a eklenir; ayni panel dosyasini iki isci birden yazmasin diye sirayla hazirlanir.
  const MIX_FMT = 'aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000';
  const PANEL_LIFT = 250;   // altyazi alttayken panel onun ustunde durur
  let panelQueue = Promise.resolve();
  async function panelOf(it, dur) {
    const st = window.ACSTUDIO, C = window.ACSTUDIOCORE;
    if (!$('vr_panel').checked || !st || !C || !window.ACSUBPANEL || !st.subSettings().name) return null;
    const sp = speed(), words = clipWords(it).ws.map((w) => ({ ...w, s: w.s / sp, e: w.e / sp }));
    const hook = $('vr_hook').checked ? +$('vr_hookdur').value || 0 : 0;
    const spot = C.shortPanelSpot(words, { dur, after: hook, before: dur - (endText() ? +$('vr_endsec').value : FADE_OUT), plan: window.ACSUBPANEL.plan });
    if (!spot) return null;
    const lift = $('vr_style').value !== 'none' && $('vr_subpos').value === 'alt' ? PANEL_LIFT : 0;
    const job = panelQueue.then(() => st.makePanel(spot.clicks, { w: SHORT_W, h: SHORT_H, fps: +$('vr_fps').value || 30, lift, follow: $('vr_panelbtn').value === 'follow' }));
    panelQueue = job.catch(() => { /* hata asagida bildirilir */ });
    return Object.assign({ at: spot.at }, await job);
  }

  // ---------- ses ----------
  const JOIN_FADE = 0.012, LOUD_I = -14, LOUD_TP = -1.5, LOUD_LRA = 11;
  // Ses zinciri: parca birlesimlerinde tik onleme, hiz, ses netligi, gecis, ses eslestirme.
  // ln: null (eslestirme yok) | 'measure' (1. gecis olcumu) | {input_i, ...} (2. gecis, olculen degerlerle)
  function audioChains(pieces, dur, ln) {
    const sp = speed(), out = [];
    pieces.forEach((p, i) => {
      let a = `[${i}:a:${p.stream - 1}]asetpts=PTS-STARTPTS,aresample=48000`;
      if (pieces.length > 1 && p.d > 4 * JOIN_FADE) a += `,afade=t=in:d=${JOIN_FADE},afade=t=out:st=${(p.d - JOIN_FADE).toFixed(3)}:d=${JOIN_FADE}`;
      out.push(a + `[a${i}]`);
    });
    out.push(pieces.map((p, i) => `[a${i}]`).join('') + `concat=n=${pieces.length}:v=0:a=1[ca0]`);
    let voice = '[ca0]' + (sp > 1.001 ? `atempo=${sp.toFixed(3)}` : 'anull');
    if ($('vr_clean').checked) voice += ',highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=180:makeup=1.5';
    let af = voice;
    if ($('vr_fade').checked && dur > 2) af += `,afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${(dur - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`;
    if (ln === 'measure') af += `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA}:print_format=json`;
    else if (ln) {
      af += `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA}:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}` +
        `:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset}:linear=true,aresample=48000`;
    }
    out.push(af + '[oa]');
    return out;
  }
  // Cok parcali Shorts'ta (sik kesim) komut Windows sinirini (32767 harf) asar: filtre o zaman dosyadan okutulur
  const CMD_MAX = 24000;
  function graphArgs(graph, inputs, file) {
    if (graph.length + inputs.reduce((a, x) => a + x.length + 3, 0) < CMD_MAX) return ['-filter_complex', graph];
    fs.writeFileSync(file, graph, 'utf8');
    return ['-/filter_complex', file];
  }
  // 1. gecis: klibin sesini olcer (iki gecisli loudnorm: Shorts icin tam -14 LUFS, pompalama yok)
  async function measureLoudness(pieces, dur, inputs, graphFile) {
    const args = ['-hide_banner', '-nostats', ...inputs, ...graphArgs(audioChains(pieces, dur, 'measure').join(';'), inputs, graphFile),
      '-map', '[oa]', '-t', dur.toFixed(3), '-f', 'null', '-'];
    let r;
    try { r = await A.runProc(A.ffmpegPath(), args, { keep: 8000 }); } finally { rmQuiet(graphFile); }
    const m = String(r.text).match(/\{[^{}]*"input_i"[^{}]*\}/);
    if (!m) return null;
    try {
      const j = JSON.parse(m[0]);
      return Number.isFinite(parseFloat(j.input_i)) && parseFloat(j.input_i) > -70 ? j : null;
    } catch (e) { return null; }
  }

  // ---------- goruntu ----------
  const ffColor = (hex) => '0x' + String(hex || '#FFD600').replace('#', '').toUpperCase();
  // panel: {input, at, dur, box} (panelOf + ffmpeg giris sirasi)
  function videoChains(pieces, dur, subs, over, punch, pic, panel) {
    const fps = +$('vr_fps').value || 30, sp = speed();
    const out = X.pictureChains(pic ? pic.pieces : pieces, { fps, base: pic ? pic.base : 0, size: pic && pic.size });
    out.push(sp > 1.001 ? `[cv0]setpts=PTS/${sp.toFixed(3)}[cv]` : '[cv0]null[cv]');
    let vf = X.shortsFilter({ w: SHORT_W, h: SHORT_H, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: 'cv' });
    if ($('vr_mirror').checked) vf += ',hflip';
    const vivid = (+$('vr_vivid').value || 0) / 100;
    if (vivid > 0) vf += `,eq=saturation=${(1 + vivid * 0.6).toFixed(2)}:contrast=${(1 + vivid * 0.15).toFixed(3)}`;
    if ($('vr_sharp').checked) vf += ',unsharp=3:3:0.7'; // 3x3: 5x5 ile gozle ayni netlik, belirgin hizli
    // izleyiciyi tutan zoom: vurgu anlarinda ani yakinlasma, ritimli hafif zoom, yavas yakinlasma, sarsinti (altyazidan once: yazilar sabit kalir)
    const pz = (+$('vr_pz').value || 0) / 100;
    const zev = X.zoomPlan(punch || [], dur, { amount: pz || 1, shake: $('vr_shake').checked, rhythm: $('vr_rhythm').checked ? RHYTHM_SEC : 0, speed: sp });
    const zf = X.zoomFilter(zev, dur, { slow: $('vr_slowzoom').checked ? SLOW_ZOOM : 0, w: SHORT_W, h: SHORT_H, fps });
    if (zf) vf += ',' + zf;
    // ass filtresi Windows yolunda ':' ile bozulur: calisma klasoru + goreli ad
    if (subs) vf += `,ass=${path.basename(subs)}`;
    if (over) vf += `,ass=${path.basename(over)}`;
    if (panel) {
      out.push(vf + '[vs]', `[${panel.input}:v]crop=${SHORT_W}:${panel.box.h}:0:${panel.box.y},setpts=PTS-STARTPTS+${panel.at.toFixed(3)}/TB[pn]`);
      vf = `[vs][pn]overlay=0:${panel.box.y}:eof_action=pass:enable='between(t,${panel.at.toFixed(3)},${(panel.at + panel.dur).toFixed(3)})'`;
    }
    const vfade = $('vr_fade').checked && dur > 2 ? `,fade=t=in:st=0:d=${FADE_IN},fade=t=out:st=${(dur - FADE_OUT).toFixed(3)}:d=${FADE_OUT}` : '';
    if ($('vr_bar').value !== 'none') {
      const y = $('vr_bar').value === 'top' ? 0 : SHORT_H - BAR_H;
      out.push(vf + '[vm]', `color=c=${ffColor($('vr_barcol').value)}:s=${SHORT_W}x${BAR_H}:r=${fps}:d=${dur.toFixed(3)}[pb]`,
        `[vm][pb]overlay=x='-w+w*t/${dur.toFixed(3)}':y=${y}:shortest=1${vfade}[ov]`);
    } else {
      out.push(vf + vfade + '[ov]');
    }
    return out;
  }
  // DOM'suz test icin disari acik
  const RHYTHM_SEC = 3.5, SLOW_ZOOM = 0.07;
  function filterGraph(pieces, dur, subs, over, ln, punch, pic, panel) {
    return videoChains(pieces, dur, subs, over, punch, pic, panel).concat(audioChains(pieces, dur, ln)).join(';');
  }

  // ---------- kodlayici: varsa ekran karti (NVENC / AMF / QSV), yoksa libx264 ----------
  // Secim ffmpeg dosyasi (yol + boyut + tarih) ve ekran karti adina gore saklanir, 7 gunde bir yeniden denenir.
  // Deneme gercek Shorts ayarlariyla (1080x1920) yapilir; kart kodlayicisi yalnizca baslatma hatasinda kalici birakilir.
  const ENC_KEY = 'coliezautocut_h264enc2';
  const ENC_TTL = 7 * 24 * 3600 * 1000, ENC_PROBE_MS = 8000;
  // Kalite secimi (vr_q) kart kodlayicilarinda da gecerli: NVENC cq, AMF bit hizi, QSV global_quality
  const HW_Q = {
    high: { nv: ['p5', '19'], amf: ['quality', '12M', '18M'], qsv: '20' },
    normal: { nv: ['p4', '21'], amf: ['balanced', '9M', '14M'], qsv: '22' },
    fast: { nv: ['p2', '24'], amf: ['speed', '6M', '9M'], qsv: '25' }
  };
  const HW_ENC = {
    h264_nvenc: (q) => ['-c:v', 'h264_nvenc', '-preset', q.nv[0], '-rc', 'vbr', '-cq', q.nv[1], '-b:v', '0', '-pix_fmt', 'yuv420p'],
    h264_amf: (q) => ['-c:v', 'h264_amf', '-quality', q.amf[0], '-rc', 'vbr_peak', '-b:v', q.amf[1], '-maxrate', q.amf[2], '-pix_fmt', 'yuv420p'],
    h264_qsv: (q) => ['-c:v', 'h264_qsv', '-global_quality', q.qsv, '-pix_fmt', 'nv12']
  };
  // ffmpeg'in "kodlayici baslatilamadi" hatalari: yalnizca bunlarda kart kodlayicisi kalici olarak birakilir
  const HW_INIT_ERR = /OpenEncodeSession|No capable devices|AMF (?:runtime|library|context).*(?:fail|not found|error)|Failed to (?:create|initialize) AMF|MFX(?:Init|VideoENCODE_Init|_ERR)|Driver does not support|Cannot load|not supported/i;
  const HW_PARALLEL = 2;
  const qualityKey = () => (HW_Q[$('vr_q').value] ? $('vr_q').value : 'normal');
  const lastLine = (t) => String(t || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
  let gpuCache = null;
  async function gpuName() {
    if (gpuCache !== null) return gpuCache;
    let r = { code: 1, text: '' };
    try {
      r = await A.runProc(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\reg.exe'), ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}', '/s', '/v', 'DriverDesc'], { timeout: 3000 });
    } catch (e) { r = { code: 1, text: '' }; }
    const names = [];
    String(r.text || '').replace(/DriverDesc\s+REG_SZ\s+([^\r\n]+)/g, (m, n) => { names.push(n.trim()); return m; });
    gpuCache = names.sort().join(' + ') || '?';
    return gpuCache;
  }
  async function encKey() {
    const ff = A.ffmpegPath();
    let sig = '';
    try { const st = fs.statSync(ff); sig = `${st.size}:${Math.round(st.mtimeMs)}`; } catch (e) { sig = '?'; }
    return `${ff}|${sig}|${await gpuName()}`;
  }
  const encStore = () => { try { const o = JSON.parse(localStorage.getItem(ENC_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
  function encSave(key, enc) {
    const o = encStore();
    o[key] = { enc, t: Date.now() };
    const keep = Object.keys(o).sort((x, y) => (o[y].t || 0) - (o[x].t || 0)).slice(0, 8);
    try { localStorage.setItem(ENC_KEY, JSON.stringify(keep.reduce((a, k) => ({ ...a, [k]: o[k] }), {}))); } catch (e) { /* bir dahaki sefere yeniden dener */ }
  }
  async function pickEncoder() {
    const key = await encKey(), saved = encStore()[key];
    if (saved && (saved.enc === 'libx264' || HW_ENC[saved.enc]) && Date.now() - (saved.t || 0) < ENC_TTL) return { enc: saved.enc, key };
    let enc = 'libx264';
    for (const e of Object.keys(HW_ENC)) {
      let r = { code: 1, text: '' };
      try {
        r = await A.runProc(A.ffmpegPath(), ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', `color=s=${SHORT_W}x${SHORT_H}:r=30:d=0.3`, ...HW_ENC[e](HW_Q.normal), '-f', 'null', '-'], { timeout: ENC_PROBE_MS });
      } catch (err) { r = { code: 1, text: String(err && err.message) }; }
      if (A.isCancelled()) return { enc: 'libx264', key };
      if (r.code === 0) { enc = e; break; }
      log(`ℹ ${e}: ${r.timedOut ? T('deneme zaman aşımına uğradı') : (lastLine(r.text) || `${T('çıkış kodu')} ${r.code}`)}`);
    }
    encSave(key, enc);
    log(`ℹ ${T('Shorts kodlayıcısı')}: ${enc}`);
    if (HW_ENC[enc] && !HW_Q[$('vr_q').value]) log(`ℹ ${T('Kart kodlayıcısında kalite sabit (normal) kullanılıyor.')}`);
    return { enc, key };
  }
  const encArgs = (enc) => (HW_ENC[enc] ? HW_ENC[enc](HW_Q[qualityKey()]) : ['-c:v', 'libx264', ...(QUALITY[$('vr_q').value] || QUALITY.normal), '-pix_fmt', 'yuv420p']);
  const rmQuiet = (f) => { try { if (f && fs.existsSync(f)) fs.unlinkSync(f); } catch (e) { /* kilitliyse kalir */ } };

  // Goruntunun nereden gelecegi: {pieces, base (ilk goruntu girisi), size (boyutlar farkli olabilirse), inputs}
  async function picturePlan(it, pieces) {
    const own = !vrState.pic;
    const vp = own ? pieces : X.picturePieces(vrState.f.clips, vrState.pic, it.range[0], it.range[1]);
    const real = vp.filter((p) => !p.gap);
    if (!real.length) throw new Error(T('Bu anda görüntü yok, Shorts çıkarılamaz. Videonun görüntüsü V1 track\'inde olmalı.'));
    let size = null;
    if (real.length < vp.length || new Set(real.map((p) => p.media)).size > 1) {
      const v = (await A.probeMedia(real[0].media)).video || { w: 1920, h: 1080 };
      size = { w: v.w - (v.w % 2), h: v.h - (v.h % 2) };
    }
    const inputs = [];
    if (!own) real.forEach((p) => inputs.push(...(STILL.test(p.media) ? ['-loop', '1'] : ['-ss', p.m0.toFixed(3)]), '-t', p.d.toFixed(3), '-i', p.media));
    return { pieces: vp, base: own ? 0 : pieces.length, size, inputs };
  }
  const STILL = /\.(webp|png|jpe?g|bmp|tiff?)$/i;

  // encRef: {enc, key} (isciler arasinda paylasilir; kart kodlayicisi baslatilamazsa hepsi libx264'e gecer)
  async function exportOne(it, k, dir, pos, encRef) {
    if (!it.range) { it.range = rangeOf(it); it.pieces = piecesOf(vrState.f.clips, it.range[0], it.range[1]); }
    const pieces = it.pieces;
    if (!pieces.length) throw new Error(T('Bu aralıkta klip yok.'));
    const tag = `viral_${k + 1}`;   // yalnizca gecici dosyalar; Shorts'un adi basligidir
    const out = path.join(dir, `${it.base}.mp4`);
    const dur = pieces.reduce((a, p) => a + p.d, 0) / speed();
    const inputs = [];
    pieces.forEach((p) => inputs.push('-ss', p.m0.toFixed(3), '-t', p.d.toFixed(3), '-i', p.media));
    const pic = await picturePlan(it, pieces);
    const graphFile = path.join(dir, `${tag}_filtre.txt`);
    let ln = null;
    if ($('vr_norm').checked) {
      $('info').textContent = `Shorts ${k + 1} (${T('sıra')} ${pos}): ${T('ses ölçülüyor')}`;
      ln = await measureLoudness(pieces, dur, inputs, graphFile);
      if (A.isCancelled()) throw new Error(T('İptal edildi.'));
      if (!ln) log('ℹ ' + T('Ses ölçülemedi, tek geçişli ses eşitleme kullanılıyor.'));
    }
    it.punch = punchOf(it);
    const subs = shortAss(it, dir, tag), over = overlayFile(it, dir, tag);
    let panel = null;
    try { panel = await panelOf(it, dur); } catch (e) {
      if (A.isCancelled()) throw e;
      log(`⚠ Shorts ${k + 1}: ${T('abone paneli eklenemedi')}: ${e.message}`);
    }
    const panelIn = panel ? ['-i', panel.path] : [];
    if (panel) panel.input = [...inputs, ...pic.inputs].filter((a) => a === '-i').length;
    let graph = filterGraph(pieces, dur, subs, over, ln, it.punch, pic, panel);
    if ($('vr_norm').checked && !ln) graph = graph.replace(/\[oa\]$/, `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA},aresample=48000[oa]`);
    // panelin hafif tik sesi: ses esitlemeden sonra, konusmanin seviyesini degistirmeden. Iki giris de ayni bicimde olmali:
    // panelin s16 sesi loudnorm'un cikis bicimini degistirip tepe sinirini (-1,5 dB) bozuyordu (+1,6 dB olculdu)
    if (panel && panel.sound) graph = graph.replace(/\[oa\]$/, `,${MIX_FMT}[om];[${panel.input}:a]${MIX_FMT},adelay=${Math.round(panel.at * 1000)}:all=1[pt];[om][pt]amix=inputs=2:duration=first:normalize=0[oa]`);
    // gecici dosyaya yazilir, basarida yeniden adlandirilir: iptal / hata eski saglam dosyayi yarim birakmaz
    const tmp = path.join(dir, `${tag}.tmp.mp4`);
    const encode = (e) => A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-progress', 'pipe:1', ...inputs, ...pic.inputs, ...panelIn, ...graphArgs(graph, [...inputs, ...pic.inputs, ...panelIn], graphFile), '-map', '[ov]', '-map', '[oa]', '-t', dur.toFixed(3),
      ...encArgs(e), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', tmp], {
      spawn: { cwd: dir },
      onText: (t) => {
        const m = t.match(/out_time_us=(\d+)/g);
        if (!m) return;
        const sec = parseInt(m[m.length - 1].split('=')[1], 10) / 1e6;
        $('info').textContent = `Shorts ${k + 1} (${T('sıra')} ${pos}): %${Math.min(99, Math.round((100 * sec) / dur))}`;
      }
    });
    let r;
    const enc = (encRef && encRef.enc) || 'libx264';
    try {
      if (A.isCancelled()) throw new Error(T('İptal edildi.'));
      r = await encode(enc);
      if (r.code !== 0 && HW_ENC[enc] && !A.isCancelled()) {
        // kart kodlayicisi bu klipte basarisiz: bu klip libx264 ile bir kez daha. Kodlayici yalnizca baslatma
        // hatasinda (surucu / kart yok) kalici birakilir; baska hatada sonraki klipler yine kartta kodlanir.
        const initErr = HW_INIT_ERR.test(String(r.text));
        log(`⚠ ${enc} ${T('hata verdi, Shorts işlemciyle (libx264) yeniden kodlanıyor.')} ${lastLine(r.text).slice(0, 200)}`);
        if (initErr && encRef) { encRef.enc = 'libx264'; if (encRef.key) encSave(encRef.key, 'libx264'); }
        rmQuiet(tmp);
        if (A.isCancelled()) throw new Error(T('İptal edildi.'));
        r = await encode('libx264');
      }
    } catch (e) { rmQuiet(tmp); throw e; } finally {
      for (const f of [subs, over, graphFile]) if (f) { try { fs.unlinkSync(f); } catch (err) { /* kalabilir */ } }
    }
    if (A.isCancelled()) { rmQuiet(tmp); throw new Error(T('İptal edildi.')); }
    if (r.code !== 0 || !fs.existsSync(tmp)) { rmQuiet(tmp); throw new Error(T('MP4 çıkarılamadı: ') + String(r.text).slice(-300)); }
    // renameSync Windows'ta var olan dosyanin ustune yazar: once silinmez (basarisiz olursa eski saglam dosya kalir)
    releasePlayers(it, out);
    try { await putInPlace(tmp, out); } catch (e) {
      rmQuiet(tmp);
      throw new Error(`${T('Shorts dosyası yerine konamadı (dosya başka bir programda açık olabilir)')}: ${out} (${e.code || e.message})`);
    }
    it.file = out;
    return out;
  }
  // Panelin kendi oynaticilari eski Shorts'u acik tutuyorsa birakir
  function releasePlayers(it, out) {
    const v = $('vr_prev');
    if (v.src && v.src.indexOf(A.fileUrlOf(out)) === 0) { v.pause(); v.removeAttribute('src'); v.load(); v.style.display = 'none'; }
    if (it.hov && it.hov.release) it.hov.release();
  }
  // Dosyayi birakmak (oynatici, virus taramasi) kisa surebilir: birkac kez denenir
  const PLACE_TRIES = 5, PLACE_WAIT = 300;
  async function putInPlace(tmp, out) {
    for (let k = 1; ; k++) {
      try { fs.renameSync(tmp, out); return; } catch (e) {
        if (k >= PLACE_TRIES || !/^(EPERM|EBUSY|EACCES)$/.test(e.code)) throw e;
      }
      await new Promise((r) => setTimeout(r, PLACE_WAIT));
    }
  }
  function shortsDir() {
    return A.videoDir(vrState.name, 'Shorts', ((vrState.f && vrState.f.clips) || []).map((c) => c.media).find(Boolean));
  }
  // ---------- Shorts adlari: baslik = dosya adi ----------
  // Klasorun kaydi (shorts.json): hangi dosya hangi anin. Ayni an yeniden cikarilinca kendi dosyasinin yerine gecer, baskasininkine yazilmaz.
  const BOOK = 'shorts.json';
  function readBook(dir) {
    try { const o = JSON.parse(fs.readFileSync(path.join(dir, BOOK), 'utf8')); return (Array.isArray(o.items) ? o.items : []).filter((x) => x && typeof x.file === 'string' && path.basename(x.file) === x.file && x.title); } catch (e) { return []; }
  }
  const spanOf = (it) => { const m = it.pieces[0] && it.pieces[0].media, ps = it.pieces.filter((p) => p.media === m); return m ? { media: m, a: Math.min(...ps.map((p) => p.m0)), b: Math.max(...ps.map((p) => p.m0 + p.d)) } : null; };
  function nameShorts(items, dir, game) {
    const C = window.ACSHORTSCORE, tr = isTr(vrState.lang), rules = A.curseRules();
    const dirty = (t) => S.findProfane(t.split(/\s+/).map((x, i) => ({ text: x, s: i, e: i + 1 })), rules).some(Boolean);
    const list = items.map((it) => {
      const { ws, flags } = clipWords(it);
      const holy = window.ACTRUST.sacred, own = (it.titles || []).filter((t) => !dirty(t) && (!holy(t) || ws.some((w) => holy(w.text)))),   // soylenmemis dini soz ada girmez
         said = C.bestSentence(ws, (w) => flags(w) || X.isSlang(w.text));
      return { span: spanOf(it), cands: own.concat(said, own.length || said.length ? [] : [momentLine(vrState, it.s, it.e, 50)]).map((t) => C.titleOf(t, tr)).filter(Boolean) };
    });
    const names = C.nameAll(list, readBook(dir), (f) => fs.existsSync(path.join(dir, f)), dir);
    items.forEach((it, i) => { it.title = names[i].title; it.base = names[i].base; it.span = list[i].span; it.tags = C.tagsOf(game, it.kind); });
  }
  // Cikan Shorts deftere yazilir; basliklar etiketleriyle yapistirmaya hazir tek dosyada durur
  function noteShort(it, dir) {
    try {
      const file = it.base + '.mp4';
      const all = readBook(dir).filter((x) => x.file !== file && fs.existsSync(path.join(dir, x.file))).concat(Object.assign({ file, title: it.title, tags: it.tags, score: it.score }, it.span)).sort((a, b) => (b.score || 0) - (a.score || 0));
      fs.writeFileSync(path.join(dir, BOOK), JSON.stringify({ items: all }), 'utf8');
      fs.writeFileSync(path.join(dir, T('Shorts başlıkları') + '.txt'), '\ufeff' + all.map((x) => `${x.title} ${(x.tags || ['#shorts']).join(' ')}`).join('\r\n\r\n') + '\r\n', 'utf8');
    } catch (e) { log('⚠ ' + T('Shorts başlıkları kaydedilemedi') + ': ' + e.message); }
  }
  // Shorts altyazisini cikarmadan once kontrol ekrani (Altyazi > "Cikarmadan once kontrol edeyim")
  async function reviewSubs(items) {
    for (const it of items) {
      if (it.subWords && it.subWords.length) continue;
      it.subWords = firstWords(it).map((o) => o.x);
    }
    const groups = items.map((it) => ({ title: `Shorts ${vrState.items.indexOf(it) + 1} · ${ytTime(it.s)}`, words: it.subWords }));
    const r = await window.ACEDITWORDS(groups, { okText: T('Shorts çıkar') });
    if (!r) throw new Error(T('İptal edildi.'));
    items.forEach((it, i) => { it.subWords = r[i]; it.subEdited = true; });
  }
  // Shorts / Reels kapagi: klibin vurgu anlarindan dikey kadrajla (altyazisiz) 3 aday kare, en canlisina yazi
  const COVER_CANDS = 3;
  const STILL_PROBE = 0.5;   // sn
  const COVER_SPARE = [0.4, 0.7];
  const COVER_SPREAD = [-0.8, 0, 0.7];   // her vurgu aninin cevresinde: en net kare secilir
  // Klibin t anindaki dikey kare (Shorts kadraji, altyazisiz)
  async function grabVertical(t, file, clips) {
    const C = window.ACSHCOVER, p = piecesOf(clips || picOf(vrState), t, t + 0.1)[0];
    if (!p) return null;
    const vf = X.shortsFilter({ w: C.CW, h: C.CH, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: '0:v' });
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-ss', p.m0.toFixed(3), '-i', p.media, '-filter_complex', vf + '[o]', '-map', '[o]', '-frames:v', '1', '-q:v', '2', file]);
    return r.code === 0 && fs.existsSync(file) ? file : null;
  }
  // Birden cok dikey kare TEK ffmpeg sureciyle (her kare ayri giris + cikis): kare basina surec acmaktan hizli
  async function grabVerticalMany(list, clips) {
    const C = window.ACSHCOVER, ins = [], fc = [], outs = [], got = [];
    list.forEach((x) => {
      const p = piecesOf(clips || picOf(vrState), x.t, x.t + 0.1)[0];
      if (!p) return;
      const k = got.length * 2;
      ins.push('-ss', p.m0.toFixed(3), '-i', p.media);
      fc.push(X.shortsFilter({ w: C.CW, h: C.CH, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: `${k}:v` }) + `[o${k}]`);
      outs.push('-map', `[o${k}]`, '-frames:v', '1', '-q:v', '2', x.file);
      // yarim saniye sonrasi kucuk boy: goruntu hic degismediyse kare menu / harita / yukleme ekranidir
      x.probe = x.file.replace(/\.jpg$/i, '_s.jpg');
      ins.push('-ss', (p.m0 + STILL_PROBE).toFixed(3), '-i', p.media);
      fc.push(X.shortsFilter({ w: C.CW, h: C.CH, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: `${k + 1}:v` }) + `,scale=108:192[o${k + 1}]`);
      outs.push('-map', `[o${k + 1}]`, '-frames:v', '1', '-q:v', '2', x.probe);
      got.push(x);
    });
    if (!got.length) return [];
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', ...ins, '-filter_complex', fc.join(';'), ...outs]);
    if (r.code !== 0) { // biri bozuksa tek tek (eski yol)
      const res = [];
      for (const x of got) { const f = await grabVertical(x.t, x.file, clips); if (f) res.push({ file: f, t: x.t }); }
      return res;
    }
    return got.filter((x) => fs.existsSync(x.file)).map((x) => ({ file: x.file, t: x.t, probe: fs.existsSync(x.probe) ? x.probe : null }));
  }
  async function makeCover(it, dir, tag) {
    const C = window.ACSHCOVER, tmp = `viral_${vrState.items.indexOf(it) + 1}`;
    if (!C || !$('vr_cover').checked) return null;
    const [s, e] = it.range, clips = picOf(vrState);
    // once vurucu cumle, sonra ses patlamalari
    const hits = (it.hit != null ? [it.hit + 0.4, (it.hit + it.hitEnd) / 2] : []).concat((it.punch || []).map((p) => p.at)).filter((t) => t > s + 0.5 && t < e - 0.5);
    const base = (hits.length ? hits : [s + (e - s) * 0.35, s + (e - s) * 0.5, s + (e - s) * 0.65]).slice(0, COVER_CANDS)
      .concat(hits.length ? COVER_SPARE.map((k) => s + (e - s) * k) : []);   // vurgu ani menu ekranindaysa baska yerden kare bulunsun
    const times = [];
    for (const t of base) for (const o of COVER_SPREAD) { const x = t + o; if (x > s + 0.3 && x < e - 0.3) times.push(x); }
    const frames = await grabVerticalMany(times.map((t, i) => ({ t, file: path.join(dir, `${tmp}_kare${i}.jpg`) })), clips);
    const own = $('vr_hooktxt').value.trim();
    const opts = !own && it.coverOpts && it.coverOpts.length ? it.coverOpts : null;
    const text = own || (opts ? opts[0] : momentLine(vrState, it.s, it.e, HOOK_MAX) || '');
    const out = await C.make(frames, text, path.join(dir, `${tag}_kapak.jpg`), (t, f) => grabVertical(t, f, clips), opts);
    frames.forEach((f) => { for (const x of [f.file, f.probe]) if (x) { try { fs.unlinkSync(x); } catch (e) { /* kalabilir */ } } });
    return out;
  }
  const MAX_FAILS = 3;
  const aiNote = () => (vrState && vrState.noAi ? ' · ⚠ ' + T('Yapay zekâ anları seçemedi; ses ve kelimelere göre seçildi, Shorts sayısı az olabilir') : '');
  async function exportList(items, review, hooks) {
    const dir = shortsDir(), t0 = Date.now();
    // onceki iptal / cokmeden kalan yarim gecici dosyalar
    try { for (const f of fs.readdirSync(dir)) if (/\.tmp\.mp4$/i.test(f)) rmQuiet(path.join(dir, f)); } catch (e) { /* klasor yoksa yapacak bir sey yok */ }
    await prepareSubs(items);
    if (A.isCancelled()) throw new Error(T('İptal edildi.'));
    if ($('vr_style').value !== 'none' && (review === undefined ? $('vr_subedit').checked : review) && window.ACEDITWORDS) await reviewSubs(items);
    const src = vrState.f.clips[0], game = (window.ACTHUMB ? window.ACTHUMB.gameOf(src && src.media, vrState.name, vrState.words) : '');
    nameShorts(items, dir, game);
    if (window.ACSHCOVER) window.ACSHCOVER.reset(items.length, game);
    if ($('vr_cover').checked && window.ACSHCOVER && window.ACTHUMB) {
      window.ACSHCOVER.setLogo(null, game);   // logo bulunamazsa onceki videonun logosu kalmasin
      try { window.ACSHCOVER.setLogo(await window.ACTHUMB.logoFor(game), game); } catch (e) { log('⚠ ' + T('Logo indirilemedi') + ': ' + e.message); }
    }
    // kapak yazilari: butun anlar icin tek seferde yerel model (olaya dayali, kalip degil)
    if ($('vr_cover').checked && !$('vr_hooktxt').value.trim() && window.ACCOVERTEXT) {
      const map = await window.ACCOVERTEXT.write(vrState, items.map((it, i) => ({ id: i, s: it.range[0], e: it.range[1], it })), game);
      items.forEach((it, i) => { it.coverOpts = map ? map.get(String(i)) || null : null; });
    }
    if (hooks && hooks.ready) hooks.ready();   // yazi modeli bosta: baska yazi isi Shorts kodlanirken yurur
    // ekran karti kodlayicisinda 2 Shorts ayni anda, libx264'te tek tek (x264 zaten tum cekirdekleri kullanir)
    const encRef = await pickEncoder();
    if ($('vr_panel').checked && window.ACSTUDIO && !window.ACSTUDIO.subSettings().name) log('ℹ ' + T('Shorts abone paneli eklenmedi: Kanal sekmesinden kanalını bağla.'));
    const conc = HW_ENC[encRef.enc] ? Math.min(HW_PARALLEL, items.length) : 1;
    let next = 0, done = 0, firstErr = null, gateP = null;
    const fails = [];
    // duraklatma noktasi tek: iki isci ayni anda beklerse ikisi de ayni "Devam et"i bekler
    const between = () => {
      if (!hooks || !hooks.between) return Promise.resolve();
      if (!gateP) gateP = Promise.resolve(hooks.between()).finally(() => { gateP = null; });
      return gateP;
    };
    const worker = async () => {
      while (!firstErr && next < items.length) {
        const i = next++;
        if (i > 0) { await between(); if (A.isCancelled()) throw new Error(T('İptal edildi.')); }
        if (firstErr) return;
        const k = vrState.items.indexOf(items[i]);
        A.setProgress((done + fails.length) / items.length);
        let out;
        try { out = await exportOne(items[i], k, dir, `${i + 1}/${items.length}`, encRef); } catch (e) {
          // tek Shorts'un sorunu digerlerini durdurmaz; hicbiri olmuyorsa sorun geneldir, bosuna surmez
          if (A.isCancelled()) throw e;
          fails.push(`Shorts ${k + 1}: ${e.message}`);
          log('⚠ ' + fails[fails.length - 1]);
          if (!done && fails.length >= Math.min(MAX_FAILS, items.length)) throw e;
          continue;
        }
        try {
          $('info').textContent = `Shorts ${k + 1}: ${T('kapak yapılıyor')}`;
          await makeCover(items[i], dir, items[i].base);
        } catch (e) { log('⚠ ' + T('Shorts kapağı yapılamadı: ') + e.message); }
        noteShort(items[i], dir);
        done++;
        log(`✔ Shorts ${k + 1} (${items[i].score}/100, ${ytTime(items[i].s)}): ${out}`);
        renderVr();
      }
    };
    // Durdur'da ya da hicbiri olmayinca digerleri yeni is almaz; hepsi bitince hata iletilir
    await Promise.all(Array.from({ length: conc }, () => worker().catch((e) => { if (!firstErr) firstErr = e; })));
    if (firstErr) throw firstErr;
    if ($('vr_cover').checked && window.ACSHCOVER) await window.ACSHCOVER.paintAll(game);
    A.setProgress(1);
    vrState.dir = dir;
    if (fails.length) throw new Error(`${done}/${items.length} ${T('dikey Shorts çıkarıldı')}. ${T('Çıkarılamayan')}: ${fails.join(' · ')}${aiNote()}`);
    log(`✔ ${items.length} ${T('dikey Shorts çıkarıldı')} (${fmt((Date.now() - t0) / 1000)}): ${dir}`);
    if (window.ACNUDGE) window.ACNUDGE.done('shorts');
    return `${items.length} ${T('Shorts MP4 hazır')} · ${T('klasörü aç düğmesiyle bak')}${aiNote()}`;
  }
  const exportVr = (items) => sourceJob(async () => {
    if (!vrState) throw new Error(T('Önce anları bul.'));
    if (!items.length) throw new Error(T('Seçili an yok.'));
    return exportList(items);
  }, 'vr_stat', null, T('Shorts çıkarılıyor'), true);
  $('vr_expall').onclick = () => { if (vrState) exportVr(vrState.items.filter((x) => x.on !== false)); };
  $('vr_markall').onclick = () => { if (vrState) markVr(vrState.items.filter((x) => x.on !== false)); };
  $('vr_open').onclick = () => { const d = vrState && (vrState.dir || shortsDir()); if (d) A.evalJSX('openFolder(' + JSON.stringify(d) + ')'); };
  $('vr_find').onclick = () => sourceJob(async (f) => {
    const items = await findVr(f);
    if (!items) return false;
    const use = items.filter((x) => x.vs.verdict === 'use').length;
    return `${items.length} ${T('an bulundu')} · ${T('en iyisi')} ${items[0].score}/100 · ${use} ${T('tanesi kesin kullanılmalı')}${aiNote()}`;
  }, 'vr_stat', null, T('Viral anlar aranıyor'));
  $('vr_auto').onclick = () => sourceJob(async (f) => {
    const items = await findVr(f, { covers: $('vr_cover').checked ? +$('vr_n').value : 0 });
    if (!items) return false;
    return exportList(items.filter((x) => x.on !== false));
  }, 'vr_stat', null, T('Viral Shorts çıkarılıyor'));

  // Kapak bolumu (js/thumb.js) viral anlari kullanir
  // ---------- basa fragman ("Hepsini yap") ----------
  // Videonun farkli yerlerinden birkac komik / heyecanli an (ilk dakika haric), toplam ~20 sn; altyazili ve zaman sirasiyla
  const TEASER_MIN_VIDEO = 180, TEASER_PIECE = 6, TEASER_PMIN = 3.5, TEASER_PMAX = 8, TEASER_SKIP = 60, TEASER_SPREAD = 20, TEASER_FLASH = 6, TEASER_MAXN = 4,
    TEASER_TAIL = 0.92, TEASER_FLOOR = 50, TEASER_ZOOM = 112;   // videonun sonu fragmanda soylenmez; vurucu cumlede hafif yakinlasma
  function teaserSubLines(picks, vr) {
    const flags = $('submask').checked ? vr.flags : null, tr = window.ACSUBCHECK && window.ACSUBCHECK.latinOnly && isTr(vr.lang);
    const lines = [];
    let off = 0;
    for (const p of picks) {
      const ws = vr.words.filter((w) => w.s >= p.s - 0.05 && w.e <= p.e + 0.05)
        .map((w) => Object.assign({}, w, tr ? cleanWord(w) : null, { s: Math.max(0, w.s - p.s) + off, e: Math.min(p.e - p.s, w.e - p.s) + off, _o: w })).filter(readable);
      if (ws.length) lines.push(...S.buildLines(ws, { maxChars: Math.round(A.num('submax', 38, 10)), mask: flags ? (w) => flags.has(w._o) : null, lang: $('sublang').value, detected: vr.lang }));
      off += p.e - p.s;
    }
    return lines;
  }
  async function addTeaser(f, o) {
    const short = () => { log('ℹ ' + T('Video 3 dakikadan kısa, fragman eklenmedi.')); return T('Video kısa, atlandı'); };
    if ((await seqInfo()).end < TEASER_MIN_VIDEO) return short(); // dinleme ve an secimi bosuna yapilmasin
    const vr = await findVr(f, { len: TEASER_PIECE, n: 14, teaser: true, detached: true });   // Shorts listesi oldugu gibi kalir
    if (!vr) return false;
    const items = vr.items;
    // kisa videoya fragman anlamsiz (videonun kendisini basa koyar); uzunda da videonun ~%8'ini gecmez
    if (vr.end < TEASER_MIN_VIDEO) return short();
    const target = Math.min((o && o.maxLen) || 30, Math.max(10, (o && o.len) || 20), Math.max(10, vr.end * ((o && o.maxShare) || 0.08)));
    const lv = vr.lv, step = 1 / A.WIN, thr = vr.loudThr;
    const loudAt = (t) => { const i = Math.round(t * step); return i < lv.length && lv[i] >= thr; };
    const lim = { min: TEASER_PMIN, max: TEASER_PMAX, total: vr.end, gap: SNAP_GAP, loudAt };
    const range = (it) => (it.hit != null ? X.teaserCut(vr.words, it, lim) : X.teaserRange(vr.words, it.s, it.e, Object.assign({ back: SNAP_BACK, fwd: SNAP_FWD }, lim)));
    const picks = X.teaserPicks(items, { target, skip: Math.min(TEASER_SKIP, vr.end * 0.1), spread: TEASER_SPREAD, maxN: TEASER_MAXN, until: vr.end * TEASER_TAIL, floor: TEASER_FLOOR, range });
    return placeTeaser(X.hookFirst(picks), o, vr);
  }
  // picks: [{s, e}] timeline araliklari; verilen sirayla art arda basa konur
  async function placeTeaser(picks, o, vr) {
    const info = await seqInfo();
    const fr = (t) => Math.round(t * info.fps) / info.fps;
    picks.forEach((p) => { p.s = fr(p.s); p.e = fr(p.e); });
    const q = await jsx('toolTeaser', { seqId: info.seqId, ranges: picks.map((p) => [p.s, p.e]), fps: info.fps, name: `${A.baseVideoName(info.name) || info.name} - Fragman`,
      flash: !!(o && o.flash), flashFrames: TEASER_FLASH, flashNames: ['Dip to White', 'Beyaza Dalma', 'Beyaza Geçiş', 'Beyaza Daldır', 'Weißblende', 'Fondu en blanc', 'Pasar a blanco', 'Fundido a blanco', 'Dissolvenza al bianco', 'Tuffo nel bianco', 'Mergulhar no branco', 'Transição para branco', 'ホワイトアウト', '흰색으로 물들이기', '흰색으로 디졸브'] });
    const dur = +q[0];
    // vurucu cumle gelince goruntu hafifce yaklasir
    const zooms = [];
    let at = 0;
    for (const p of picks) {
      const len = p.e - p.s;
      if (p.hit != null && p.hit - p.s < len - 0.8) zooms.push({ s: at + Math.max(0.2, p.hit - p.s), e: at + len - 0.05 });
      at += len;
    }
    if (zooms.length) {
      try { await jsx('toolZoomKeys', { seqId: info.seqId, track: 0, moments: zooms, zoom: TEASER_ZOOM, inDur: 0.15, outDur: 0.05, fx: 0.5, fy: 0.5 }); }
      catch (e) { log('⚠ ' + T('Fragman zoom') + ': ' + e.message); }
    }
    let subs = '';
    if (o && o.subs) {
      try {
        const got = await hearTwice(picks.map((p) => ({ words: vr.words.filter((w) => w.s >= p.s - 0.05 && w.e <= p.e + 0.05), pieces: piecesOf(vr.f.clips, p.s, p.e) })), vr, T('Fragman altyazısı'));
        if (got) { const words = got.reduce((a, b) => a.concat(b), []), f = S.findProfane(words, A.curseRules()); vr = Object.assign({}, vr, { words, flags: new Set(words.filter((w, i) => f[i])) }); }
      } catch (e) { if (A.isCancelled()) throw e; log('⚠ ' + T('Fragman altyazısı') + ': ' + e.message); }
      const lines = teaserSubLines(picks, vr);
      if (lines.length) {
        try { await A.styledSubtitles(lines, info.seqId, A.stamp() + '_fragman', info.fps, dur); subs = ` · ${T('altyazılı')}`; }
        catch (e) { log('⚠ ' + T('Fragman altyazısı') + ': ' + e.message); }
      }
    }
    log(`✔ ${T('Başa fragman eklendi')}: ${picks.map((p) => ytTime(p.s)).join(', ')} (${dur.toFixed(1)} ${T('sn')})`);
    return `${picks.length} ${T('an')} · ${dur.toFixed(1)} ${T('sn')}${subs}` + (+q[3] ? ` · ${T('beyaz flaş')}` : '');
  }

  Object.assign(U, { idle: () => { if (vrState && $('vr_list').childElementCount) loadPreviews(); }, addTeaser, findVr, exportList, clipSig, getVr: () => vrState, piecesOf, momentLine, _filterGraph: filterGraph });
})();
