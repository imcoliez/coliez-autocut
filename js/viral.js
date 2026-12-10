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
  const PREF_IDS = ['vr_subedit', 'vr_len', 'vr_n', 'vr_onlyuse', 'vr_style', 'vr_subsize', 'vr_subpos', 'vr_subcol', 'vr_mask', 'vr_focus', 'vr_bg', 'vr_zoom',
    'vr_vivid', 'vr_sharp', 'vr_mirror', 'vr_speed', 'vr_bar', 'vr_barcol', 'vr_lead', 'vr_tail', 'vr_snap', 'vr_relisten', 'vr_nofill', 'vr_clean', 'vr_duck',
    'vr_hook', 'vr_hooktxt', 'vr_hookdur', 'vr_hookcol', 'vr_hookbox', 'vr_wm', 'vr_end', 'vr_norm', 'vr_fade', 'vr_music', 'vr_musicdir', 'vr_musicvol', 'vr_cover', 'vr_q', 'vr_fps',
    'vr_preset', 'vr_pz', 'vr_shake', 'vr_flash', 'vr_slowzoom', 'vr_rhythm',
    'vr_endon', 'vr_endpre', 'vr_endcol', 'vr_endstyle', 'vr_endboxcol', 'vr_endpos', 'vr_endanim', 'vr_endsec', 'vr_enddim', 'vr_endsize'];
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
  U.showVal('vr_musicvol', (v) => v + '%');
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
    hookUi(); endUi(); showMusic(); showMusicDir();
  };
  const showMusic = () => { const m = $('vr_music').value; $('vr_musicname').textContent = m ? path.basename(m) : T('yok'); };
  showMusic();
  $('vr_musicpick').onclick = () => {
    const r = window.cep.fs.showOpenDialogEx(false, false, T('Müzik seç'), A.exportDir(), ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']);
    if (!r || !r.data || !r.data[0]) return;
    $('vr_music').value = r.data[0];
    $('vr_music').dispatchEvent(new Event('input'));
    showMusic();
  };
  $('vr_musicclear').onclick = () => { $('vr_music').value = ''; $('vr_music').dispatchEvent(new Event('input')); showMusic(); };
  // Varsayilan muzik klasoru: Belgeler degil Muzik klasoru (masaustunden silinse de etkilenmez).
  // Kayitli klasor tasinmis / silinmisse ve varsayilan varsa ona gecilir; kullanici "Kaldir" dediyse dokunulmaz.
  const DEFAULT_MUSIC = path.join(require('os').homedir(), 'Music', 'Coliez AutoCut Müzik');
  const MUSIC_OFF_KEY = 'coliezautocut_musicoff';
  (() => {
    const e = $('vr_musicdir'), cur = e.value;
    if (localStorage.getItem(MUSIC_OFF_KEY) === '1' || !fs.existsSync(DEFAULT_MUSIC)) return;
    if (!cur || !fs.existsSync(cur)) { e.value = DEFAULT_MUSIC; e.dispatchEvent(new Event('input')); }
  })();
  const showMusicDir = () => {
    const d = $('vr_musicdir').value;
    const n = d && window.ACMUSIC ? window.ACMUSIC.listTracks(d).length : 0;
    $('vr_musicdirname').textContent = d ? `${path.basename(d)} (${n} ${T('parça')})` : T('yok');
  };
  showMusicDir();
  $('vr_musicdirpick').onclick = () => {
    const r = window.cep.fs.showOpenDialogEx(false, true, T('Müzik klasörü seç'), $('vr_musicdir').value || A.exportDir());
    if (!r || !r.data || !r.data[0]) return;
    localStorage.removeItem(MUSIC_OFF_KEY);
    $('vr_musicdir').value = r.data[0];
    $('vr_musicdir').dispatchEvent(new Event('input'));
    showMusicDir();
  };
  // Muzik paketi: scripts/setup-music.ps1 (klasorde muzik varsa dokunmaz)
  $('vr_musicget').onclick = async () => {
    const b = $('vr_musicget');
    if (A.isBusy() || b.disabled) return;
    b.disabled = true;
    const old = b.textContent;
    b.textContent = T('İndiriliyor...');
    try {
      const r = await A.runPs('setup-music.ps1', []);
      if (r.code === 0 && fs.existsSync(DEFAULT_MUSIC)) {
        localStorage.removeItem(MUSIC_OFF_KEY);
        $('vr_musicdir').value = DEFAULT_MUSIC;
        $('vr_musicdir').dispatchEvent(new Event('input'));
      } else log('⚠ ' + T('Müzik paketi indirilemedi; internet bağlantısını kontrol edip tekrar dene.'));
    } finally {
      b.disabled = false; b.textContent = old; showMusicDir();
    }
  };
  $('vr_musiclist').onclick = () => {
    const f = path.join(A.extDir(), 'music', 'youtube-parca-listesi.txt');
    if (!fs.existsSync(f)) { log('⚠ ' + T('Parça listesi bulunamadı.')); return; }
    require('child_process').spawn('notepad.exe', [f], { detached: true, stdio: 'ignore' }).unref();
  };
  $('vr_musicdirclear').onclick = () => { localStorage.setItem(MUSIC_OFF_KEY, '1'); $('vr_musicdir').value = ''; $('vr_musicdir').dispatchEvent(new Event('input')); showMusicDir(); };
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
      const tx = el('span', 'tx', it.file ? '✔ ' + path.basename(it.file) : it.text);
      tx.title = `${ytTime(it.s)} - ${ytTime(it.e)}\n${it.text}` + (it.file ? '\n' + it.file : '');
      row.appendChild(tx);
      if (it.file && fs.existsSync(it.file)) row.appendChild(btn('▶', () => previewVr(it), T('Çıkan Shorts\'u burada izle')));
      row.appendChild(btn('MP4', () => exportVr([it]), T('Bu anı dikey MP4 olarak çıkar')));
      row.appendChild(btn(T('Seq'), () => shortsVr(it, k), T('Bu andan Premiere\'de dikey sequence oluştur')));
      box.appendChild(row);
      const why = el('div', 'why ' + v.verdict);
      why.appendChild(el('b', '', T(VERDICT[v.verdict])));
      const notes = v.good.slice(0, 2).map((r) => '+ ' + reasonText(r)).concat(v.bad.slice(0, 2).map((r) => '- ' + reasonText(r)));
      if (notes.length) why.appendChild(document.createTextNode(' · ' + notes.join(' · ')));
      why.title = badge.title;
      box.appendChild(why);
    });
    $('vr_acts').style.display = 'flex';
  }
  // Cikan MP4'u panelin icinde oynatir
  function previewVr(it) {
    const v = $('vr_prev');
    v.src = A.fileUrlOf(it.file) + '?' + Date.now();
    v.style.display = 'block';
    v.play().catch(() => { /* kullanici oynatir */ });
    v.scrollIntoView({ block: 'nearest' });
  }
  const markVr = (items) => sourceJob(async () => {
    const q = await jsx('toolMarkers', { seqId: vrState.seqId, items: items.map((x) => ({ s: x.s, e: x.e, name: `Viral ${x.score}/100 · ${T(VERDICT[x.vs.verdict])}`, comment: x.text })), color: 5 });
    return `${q[0]} ${T('marker eklendi')}`;
  }, 'vr_stat', null, T('Marker ekleniyor'), true);
  const shortsVr = (it, k) => sourceJob(async () => {
    const info = await seqInfo();
    const base = `${info.name} - Viral ${k + 1}`;
    const [s, e] = rangeOf(it);
    const q = await jsx('toolSubseq', { seqId: vrState.seqId, s, e, name: base + ` (${T('yatay')})` });
    await A.evalJSX(`app.project.openSequence(${JSON.stringify(q[1])})`);
    const sub = await seqInfo();
    const v = await jsx('toolShorts', { seqId: sub.seqId, w: SHORT_W, h: SHORT_H, fx: +$('vr_focus').value / 100, useInOut: false, name: base });
    return `${T('Dikey sequence oluşturuldu')}: ${v[0]}`;
  }, 'vr_stat', null, T('Shorts oluşturuluyor'), true);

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
    const items = X.highlights(tw.words, info.end, { len: (opts && opts.len) || +$('vr_len').value, n: (opts && opts.n) || +$('vr_n').value, loud, curse: (w) => !!flags[idx.get(w)] });
    if (!items.length) throw new Error(T('Video bu klip uzunluğu için çok kısa.'));
    // mutlak viral skor: en iyisi uste; zayif olanlar secili gelmez
    for (const it of items) {
      it.vs = X.viralScore({ words: tw.words.filter((w) => w.s >= it.s && w.e <= it.e), s: it.s, e: it.e, loud, curse: (w) => !!flags[idx.get(w)] });
      it.score = it.vs.score;
      it.on = $('vr_onlyuse').checked ? it.vs.verdict === 'use' : it.vs.verdict !== 'weak';
    }
    items.sort((a, b) => b.vs.score - a.vs.score);
    if (!items.some((x) => x.on)) items[0].on = true;
    vrState = { seqId: f.info.seqId, name: info.name, end: info.end, f, lv, loudThr, words: tw.words, flags: new Set(tw.words.filter((w, i) => flags[i])), items };
    renderVr();
    return items;
  }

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
    const lines = S.buildLines(ws, { maxChars: 40, maxDur: 6, gap: 0.6 });
    let i = 0;
    const cand = lines.map((l) => {
      const n = l.words.length, src = ws.slice(i, i + n);
      i += n;
      return { text: l.text, bad: src.some((w) => vr.flags.has(w) || X.isSlang(w.text)) };
    });
    return X.punchLine(cand, maxLen);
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

  // ---------- altyazi: klip icin dikkatli yeniden dinleme ----------
  // Secilen anlarin medya parcalari buyuk modelle tek seferde yeniden dinlenir; kelimeler cikti zamanina (0 = klip basi,
  // hiz oncesi) tasinir ve it.subWords'e yazilir. Motor yoksa ilk transkript kullanilir.
  const SUB_PAD = 3;
  async function prepareSubs(items) {
    for (const it of items) { it.subWords = null; it.range = rangeOf(it); it.pieces = piecesOf(vrState.f.clips, it.range[0], it.range[1]); }
    if ($('vr_style').value === 'none' || !$('vr_relisten').checked || !A.relisten) return;
    const wins = [], owner = [];
    for (const it of items) {
      let off = 0;
      // Pay: kesim noktasinda yarim kalan kelime yanlis duyulmasin diye ses iki yandan SUB_PAD kadar genis dinlenir,
      // sonra yalnizca klip icindeki kelimeler alinir
      for (const p of it.pieces) { wins.push({ media: p.media, stream: p.stream, lo: Math.max(0, p.m0 - SUB_PAD), hi: p.m0 + p.d + SUB_PAD }); owner.push({ it, off, p }); off += p.d; }
    }
    if (!wins.length) return;
    const res = await A.relisten(wins, T('Shorts altyazısı'));
    if (!res) return;
    for (const it of items) it.subWords = [];
    res.forEach((ws, i) => {
      const { it, off, p } = owner[i];
      const flat = S.flattenWords([{ t: ws.map((w) => w.w).join(' '), words: ws }], 0);
      for (const w of flat) {
        if (w.e <= p.m0 + 0.02 || w.s >= p.m0 + p.d - 0.02) continue; // parca disi (kesilen yer)
        it.subWords.push({ ...w, media: p.media, stream: p.stream, s: off + Math.max(0, w.s - p.m0), e: off + Math.min(p.d, w.e - p.m0) });
      }
    });
    for (const it of items) it.subWords.sort((x, y) => x.s - y.s);
  }
  // Klibin altyazi kelimeleri (cikti zamani, hiz oncesi) ve kufur bayraklari
  function clipWords(it) {
    const [s, e] = it.range;
    let ws, flags;
    if (it.subWords && it.subWords.length) {
      ws = it.subWords;
      const f = S.findProfane(ws, A.curseRules());
      flags = (w) => !!f[ws.indexOf(w)];
    } else {
      const orig = vrState.words.filter((w) => w.e > s + 0.05 && w.s < e - 0.05);
      ws = orig.map((w) => ({ ...w, s: Math.max(0, w.s - s), e: Math.min(e - s, w.e - s) }));
      flags = (w) => vrState.flags.has(orig[ws.indexOf(w)]);
    }
    if ($('vr_nofill').checked) ws = ws.filter((w) => !S.isFillerWord(w.text));
    return { ws, flags };
  }
  // Shorts guvenli alani: alttaki aciklama / sagdaki dugmeler altyazinin ustune binmesin
  function safeMargins(pos) {
    const m = { marginL: SHORT_W * 0.07, marginR: SHORT_W * 0.15 };
    if (pos === 'alt') m.marginV = SHORT_H * 0.24;
    else if (pos === 'ust') m.marginV = SHORT_H * ($('vr_hook').checked ? 0.21 : 0.12);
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
    const lines = S.buildLines(ws, { maxChars, maxDur: 3.5, gap: 0.5, minDur: 0.6, mask: masked ? (w) => flags(src[ws.indexOf(w)]) : null });
    const file = path.join(dir, `${tag}.ass`);
    const size = (SHORT_SUB_SIZE * subsize) / 100, pos = $('vr_subpos').value;
    fs.writeFileSync(file, S.buildAss(lines, Object.assign({ w: SHORT_W, h: SHORT_H, color: $('vr_subcol').value, size, preset: style, pos }, safeMargins(pos))), 'utf8');
    return file;
  }
  // Bitis yazisi altyaziyla ayni yerdeyse altyazinin ustune kaydirilir (yazilar ust uste binmesin)
  const END_Y = { ust: 0.2, orta: 0.5, alt: 0.72 }, END_Y_AWAY = { ust: 0.4, orta: 0.34, alt: 0.56 };
  function endY() {
    const p = $('vr_endpos').value;
    return $('vr_style').value !== 'none' && $('vr_subpos').value === p ? END_Y_AWAY[p] : END_Y[p];
  }
  // Klibin vurgu anlari (ses patlamalari): zoom / sarsinti / flas buraya gelir
  function punchOf(it) {
    const [s, e] = it.range;
    const dur = e - s;
    return X.punchMoments(vrState.lv, 1 / A.WIN, s, e, { max: Math.max(1, Math.round(dur / 6)), gap: 3, minDb: vrState.loudThr - 4 });
  }
  function overlayFile(it, dir, tag) {
    const [s, e] = it.range;
    let hook = '';
    if ($('vr_hook').checked) hook = $('vr_hooktxt').value.trim() || momentLine(vrState, it.s, it.e, HOOK_MAX) || '';
    const txt = X.overlayAss({
      w: SHORT_W, h: SHORT_H, dur: (e - s) / speed(), hook: hook.toLocaleUpperCase('tr'), hookDur: +$('vr_hookdur').value,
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

  // ---------- ses ----------
  let mixGain = null; // klasorden secilen parcanin esitlenmis sesi (null: kaydiricidaki deger)
  const JOIN_FADE = 0.012, LOUD_I = -14, LOUD_TP = -1.5, LOUD_LRA = 11;
  // Ses zinciri: parca birlesimlerinde tik onleme, hiz, ses netligi, muzik (konusmada kisilir), gecis, ses eslestirme.
  // ln: null (eslestirme yok) | 'measure' (1. gecis olcumu) | {input_i, ...} (2. gecis, olculen degerlerle)
  function audioChains(pieces, dur, music, ln) {
    const sp = speed(), out = [];
    pieces.forEach((p, i) => {
      let a = `[${i}:a:${p.stream - 1}]asetpts=PTS-STARTPTS,aresample=48000`;
      if (pieces.length > 1 && p.d > 4 * JOIN_FADE) a += `,afade=t=in:d=${JOIN_FADE},afade=t=out:st=${(p.d - JOIN_FADE).toFixed(3)}:d=${JOIN_FADE}`;
      out.push(a + `[a${i}]`);
    });
    out.push(pieces.map((p, i) => `[a${i}]`).join('') + `concat=n=${pieces.length}:v=0:a=1[ca0]`);
    let voice = '[ca0]' + (sp > 1.001 ? `atempo=${sp.toFixed(3)}` : 'anull');
    if ($('vr_clean').checked) voice += ',highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=180:makeup=1.5';
    let af;
    if (music >= 0) {
      const vol = (mixGain != null ? mixGain : (+$('vr_musicvol').value || 0) / 100).toFixed(3);
      // konusma bandinda hafif cukur: muzik sesin ustune binmez
      out.push(`[${music}:a:0]volume=${vol},equalizer=f=2000:t=q:w=1.3:g=-5,aresample=48000[mu0]`);
      if ($('vr_duck').checked) {
        // anahtar klibin tum sesi: konusma ya da yuksek oyun sesi gelince muzik ~10 dB geri cekilir, sessiz oyun sesinde kalir (olculdu)
        out.push(voice + ',asplit=2[ca][key]', '[mu0][key]sidechaincompress=threshold=0.05:ratio=4:attack=15:release=400[mu]');
      } else {
        out.push(voice + '[ca]', '[mu0]anull[mu]');
      }
      af = '[ca][mu]amix=inputs=2:duration=first:dropout_transition=0:normalize=0';
    } else {
      af = voice;
    }
    if ($('vr_fade').checked && dur > 2) af += `,afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${(dur - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`;
    if (ln === 'measure') af += `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA}:print_format=json`;
    else if (ln) {
      af += `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA}:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}` +
        `:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset}:linear=true,aresample=48000`;
    }
    out.push(af + '[oa]');
    return out;
  }
  // 1. gecis: klibin sesini olcer (iki gecisli loudnorm: Shorts icin tam -14 LUFS, pompalama yok)
  async function measureLoudness(pieces, dur, inputs, music) {
    const args = ['-hide_banner', '-nostats', ...inputs, '-filter_complex', audioChains(pieces, dur, music, 'measure').join(';'),
      '-map', '[oa]', '-t', dur.toFixed(3), '-f', 'null', '-'];
    const r = await A.runProc(A.ffmpegPath(), args, { keep: 8000 });
    const m = String(r.text).match(/\{[^{}]*"input_i"[^{}]*\}/);
    if (!m) return null;
    try {
      const j = JSON.parse(m[0]);
      return Number.isFinite(parseFloat(j.input_i)) && parseFloat(j.input_i) > -70 ? j : null;
    } catch (e) { return null; }
  }

  // ---------- goruntu ----------
  const ffColor = (hex) => '0x' + String(hex || '#FFD600').replace('#', '').toUpperCase();
  function videoChains(pieces, dur, subs, over, punch) {
    const fps = +$('vr_fps').value || 30, sp = speed();
    const out = pieces.map((p, i) => `[${i}:v:0]setpts=PTS-STARTPTS,fps=${fps}[v${i}]`);
    out.push(pieces.map((p, i) => `[v${i}]`).join('') + `concat=n=${pieces.length}:v=1:a=0[cv0]`);
    out.push(sp > 1.001 ? `[cv0]setpts=PTS/${sp.toFixed(3)}[cv]` : '[cv0]null[cv]');
    let vf = X.shortsFilter({ w: SHORT_W, h: SHORT_H, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: 'cv' });
    if ($('vr_mirror').checked) vf += ',hflip';
    const vivid = (+$('vr_vivid').value || 0) / 100;
    if (vivid > 0) vf += `,eq=saturation=${(1 + vivid * 0.6).toFixed(2)}:contrast=${(1 + vivid * 0.15).toFixed(3)}`;
    if ($('vr_sharp').checked) vf += ',unsharp=5:5:0.7';
    // izleyiciyi tutan zoom: vurgu anlarinda ani yakinlasma, ritimli hafif zoom, yavas yakinlasma, sarsinti (altyazidan once: yazilar sabit kalir)
    const pz = (+$('vr_pz').value || 0) / 100;
    const zev = X.zoomPlan(punch || [], dur, { amount: pz || 1, shake: $('vr_shake').checked, rhythm: $('vr_rhythm').checked ? RHYTHM_SEC : 0, speed: sp });
    const zf = X.zoomFilter(zev, dur, { slow: $('vr_slowzoom').checked ? SLOW_ZOOM : 0, w: SHORT_W, h: SHORT_H, fps });
    if (zf) vf += ',' + zf;
    // ass filtresi Windows yolunda ':' ile bozulur: calisma klasoru + goreli ad
    if (subs) vf += `,ass=${path.basename(subs)}`;
    if (over) vf += `,ass=${path.basename(over)}`;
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
  function filterGraph(pieces, dur, subs, over, music, ln, punch) {
    return videoChains(pieces, dur, subs, over, punch).concat(audioChains(pieces, dur, music, ln)).join(';');
  }

  async function exportOne(it, k, dir, pos) {
    if (!it.range) { it.range = rangeOf(it); it.pieces = piecesOf(vrState.f.clips, it.range[0], it.range[1]); }
    const pieces = it.pieces;
    if (!pieces.length) throw new Error(T('Bu aralıkta klip yok.'));
    const tag = `viral_${k + 1}_${it.score}`;
    const out = path.join(dir, `${tag}.mp4`);
    const dur = pieces.reduce((a, p) => a + p.d, 0) / speed();
    const inputs = [];
    pieces.forEach((p) => inputs.push('-ss', p.m0.toFixed(3), '-t', p.d.toFixed(3), '-i', p.media));
    const musicFile = it.music ? it.music.file : $('vr_music').value;
    let music = -1;
    mixGain = it.music ? it.music.gain : null;
    if (musicFile) {
      if (!fs.existsSync(musicFile)) throw new Error(T('Müzik dosyası bulunamadı: ') + musicFile);
      music = pieces.length;
      const ss = it.music && it.music.ss > 0 ? ['-ss', it.music.ss.toFixed(2)] : [];
      inputs.push(...ss, '-stream_loop', '-1', '-i', musicFile);
    }
    let ln = null;
    if ($('vr_norm').checked) {
      $('info').textContent = `Shorts ${k + 1} (${T('sıra')} ${pos}): ${T('ses ölçülüyor')}`;
      ln = await measureLoudness(pieces, dur, inputs, music);
      if (A.isCancelled()) throw new Error(T('İptal edildi.'));
      if (!ln) log('ℹ ' + T('Ses ölçülemedi, tek geçişli ses eşitleme kullanılıyor.'));
    }
    it.punch = punchOf(it);
    const subs = shortAss(it, dir, tag), over = overlayFile(it, dir, tag);
    let graph = filterGraph(pieces, dur, subs, over, music, ln, it.punch);
    if ($('vr_norm').checked && !ln) graph = graph.replace(/\[oa\]$/, `,loudnorm=I=${LOUD_I}:TP=${LOUD_TP}:LRA=${LOUD_LRA},aresample=48000[oa]`);
    const args = ['-y', '-v', 'error', '-progress', 'pipe:1', ...inputs, '-filter_complex', graph, '-map', '[ov]', '-map', '[oa]', '-t', dur.toFixed(3),
      '-c:v', 'libx264', ...(QUALITY[$('vr_q').value] || QUALITY.normal), '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out];
    const r = await A.runProc(A.ffmpegPath(), args, {
      spawn: { cwd: dir },
      onText: (t) => {
        const m = t.match(/out_time_us=(\d+)/g);
        if (!m) return;
        const sec = parseInt(m[m.length - 1].split('=')[1], 10) / 1e6;
        $('info').textContent = `Shorts ${k + 1} (${T('sıra')} ${pos}): %${Math.min(99, Math.round((100 * sec) / dur))}`;
      }
    });
    for (const f of [subs, over]) if (f) { try { fs.unlinkSync(f); } catch (err) { /* kalabilir */ } }
    if (A.isCancelled()) throw new Error(T('İptal edildi.'));
    if (r.code !== 0 || !fs.existsSync(out)) throw new Error(T('MP4 çıkarılamadı: ') + String(r.text).slice(-300));
    it.file = out;
    return out;
  }
  function shortsDir() {
    return A.videoDir(vrState.name, 'Shorts');
  }
  // Shorts altyazisini cikarmadan once kontrol ekrani (Altyazi > "Cikarmadan once kontrol edeyim")
  async function reviewSubs(items) {
    for (const it of items) {
      if (it.subWords && it.subWords.length) continue;
      const [s, e] = it.range;
      it.subWords = vrState.words.filter((w) => w.e > s + 0.05 && w.s < e - 0.05).map((w) => ({ ...w, s: Math.max(0, w.s - s), e: Math.min(e - s, w.e - s) }));
    }
    const groups = items.map((it) => ({ title: `Shorts ${vrState.items.indexOf(it) + 1} · ${ytTime(it.s)}`, words: it.subWords }));
    const r = await window.ACEDITWORDS(groups, { okText: T('Shorts çıkar') });
    if (!r) throw new Error(T('İptal edildi.'));
    items.forEach((it, i) => { it.subWords = r[i]; });
  }
  // Muzik klasoru seciliyse her klibe heyecanina uyan parca (klasor yoksa tek parca / muziksiz)
  async function chooseMusic(items) {
    items.forEach((it) => { delete it.music; });
    const dir = $('vr_musicdir').value, M = window.ACMUSIC;
    if (!dir || !M) return;
    const lib = await M.library(dir, (i, n, name) => { $('info').textContent = `${T('Müzikler inceleniyor')} ${i}/${n}: ${name}`; });
    if (A.isCancelled()) throw new Error(T('İptal edildi.'));
    if (!lib.length) { log('ℹ ' + T('Müzik klasöründe kullanılabilir parça yok; müziksiz devam ediliyor.')); return; }
    const exc = items.map((it) => {
      if (!it.range) { it.range = rangeOf(it); it.pieces = piecesOf(vrState.f.clips, it.range[0], it.range[1]); }
      const dur = it.range[1] - it.range[0];
      return M.clipExcitement(it.vs && it.vs.parts, punchOf(it).length, dur);
    });
    const pick = M.pickTracks(exc, lib);
    const vol = (+$('vr_musicvol').value || 0) / 100;
    items.forEach((it, i) => {
      const t = lib[pick[i]];
      if (!t) return;
      const dur = (it.range[1] - it.range[0]) / speed();
      it.music = { file: t.file, name: t.name, gain: M.musicGain(vol, t.db), ss: M.startAt(t, exc[i], dur), exc: exc[i] };
    });
  }
  // Shorts / Reels kapagi: klibin vurgu anlarindan dikey kadrajla (altyazisiz) 3 aday kare, en canlisina yazi
  const COVER_CANDS = 3;
  // Klibin t anindaki dikey kare (Shorts kadraji, altyazisiz)
  async function grabVertical(t, file, clips) {
    const C = window.ACSHCOVER, p = piecesOf(clips || vrState.f.clips, t, t + 0.1)[0];
    if (!p) return null;
    const vf = X.shortsFilter({ w: C.CW, h: C.CH, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: '0:v' });
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-ss', p.m0.toFixed(3), '-i', p.media, '-filter_complex', vf + '[o]', '-map', '[o]', '-frames:v', '1', '-q:v', '2', file]);
    return r.code === 0 && fs.existsSync(file) ? file : null;
  }
  async function makeCover(it, dir, tag) {
    const C = window.ACSHCOVER;
    if (!C || !$('vr_cover').checked) return null;
    const [s, e] = it.range, clips = vrState.f.clips;
    const hits = (it.punch || []).map((p) => s + p.t).filter((t) => t > s + 0.5 && t < e - 0.5);
    const times = (hits.length ? hits : [s + (e - s) * 0.35, s + (e - s) * 0.5, s + (e - s) * 0.65]).slice(0, COVER_CANDS);
    const frames = [];
    for (let i = 0; i < times.length; i++) {
      const f = await grabVertical(times[i], path.join(dir, `${tag}_kare${i}.jpg`), clips);
      if (f) frames.push({ file: f, t: times[i] });
    }
    const text = $('vr_hooktxt').value.trim() || momentLine(vrState, it.s, it.e, HOOK_MAX) || '';
    const out = await C.make(frames, text, path.join(dir, `${tag}_kapak.jpg`), (t, f) => grabVertical(t, f, clips));
    frames.forEach((f) => { try { fs.unlinkSync(f.file); } catch (e) { /* kalabilir */ } });
    return out;
  }
  async function exportList(items, review) {
    const dir = shortsDir(), t0 = Date.now();
    await prepareSubs(items);
    if (A.isCancelled()) throw new Error(T('İptal edildi.'));
    if ($('vr_style').value !== 'none' && (review === undefined ? $('vr_subedit').checked : review) && window.ACEDITWORDS) await reviewSubs(items);
    await chooseMusic(items);
    if (window.ACSHCOVER) window.ACSHCOVER.reset();
    for (let i = 0; i < items.length; i++) {
      const k = vrState.items.indexOf(items[i]);
      A.setProgress(i / items.length);
      const out = await exportOne(items[i], k, dir, `${i + 1}/${items.length}`);
      try {
        $('info').textContent = `Shorts ${k + 1}: ${T('kapak yapılıyor')}`;
        await makeCover(items[i], dir, `viral_${k + 1}_${items[i].score}`);
      } catch (e) { log('⚠ ' + T('Shorts kapağı yapılamadı: ') + e.message); }
      log(`✔ Shorts ${k + 1} (${items[i].score}/100, ${ytTime(items[i].s)})${items[i].music ? ' · ' + T('müzik') + ': ' + items[i].music.name : ''}: ${out}`);
      renderVr();
    }
    A.setProgress(1);
    vrState.dir = dir;
    log(`✔ ${items.length} ${T('dikey Shorts çıkarıldı')} (${fmt((Date.now() - t0) / 1000)}): ${dir}`);
    return `${items.length} ${T('Shorts MP4 hazır')} · ${T('klasörü aç ile bak')}`;
  }
  const exportVr = (items) => sourceJob(async () => {
    if (!vrState) throw new Error(T('Önce anları bul.'));
    const sel = items.filter((x) => x.on !== false);
    if (!sel.length) throw new Error(T('Seçili an yok.'));
    return exportList(sel);
  }, 'vr_stat', null, T('Shorts çıkarılıyor'), true);
  $('vr_expall').onclick = () => { if (vrState) exportVr(vrState.items); };
  $('vr_markall').onclick = () => { if (vrState) markVr(vrState.items.filter((x) => x.on !== false)); };
  $('vr_open').onclick = () => { const d = vrState && (vrState.dir || shortsDir()); if (d) A.evalJSX('openFolder(' + JSON.stringify(d) + ')'); };
  $('vr_find').onclick = () => sourceJob(async (f) => {
    const items = await findVr(f);
    if (!items) return false;
    const use = items.filter((x) => x.vs.verdict === 'use').length;
    return `${items.length} ${T('an bulundu')} · ${T('en iyisi')} ${items[0].score}/100 · ${use} ${T('tanesi kesin kullanılmalı')}`;
  }, 'vr_stat', null, T('Viral anlar aranıyor'));
  $('vr_auto').onclick = () => sourceJob(async (f) => {
    const items = await findVr(f);
    if (!items) return false;
    return exportList(items.filter((x) => x.on !== false));
  }, 'vr_stat', null, T('Viral Shorts çıkarılıyor'));

  // Kapak bolumu (js/thumb.js) viral anlari kullanir
  Object.assign(U, { findVr, exportList, getVr: () => vrState, piecesOf, momentLine, _filterGraph: filterGraph });
})();
