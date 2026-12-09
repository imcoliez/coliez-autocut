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
  const PREF_IDS = ['vr_len', 'vr_n', 'vr_onlyuse', 'vr_style', 'vr_subsize', 'vr_subpos', 'vr_subcol', 'vr_mask', 'vr_focus', 'vr_bg', 'vr_zoom',
    'vr_vivid', 'vr_sharp', 'vr_mirror', 'vr_speed', 'vr_bar', 'vr_barcol', 'vr_lead', 'vr_tail',
    'vr_hook', 'vr_hooktxt', 'vr_hookdur', 'vr_hookcol', 'vr_hookbox', 'vr_wm', 'vr_end', 'vr_norm', 'vr_fade', 'vr_music', 'vr_musicvol', 'vr_q', 'vr_fps'];
  const BAR_H = 14;
  let vrState = null;

  U.bindPrefs('coliezautocut_viral', PREF_IDS, (id) => { if (id === 'vr_hook') hookUi(); });
  U.showVal('vr_focus', (v) => focusName(+v));
  U.showVal('vr_subsize', (v) => v + '%');
  U.showVal('vr_zoom', (v) => v + '%');
  U.showVal('vr_lead', (v) => (+v).toFixed(1) + ' sn');
  U.showVal('vr_tail', (v) => (+v).toFixed(1) + ' sn');
  U.showVal('vr_vivid', (v) => v + '%');
  U.showVal('vr_musicvol', (v) => v + '%');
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
  function hookUi() { $('vr_hookbox_row').style.display = $('vr_hook').checked ? 'block' : 'none'; }
  hookUi();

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
    vrState = { seqId: f.info.seqId, name: info.name, end: info.end, f, lv, words: tw.words, flags: new Set(tw.words.filter((w, i) => flags[i])), items };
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
  // Klip araligi + basa / sona pay
  function rangeOf(it) {
    const s = Math.max(0, it.s - (+$('vr_lead').value || 0));
    const e = Math.min(vrState.end || it.e, it.e + (+$('vr_tail').value || 0));
    return [s, e];
  }
  const speed = () => Math.min(1.5, Math.max(1, +$('vr_speed').value || 1));
  function shortAss(s, e, dir, tag) {
    const style = $('vr_style').value;
    if (style === 'none') return null;
    const sp = speed();
    const orig = vrState.words.filter((w) => w.s >= s - 0.01 && w.e <= e + 0.3);
    const ws = orig.map((w) => ({ ...w, s: Math.max(0, w.s - s) / sp, e: Math.max(0, w.e - s) / sp }));
    if (!ws.length) return null;
    const masked = $('vr_mask').checked;
    const lines = S.buildLines(ws, { maxChars: 28, mask: masked ? (w) => vrState.flags.has(orig[ws.indexOf(w)]) : null });
    const file = path.join(dir, `${tag}.ass`);
    const size = SHORT_SUB_SIZE * (+$('vr_subsize').value || 100) / 100;
    fs.writeFileSync(file, S.buildAss(lines, { w: SHORT_W, h: SHORT_H, color: $('vr_subcol').value, size, preset: style, pos: $('vr_subpos').value }), 'utf8');
    return file;
  }
  function overlayFile(it, s, e, dir, tag) {
    let hook = '';
    if ($('vr_hook').checked) hook = $('vr_hooktxt').value.trim() || momentLine(vrState, it.s, it.e, HOOK_MAX) || '';
    const txt = X.overlayAss({
      w: SHORT_W, h: SHORT_H, dur: (e - s) / speed(), hook: hook.toLocaleUpperCase('tr'), hookDur: +$('vr_hookdur').value,
      hookColor: $('vr_hookcol').value, hookBox: $('vr_hookbox').checked, wm: $('vr_wm').value, end: $('vr_end').value
    });
    if (!txt) return null;
    const file = path.join(dir, `${tag}_ust.ass`);
    fs.writeFileSync(file, txt, 'utf8');
    return file;
  }
  const ffColor = (hex) => '0x' + String(hex || '#FFD600').replace('#', '').toUpperCase();
  // dur: cikti suresi (hiz uygulanmis). music: muzik girdisinin sirasi (yoksa -1)
  function filterGraph(pieces, dur, subs, over, music) {
    const fps = +$('vr_fps').value || 30, sp = speed();
    const parts = pieces.map((p, i) => `[${i}:v:0]setpts=PTS-STARTPTS,fps=${fps}[v${i}];[${i}:a:${p.stream - 1}]asetpts=PTS-STARTPTS,aresample=48000[a${i}]`);
    const cat = pieces.map((p, i) => `[v${i}][a${i}]`).join('') + `concat=n=${pieces.length}:v=1:a=1[cv0][ca0]`;
    const chains = parts.concat([cat]);
    if (sp > 1.001) chains.push(`[cv0]setpts=PTS/${sp.toFixed(3)}[cv];[ca0]atempo=${sp.toFixed(3)}[ca]`);
    else chains.push('[cv0]null[cv];[ca0]anull[ca]');
    let vf = X.shortsFilter({ w: SHORT_W, h: SHORT_H, mode: $('vr_bg').value, zoom: (+$('vr_zoom').value || 100) / 100, fx: +$('vr_focus').value / 100, input: 'cv' });
    if ($('vr_mirror').checked) vf += ',hflip';
    const vivid = (+$('vr_vivid').value || 0) / 100;
    if (vivid > 0) vf += `,eq=saturation=${(1 + vivid * 0.6).toFixed(2)}:contrast=${(1 + vivid * 0.15).toFixed(3)}`;
    if ($('vr_sharp').checked) vf += ',unsharp=5:5:0.7';
    // ass filtresi Windows yolunda ':' ile bozulur: calisma klasoru + goreli ad
    if (subs) vf += `,ass=${path.basename(subs)}`;
    if (over) vf += `,ass=${path.basename(over)}`;
    const fade = $('vr_fade').checked && dur > 2, st = (dur - FADE_OUT).toFixed(3);
    const vfade = fade ? `,fade=t=in:st=0:d=${FADE_IN},fade=t=out:st=${st}:d=${FADE_OUT}` : '';
    if ($('vr_bar').value !== 'none') {
      const y = $('vr_bar').value === 'top' ? 0 : SHORT_H - BAR_H;
      chains.push(vf + '[vm]', `color=c=${ffColor($('vr_barcol').value)}:s=${SHORT_W}x${BAR_H}:r=${fps}:d=${dur.toFixed(3)}[pb]`,
        `[vm][pb]overlay=x='-w+w*t/${dur.toFixed(3)}':y=${y}:shortest=1${vfade}[ov]`);
    } else {
      chains.push(vf + vfade + '[ov]');
    }
    let af = '[ca]anull';
    if (music >= 0) {
      const vol = ((+$('vr_musicvol').value || 0) / 100).toFixed(2);
      chains.push(`[${music}:a:0]volume=${vol},aresample=48000[mu]`);
      af = '[ca][mu]amix=inputs=2:duration=first:dropout_transition=0:normalize=0';
    }
    if (fade) af += `,afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${st}:d=${FADE_OUT}`;
    if ($('vr_norm').checked) af += ',loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000';
    chains.push(af + '[oa]');
    return chains.join(';');
  }
  async function exportOne(it, k, dir, pos) {
    const [s, e] = rangeOf(it);
    const pieces = piecesOf(vrState.f.clips, s, e);
    if (!pieces.length) throw new Error(T('Bu aralıkta klip yok.'));
    const tag = `viral_${k + 1}_${it.score}`;
    const out = path.join(dir, `${tag}.mp4`);
    const dur = pieces.reduce((a, p) => a + p.d, 0) / speed();
    const subs = shortAss(s, e, dir, tag), over = overlayFile(it, s, e, dir, tag);
    const args = ['-y', '-v', 'error', '-progress', 'pipe:1'];
    pieces.forEach((p) => args.push('-ss', p.m0.toFixed(3), '-t', p.d.toFixed(3), '-i', p.media));
    const musicFile = $('vr_music').value;
    let music = -1;
    if (musicFile) {
      if (!fs.existsSync(musicFile)) throw new Error(T('Müzik dosyası bulunamadı: ') + musicFile);
      music = pieces.length;
      args.push('-stream_loop', '-1', '-i', musicFile);
    }
    args.push('-filter_complex', filterGraph(pieces, dur, subs, over, music), '-map', '[ov]', '-map', '[oa]', '-t', dur.toFixed(3),
      '-c:v', 'libx264', ...(QUALITY[$('vr_q').value] || QUALITY.normal), '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out);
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
    const safe = String(vrState.name || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
    const dir = path.join(A.exportDir(), `${safe} Shorts`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  async function exportList(items) {
    const dir = shortsDir(), t0 = Date.now();
    for (let i = 0; i < items.length; i++) {
      const k = vrState.items.indexOf(items[i]);
      A.setProgress(i / items.length);
      const out = await exportOne(items[i], k, dir, `${i + 1}/${items.length}`);
      log(`✔ Shorts ${k + 1} (${items[i].score}/100, ${ytTime(items[i].s)}): ${out}`);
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
  Object.assign(U, { findVr, getVr: () => vrState, piecesOf, momentLine });
})();
