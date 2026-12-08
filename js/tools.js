// Coliez AutoCut - Araclar sekmesi: YouTube bolumleri, tekrarlar, otomatik zoom, Shorts, viral anlar,
// konusana gore kamera, video gecisleri, efekt kutuphanesi. Mantik js/tools-core.js'te, Premiere tarafi jsx/tools.jsx'te.
(function () {
  'use strict';
  const A = window.ACF, X = window.ACTOOLS;
  if (!A || !X) return;
  const { $, T, log, fmt, ytTime, S, sourceJob, timelineWords } = A;
  const fs = require('fs');
  const path = require('path');

  // ---------- ortak ----------
  async function jsx(fn, plan) {
    const r = String(await A.evalJSXTimeout(fn + '(' + JSON.stringify(plan) + ')', 600000));
    const q = r.split('|');
    if (q[0] !== 'OK') throw new Error(I18N(q.slice(1).join('|') || r));
    return q.slice(1);
  }
  const I18N = (m) => (window.ACI18N ? window.ACI18N.tx(m) : m);
  async function seqInfo() {
    const o = JSON.parse(String(await A.evalJSX('toolSeqInfo()')));
    if (o.error) throw new Error(I18N(o.error));
    return o;
  }
  // In/Out varsa o aralik, yoksa tum sequence
  function rangeOf(info) {
    const a = info.in > 0 ? info.in : 0;
    const b = info.out > a + 0.5 && info.out < info.end - 0.01 ? info.out : info.end;
    return [a, b];
  }
  async function backupIfWanted(seqId) {
    if (!$('backup').checked) return;
    const r = String(await A.evalJSX('backupSequence(' + JSON.stringify(seqId) + ')'));
    if (r.indexOf('OK') === 0) log('ℹ ' + T('Sequence yedeği alındı (Project panelinde "Copy").'));
  }
  const goTo = (seqId, t) => A.evalJSX('goTo(' + JSON.stringify({ seqId, t }) + ')');
  async function sourceLines(f, label, opts) {
    const tw = await timelineWords(f.clips, [], true, label);
    if (!tw.words.length) return null;
    return { words: tw.words, lines: S.buildLines(tw.words, opts) };
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, fn, title) {
    const b = el('button', '', text);
    if (title) b.title = title;
    b.onclick = fn;
    return b;
  }
  const timeCell = (seqId, t) => { const s = el('span', 'tm', ytTime(t)); s.title = T('Oynatma kafasını buraya götür'); s.onclick = () => goTo(seqId, t); return s; };
  const saveText = (prefix, text) => {
    const dir = A.exportDir();
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* var */ }
    const file = path.join(dir, `${prefix}_${A.stamp()}.txt`);
    fs.writeFileSync(file, text.replace(/\n/g, '\r\n') + '\r\n', 'utf8');
    return file;
  };

  // Kaynagin ses seviyesi timeline zamaninda (dB, WIN adimli). Analiz onbellegini kullanir.
  async function timelineLevels(clips, end, label) {
    const n = Math.ceil(end / A.WIN) + 1, out = new Float32Array(n).fill(-100);
    for (const g of A.mediaGroups(clips)) {
      const db = await A.analyzeMedia(g.media, g.stream, g.key, false, label);
      for (const c of clips) {
        if (c.key !== g.key) continue;
        const i0 = Math.max(0, Math.floor(c.inPoint / A.WIN)), i1 = Math.min(db.length, Math.ceil(c.outPoint / A.WIN));
        for (let i = i0; i < i1; i++) {
          const t = Math.round((c.start + (i * A.WIN - c.inPoint)) / A.WIN);
          if (t >= 0 && t < n && db[i] > out[t]) out[t] = db[i];
        }
      }
    }
    return out;
  }
  function percentile(arr, p, min) {
    const v = [];
    for (let i = 0; i < arr.length; i += 5) if (arr[i] > min) v.push(arr[i]);
    if (!v.length) return min;
    v.sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(v.length * p))];
  }
  // Sabit adimli (step sn) en yuksek dB dizisi
  function downsample(levels, step) {
    const k = Math.max(1, Math.round(step / A.WIN)), out = new Float32Array(Math.ceil(levels.length / k));
    for (let i = 0; i < out.length; i++) {
      let m = -100;
      for (let j = i * k; j < Math.min(levels.length, (i + 1) * k); j++) if (levels[j] > m) m = levels[j];
      out[i] = m;
    }
    return out;
  }

  // ---------- YouTube bolumleri ----------
  let chState = null;
  function renderCh() {
    const box = $('ch_list');
    box.textContent = '';
    if (!chState) { $('ch_acts').style.display = 'none'; return; }
    chState.list.forEach((c, k) => {
      const row = el('div', 'trow');
      row.appendChild(timeCell(chState.seqId, c.s));
      const inp = el('input');
      inp.type = 'text'; inp.value = c.title;
      inp.oninput = () => { c.title = inp.value; };
      row.appendChild(inp);
      if (k > 0) row.appendChild(btn('✕', () => { chState.list.splice(k, 1); renderCh(); }, T('Bu bölümü sil (öncekiyle birleşir)')));
      box.appendChild(row);
    });
    $('ch_acts').style.display = 'flex';
  }
  $('ch_find').onclick = () => sourceJob(async (f) => {
    const r = await sourceLines(f, T('Bölümler'), { maxChars: 110, maxDur: 15, gap: 1.2 });
    if (!r) return false;
    const info = await seqInfo();
    const list = X.chapters(r.lines, info.end, $('ch_den').value);
    if (!list.length) throw new Error(T('Video bölüm için çok kısa (YouTube en az 3 bölüm ve her biri 10 sn ister).'));
    chState = { seqId: f.info.seqId, list };
    renderCh();
    log(`✔ ${list.length} ${T('bölüm bulundu')}:\n${X.chaptersText(list)}`);
    return `${list.length} ${T('bölüm bulundu')} · ${T('başlıkları düzenleyebilirsin')}`;
  }, 'ch_stat', null, T('Bölümler bulunuyor'));
  $('ch_copy').onclick = () => {
    if (!chState) return;
    const ok = A.copyText(X.chaptersText(chState.list));
    log(ok ? '✔ ' + T('Bölümler panoya kopyalandı, açıklamaya yapıştırabilirsin.') : '⚠ ' + T('Panoya kopyalanamadı.'));
  };
  $('ch_save').onclick = () => {
    if (!chState) return;
    log('✔ ' + T('Bölümler kaydedildi') + ': ' + saveText('bolumler', X.chaptersText(chState.list)));
  };
  $('ch_mark').onclick = () => sourceJob(async () => {
    if (!chState) return false;
    const info = await seqInfo();
    const items = chState.list.map((c, k) => ({ s: c.s, e: k + 1 < chState.list.length ? chState.list[k + 1].s : info.end, name: c.title }));
    const q = await jsx('toolMarkers', { seqId: chState.seqId, items, color: 3 });
    return `${q[0]} ${T('bölüm markerı eklendi')}`;
  }, 'ch_stat', null, T('Marker ekleniyor'), true);

  // ---------- tekrar edilen cumleler ----------
  let repState = null;
  function renderRep() {
    const box = $('rep_list');
    box.textContent = '';
    if (!repState || !repState.items.length) { $('rep_acts').style.display = 'none'; return; }
    for (const it of repState.items) {
      const row = el('div', 'trow');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = it.on; cb.onchange = () => { it.on = cb.checked; };
      row.appendChild(cb);
      row.appendChild(timeCell(repState.seqId, it.s));
      const tx = el('span', 'tx');
      tx.appendChild(el('b', '', (it.kind === 'yarim' ? T('Yarım') : T('Tekrar')) + ` (${fmt(it.e - it.s)}): `));
      tx.appendChild(document.createTextNode(it.text + '  →  ' + it.again));
      tx.title = `${it.text}\n→ ${it.again}`;
      row.appendChild(tx);
      box.appendChild(row);
    }
    $('rep_acts').style.display = 'flex';
  }
  $('rep_find').onclick = () => sourceJob(async (f) => {
    const r = await sourceLines(f, T('Tekrarlar'), { maxChars: 200, maxDur: 20, gap: 0.6 });
    if (!r) return false;
    const items = X.repeats(r.lines).map((x) => ({ ...x, on: true }));
    repState = { seqId: f.info.seqId, fps: f.info.fps, items };
    renderRep();
    return items.length ? `${items.length} ${T('tekrar bulundu')} · ${T('kontrol et, sonra kes')}` : T('Tekrar bulunamadı.');
  }, 'rep_stat', null, T('Tekrarlar aranıyor'));
  $('rep_mark').onclick = () => sourceJob(async () => {
    const sel = repState ? repState.items.filter((x) => x.on) : [];
    if (!sel.length) throw new Error(T('Seçili tekrar yok.'));
    const q = await jsx('toolMarkers', { seqId: repState.seqId, items: sel.map((x) => ({ s: x.s, e: x.e, name: T('Tekrar'), comment: x.text })), color: 1 });
    return `${q[0]} ${T('marker eklendi')}`;
  }, 'rep_stat', null, T('Marker ekleniyor'), true);
  $('rep_cut').onclick = () => sourceJob(async () => {
    const sel = repState ? repState.items.filter((x) => x.on && x.e - x.s > 0.05) : [];
    if (!sel.length) throw new Error(T('Seçili tekrar yok.'));
    await backupIfWanted(repState.seqId);
    const cuts = sel.map((x) => [x.s, x.e]).sort((a, b) => a[0] - b[0]);
    const q = await jsx('applyChunk', { seqId: repState.seqId, fps: repState.fps, cuts, ripple: true });
    const saved = cuts.reduce((a, c) => a + c[1] - c[0], 0);
    repState = null; renderRep();
    log(`✔ ${cuts.length} ${T('tekrar kesildi')}, ~${fmt(saved)} ${T('kısaldı')}.` + (+q[1] ? ` (${q[1]} ${T('kilitli track atlandı')})` : ''));
    return `${cuts.length} ${T('tekrar kesildi')} · -${fmt(saved)}`;
  }, 'rep_stat', null, T('Tekrarlar kesiliyor'), true);

  // ---------- otomatik zoom ----------
  const ZOOM_SMOOTH = { inDur: 0.35, outDur: 0.45 }, ZOOM_SNAP = { inDur: 0.05, outDur: 0.08 };
  $('zm_amt').oninput = () => { $('zm_val').textContent = $('zm_amt').value + '%'; };
  const focusOf = () => $('zm_focus').value.split(',').map(Number);
  $('zm_go').onclick = () => {
    const mode = $('zm_mode').value, track = +$('zm_track').value, zoom = +$('zm_amt').value;
    const [fx, fy] = focusOf();
    if (mode === 'jump') {
      return sourceJob(async () => {
        const info = await seqInfo(), [a, b] = rangeOf(info);
        await backupIfWanted(info.seqId);
        const q = await jsx('toolZoomJump', { seqId: info.seqId, track, a, b, zoom, fx, fy });
        if (+q[1] < 2) throw new Error(T('V track\'inde kesim yok: önce sessizlikleri kes, atlamalı zoom kesimler arasında çalışır.'));
        return `${q[0]}/${q[1]} ${T('klibe zoom eklendi')}`;
      }, 'zm_stat', null, T('Zoom ekleniyor'), true);
    }
    return sourceJob(async (f) => {
      const r = await sourceLines(f, T('Zoom'), { maxChars: 60, maxDur: 6, gap: 0.7 });
      if (!r) return false;
      const info = await seqInfo(), [a, b] = rangeOf(info);
      const moments = X.zoomMoments(r.lines.filter((l) => l.s >= a && l.e <= b), +$('zm_freq').value);
      if (!moments.length) throw new Error(T('Vurgulu an bulunamadı.'));
      await backupIfWanted(info.seqId);
      const d = mode === 'snap' ? ZOOM_SNAP : ZOOM_SMOOTH;
      const q = await jsx('toolZoomKeys', { seqId: info.seqId, track, moments, zoom, inDur: d.inDur, outDur: d.outDur, fx, fy });
      return `${q[0]} ${T('zoom eklendi')}` + (+q[1] ? ` · ${q[1]} ${T('atlandı (klip sınırı)')}` : '');
    }, 'zm_stat', null, T('Zoom ekleniyor'));
  };
  $('zm_clear').onclick = () => sourceJob(async () => {
    const info = await seqInfo(), [a, b] = rangeOf(info);
    const q = await jsx('toolZoomClear', { seqId: info.seqId, track: +$('zm_track').value, a, b });
    return `${q[0]} ${T('klipte zoom temizlendi')}`;
  }, 'zm_stat', null, T('Zoom temizleniyor'), true);

  // ---------- Shorts / dikey ----------
  const focusName = (v) => (v < 35 ? T('Sol') : v > 65 ? T('Sağ') : T('Orta'));
  $('sh_focus').oninput = () => { $('sh_fval').textContent = focusName(+$('sh_focus').value); };
  async function makeVertical(info, useInOut, name) {
    const [w, h] = $('sh_fmt').value.split('x').map(Number);
    return jsx('toolShorts', { seqId: info.seqId, w, h, fx: +$('sh_focus').value / 100, useInOut, name });
  }
  $('sh_go').onclick = () => sourceJob(async () => {
    const info = await seqInfo();
    const useInOut = $('sh_inout').checked;
    if (useInOut && !(info.out > info.in + 0.5)) throw new Error(T('In/Out ayarlı değil.'));
    const q = await makeVertical(info, useInOut, `${info.name} - ${T('Dikey')}`);
    log(`✔ ${T('Dikey sequence oluşturuldu')}: ${q[0]} (${q[1]} ${T('klip yeniden çerçevelendi')}). ${T('Yazı/grafik katmanlarını kontrol et.')}`);
    return `${T('Dikey sequence oluşturuldu')}: ${q[0]}`;
  }, 'sh_stat', null, T('Dikey kopya oluşturuluyor'), true);

  // ---------- viral anlar -> dikey Shorts MP4 ----------
  // Anlar timeline zamaninda bulunur; MP4 ffmpeg ile dogrudan kaynak medyadan cikarilir (timeline'daki kesimler korunur):
  // aralik klip parcalarina bolunur, parcalar birlestirilir, 9:16 doldurulup odak noktasina gore kirpilir, altyazi gomulur.
  let vrState = null;
  const SHORT_W = 1080, SHORT_H = 1920, SHORT_SUB_SIZE = 1.3;
  $('vr_focus').oninput = () => { $('vr_fval').textContent = focusName(+$('vr_focus').value); };
  function renderVr() {
    const box = $('vr_list');
    box.textContent = '';
    if (!vrState || !vrState.items.length) { $('vr_acts').style.display = 'none'; return; }
    vrState.items.forEach((it, k) => {
      const row = el('div', 'trow');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = it.on !== false; cb.onchange = () => { it.on = cb.checked; };
      row.appendChild(cb);
      row.appendChild(el('span', 'sc', '%' + it.score));
      row.appendChild(timeCell(vrState.seqId, it.s));
      const tx = el('span', 'tx', it.file ? '✔ ' + path.basename(it.file) : it.text);
      tx.title = `${ytTime(it.s)} - ${ytTime(it.e)}\n${it.text}` + (it.file ? '\n' + it.file : '');
      row.appendChild(tx);
      row.appendChild(btn('MP4', () => exportVr([it]), T('Bu anı dikey MP4 olarak çıkar')));
      row.appendChild(btn(T('Seq'), () => shortsVr(it, k), T('Bu andan Premiere\'de dikey sequence oluştur')));
      box.appendChild(row);
    });
    $('vr_acts').style.display = 'flex';
  }
  const markVr = (items) => sourceJob(async () => {
    const q = await jsx('toolMarkers', { seqId: vrState.seqId, items: items.map((x) => ({ s: x.s, e: x.e, name: `Viral %${x.score}`, comment: x.text })), color: 5 });
    return `${q[0]} ${T('marker eklendi')}`;
  }, 'vr_stat', null, T('Marker ekleniyor'), true);
  const shortsVr = (it, k) => sourceJob(async () => {
    const info = await seqInfo();
    const base = `${info.name} - Viral ${k + 1}`;
    const q = await jsx('toolSubseq', { seqId: vrState.seqId, s: it.s, e: it.e, name: base + ` (${T('yatay')})` });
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
    vrState = { seqId: f.info.seqId, name: info.name, f, lv, words: tw.words, flags: new Set(tw.words.filter((w, i) => flags[i])), items };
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
  function shortAss(it, dir, tag) {
    const style = $('vr_style').value;
    if (style === 'none') return null;
    const ws = vrState.words.filter((w) => w.s >= it.s - 0.01 && w.e <= it.e + 0.3)
      .map((w) => ({ ...w, s: Math.max(0, w.s - it.s), e: Math.max(0, w.e - it.s) }));
    if (!ws.length) return null;
    const masked = $('submask').checked;
    const orig = vrState.words.filter((w) => w.s >= it.s - 0.01 && w.e <= it.e + 0.3);
    const lines = S.buildLines(ws, { maxChars: 28, mask: masked ? (w) => vrState.flags.has(orig[ws.indexOf(w)]) : null });
    const file = path.join(dir, `${tag}.ass`);
    fs.writeFileSync(file, S.buildAss(lines, { w: SHORT_W, h: SHORT_H, color: $('subcolor').value, size: SHORT_SUB_SIZE, preset: style, pos: 'orta' }), 'utf8');
    return file;
  }
  async function exportOne(it, k, dir, pos) {
    const pieces = piecesOf(vrState.f.clips, it.s, it.e);
    if (!pieces.length) throw new Error(T('Bu aralıkta klip yok.'));
    const tag = `viral_${k + 1}_${it.score}`;
    const out = path.join(dir, `${tag}.mp4`);
    const ass = shortAss(it, dir, tag);
    const args = ['-y', '-v', 'error', '-progress', 'pipe:1'];
    pieces.forEach((p) => args.push('-ss', p.m0.toFixed(3), '-t', p.d.toFixed(3), '-i', p.media));
    const fx = (+$('vr_focus').value / 100).toFixed(3);
    const parts = pieces.map((p, i) => `[${i}:v:0]setpts=PTS-STARTPTS,fps=30[v${i}];[${i}:a:${p.stream - 1}]asetpts=PTS-STARTPTS,aresample=48000[a${i}]`);
    const cat = pieces.map((p, i) => `[v${i}][a${i}]`).join('') + `concat=n=${pieces.length}:v=1:a=1[cv][ca]`;
    // dolduracak sekilde olcekle, odak noktasina gore kirp
    let vf = `[cv]scale=w='if(gt(a,${SHORT_W}/${SHORT_H}),-2,${SHORT_W})':h='if(gt(a,${SHORT_W}/${SHORT_H}),${SHORT_H},-2)',` +
      `crop=${SHORT_W}:${SHORT_H}:'(iw-${SHORT_W})*${fx}':'(ih-${SHORT_H})/2',setsar=1`;
    if (ass) vf += `,ass=${path.basename(ass)}`; // ass filtresi Windows yolunda ':' ile bozulur: calisma klasoru + goreli ad
    vf += '[ov]';
    args.push('-filter_complex', parts.concat([cat, vf]).join(';'), '-map', '[ov]', '-map', '[ca]',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out);
    const dur = pieces.reduce((a, p) => a + p.d, 0);
    const r = await A.runProc(A.ffmpegPath(), args, {
      spawn: { cwd: dir },
      onText: (t) => {
        const m = t.match(/out_time_us=(\d+)/g);
        if (!m) return;
        const sec = parseInt(m[m.length - 1].split('=')[1], 10) / 1e6;
        $('info').textContent = `Shorts ${k + 1} (${T('sıra')} ${pos}): %${Math.min(99, Math.round((100 * sec) / dur))}`;
      }
    });
    if (A.isCancelled()) throw new Error(T('İptal edildi.'));
    if (ass) { try { fs.unlinkSync(ass); } catch (e) { /* kalabilir */ } }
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
      log(`✔ Shorts ${k + 1} (%${items[i].score}, ${ytTime(items[i].s)}): ${out}`);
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
    return `${items.length} ${T('an bulundu')} · ${T('en iyisi')} %${items[0].score}`;
  }, 'vr_stat', null, T('Viral anlar aranıyor'));
  $('vr_auto').onclick = () => sourceJob(async (f) => {
    const items = await findVr(f);
    if (!items) return false;
    return exportList(items);
  }, 'vr_stat', null, T('Viral Shorts çıkarılıyor'));

  // Kapak bolumu (js/thumb.js) viral anlari ve yardimcilari kullanir
  window.ACTOOLS_UI = { findVr, getVr: () => vrState, piecesOf, timelineLevels, seqInfo, el, btn, focusName };

  // ---------- konusana gore kamera ----------
  const CAM_ROWS = 3, CAM_STEP = 0.1;
  (function buildCamRows() {
    const box = $('cam_rows');
    for (let k = 0; k < CAM_ROWS; k++) {
      const row = el('div', 'camrow');
      row.appendChild(el('span', '', `${T('Konuşmacı')} ${k + 1}`));
      const a = el('select'); a.id = 'cam_a' + k;
      a.appendChild(new Option(T('Mikrofon yok'), '-1'));
      for (let t = 0; t < 6; t++) a.appendChild(new Option(`${T('Mikrofon')} A${t + 1}`, String(t)));
      a.value = k < 2 ? String(k) : '-1';
      const v = el('select'); v.id = 'cam_v' + k;
      for (let t = 0; t < 6; t++) v.appendChild(new Option(`${T('Kamera')} V${t + 1}`, String(t)));
      v.value = String(k);
      row.appendChild(a); row.appendChild(v);
      box.appendChild(row);
    }
  })();
  $('cam_go').onclick = () => sourceJob(async () => {
    const spk = [];
    for (let k = 0; k < CAM_ROWS; k++) {
      const a = +$('cam_a' + k).value;
      if (a >= 0) spk.push({ a, v: +$('cam_v' + k).value });
    }
    if (spk.length < 2) throw new Error(T('En az 2 konuşmacı (mikrofon + kamera) seç.'));
    const vs = spk.map((x) => x.v), wide = +$('cam_wide').value;
    if (new Set(vs.concat(wide >= 0 ? [wide] : [])).size !== vs.length + (wide >= 0 ? 1 : 0)) throw new Error(T('Her konuşmacının ve geniş açının kamerası farklı track olmalı.'));
    const info = await seqInfo();
    const levels = [];
    let floor = -100;
    for (const x of spk) {
      const raw = JSON.parse(String(await A.evalJSX(`toolTrackClips("a",${x.a})`)));
      if (raw.error) throw new Error(I18N(raw.error));
      const clips = raw.clips.filter((c) => c.media).map((c) => ({ ...c, stream: 1, key: c.media + '#1' }));
      if (!clips.length) throw new Error(`A${x.a + 1} ${T('track\'inde ses yok.')}`);
      const lv = await timelineLevels(clips, info.end, `${T('Mikrofon')} A${x.a + 1}`);
      floor = Math.max(floor, percentile(lv, 0.3, -90) + 8);
      levels.push(downsample(lv, CAM_STEP));
    }
    const segs = X.cameraPlan(levels, CAM_STEP, { minShot: A.num('cam_min', 2.5, 0.5), maxShot: A.num('cam_max', 0, 0), floor, wide: wide >= 0 });
    if (segs.length < 2) throw new Error(T('Konuşmacı değişimi bulunamadı (mikrofonlar ayrı track\'te mi?).'));
    await backupIfWanted(info.seqId);
    const q = await jsx('toolCamera', { seqId: info.seqId, fps: info.fps, cams: vs, wide, segs: segs.map((g) => ({ s: +g.s.toFixed(3), e: +g.e.toFixed(3), cam: g.cam })) });
    log(`✔ ${T('Kamera geçişleri')}: ${segs.length} ${T('plan')}, ${q[0]} ${T('kesim')}. ${T('Kapalı parçalar devre dışı bırakıldı; geri almak için klibi seçip Shift+E.')}`);
    return `${segs.length} ${T('plan')} · ${q[0]} ${T('kesim')}`;
  }, 'cam_stat', null, T('Kameralar ayarlanıyor'), true);

  // ---------- video gecisleri ----------
  const TRANS = {
    cross: ['Cross Dissolve', 'Çapraz Geçiş', 'Çapraz Çözülme'],
    black: ['Dip to Black', 'Siyaha Geçiş', 'Siyaha Daldır'],
    white: ['Dip to White', 'Beyaza Geçiş', 'Beyaza Daldır'],
    film: ['Film Dissolve', 'Film Çözülmesi', 'Film Geçişi']
  };
  $('tr_go').onclick = () => sourceJob(async () => {
    const info = await seqInfo();
    await backupIfWanted(info.seqId);
    const q = await jsx('toolTransitions', { seqId: info.seqId, fps: info.fps, track: +$('tr_track').value, frames: Math.round(A.num('tr_frames', 8, 2)), names: TRANS[$('tr_kind').value] });
    if (+q[0] === 0 && +q[1] === 0) throw new Error(T('Bu track\'te bitişik kesim yok.'));
    return `${q[0]} ${T('geçiş eklendi')}` + (+q[1] ? ` · ${q[1]} ${T('eklenemedi')}` : '');
  }, 'tr_stat', null, T('Geçişler ekleniyor'), true);

  // ---------- efekt kutuphanesi ----------
  const LIB_KEY = 'coliezautocut_libdir', LIB_MAX_FILES = 4000, LIB_SHOW = 150;
  const KINDS = { audio: /\.(wav|mp3|ogg|m4a|aac|flac)$/i, video: /\.(mp4|mov|mkv|webm|avi)$/i, image: /\.(png|jpe?g|webp|bmp)$/i };
  let libFiles = [], libAudio = null;
  const kindOf = (f) => Object.keys(KINDS).find((k) => KINDS[k].test(f)) || null;
  function scanLib(dir) {
    const out = [];
    const walk = (d, depth) => {
      let names = [];
      try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      for (const n of names) {
        if (out.length >= LIB_MAX_FILES) return;
        const p = path.join(d, n.name);
        if (n.isDirectory()) { if (depth < 4 && !n.name.startsWith('.')) walk(p, depth + 1); continue; }
        const k = kindOf(n.name);
        if (k) out.push({ p, name: n.name, kind: k, rel: path.relative(dir, p) });
      }
    };
    walk(dir, 0);
    return out.sort((a, b) => a.rel.localeCompare(b.rel, 'tr'));
  }
  function renderLib() {
    const box = $('lib_list'), q = $('lib_q').value.trim().toLocaleLowerCase('tr'), kind = $('lib_kind').value;
    box.textContent = '';
    const list = libFiles.filter((f) => (kind === 'all' || f.kind === kind) && (!q || f.rel.toLocaleLowerCase('tr').includes(q)));
    for (const f of list.slice(0, LIB_SHOW)) {
      const row = el('div', 'trow');
      const tx = el('span', 'tx', f.rel); tx.title = f.p;
      if (f.kind !== 'image') row.appendChild(btn('▶', () => playLib(f), T('Dinle')));
      row.appendChild(tx);
      row.appendChild(btn(T('Ekle'), () => placeLib(f), T('Oynatma kafasına koy')));
      box.appendChild(row);
    }
    $('lib_stat').className = 'jobstat';
    $('lib_stat').textContent = libFiles.length ? `${list.length} ${T('dosya')}` + (list.length > LIB_SHOW ? ` (${T('ilk')} ${LIB_SHOW} ${T('gösteriliyor, aramayı daralt')})` : '') : '';
  }
  function playLib(f) {
    try {
      if (libAudio) { libAudio.pause(); if (libAudio.srcPath === f.p) { libAudio = null; return; } }
      libAudio = new Audio(A.fileUrlOf(f.p));
      libAudio.srcPath = f.p;
      libAudio.play().catch((e) => log('⚠ ' + T('Çalınamadı') + ': ' + e.message));
    } catch (e) { log('⚠ ' + T('Çalınamadı') + ': ' + e.message); }
  }
  const placeLib = (f) => sourceJob(async () => {
    const info = await seqInfo();
    let dur = 3;
    if (f.kind !== 'image') { try { const pr = await A.probeMedia(f.p); if (pr && pr.duration > 0) dur = pr.duration; } catch (e) { /* 3 sn */ } }
    const q = await jsx('toolPlace', { seqId: info.seqId, path: f.p, kind: f.kind === 'audio' ? 'audio' : 'video', dur });
    return `${f.name} → ${q[0]}`;
  }, 'lib_stat', null, T('Ekleniyor'), true);
  function loadLib() {
    const dir = localStorage.getItem(LIB_KEY);
    $('lib_dir').textContent = dir ? path.basename(dir) : T('seçilmedi');
    $('lib_dir').title = dir || '';
    libFiles = dir && fs.existsSync(dir) ? scanLib(dir) : [];
    renderLib();
  }
  $('lib_pick').onclick = () => {
    const cur = localStorage.getItem(LIB_KEY) || A.exportDir();
    const r = window.cep.fs.showOpenDialogEx(false, true, T('Efekt klasörünü seç'), cur);
    if (r && r.data && r.data[0]) { localStorage.setItem(LIB_KEY, r.data[0]); loadLib(); }
  };
  $('lib_q').oninput = renderLib;
  $('lib_kind').onchange = renderLib;
  // kutuphane bolumu ilk acildiginda taranir (panel acilisini yavaslatmasin)
  $('tl_lib').addEventListener('toggle', () => { if ($('tl_lib').open && !libFiles.length) loadLib(); });

  // ---------- altyazi: duzenleyici, stil onizleme, SRT'den ekleme ----------
  // Satirlari eklemeden once duzenlet. Donus: yeni satirlar ya da null (iptal)
  window.ACEDIT = (lines) => new Promise((resolve) => {
    const box = $('edlist'), inputs = [];
    box.textContent = '';
    lines.forEach((l) => {
      const row = el('div', 'trow');
      row.appendChild(el('span', 'tm', ytTime(l.s)));
      const inp = el('input'); inp.type = 'text'; inp.value = l.text;
      row.appendChild(inp); inputs.push(inp);
      box.appendChild(row);
    });
    const done = (ok) => {
      $('edbox').classList.remove('show');
      if (!ok) return resolve(null);
      const out = [];
      lines.forEach((l, k) => {
        const text = inputs[k].value.replace(/\s+/g, ' ').trim();
        if (!text) return;
        if (text === l.text) { out.push(l); return; }
        const nl = { s: l.s, e: l.e, text };
        nl.words = X.spreadWords(nl);
        out.push(nl);
      });
      resolve(out);
    };
    $('edok').onclick = () => done(true);
    $('edcancel').onclick = () => done(false);
    $('edbox').classList.add('show');
  });

  // Stil onizleme (yaklasik; gercek cizim libass ile yapilir)
  const PREVIEW_WORDS = ['Bu', 'harika', 'bir', 'an!'];
  function drawSubPreview() {
    const cv = $('subprev');
    if (!cv) return;
    const P = Object.assign({}, S.ASS_PRESETS.klasik, S.ASS_PRESETS[$('subpreset').value] || {});
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#1e3a5f'); grad.addColorStop(1, '#0b1428');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const words = (P.chunk ? PREVIEW_WORDS.slice(0, P.chunk === 1 ? 1 : 3) : PREVIEW_WORDS).map((w) => (P.upper ? w.toLocaleUpperCase('tr') : w));
    const active = P.chunk === 1 ? 0 : 1;
    const size = Math.round(15 * P.size * (parseFloat($('subsize').value) || 1));
    g.font = `900 ${size}px "${P.font}", "Segoe UI", sans-serif`;
    const gapW = g.measureText(' ').width;
    const widths = words.map((w) => g.measureText(w).width);
    const total = widths.reduce((a, x) => a + x, 0) + gapW * (words.length - 1);
    const pos = $('subpos').value === 'auto' ? P.pos || 'alt' : $('subpos').value;
    const y = pos === 'ust' ? size + 8 : pos === 'orta' ? H / 2 + size / 3 : H - 12;
    let x = (W - total) / 2;
    if (P.box) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - 8, y - size - 3, total + 16, size + 10); }
    words.forEach((w, i) => {
      const on = i === active && P.hi !== 'none';
      g.save();
      if (on && P.pop === 'word') { g.translate(x + widths[i] / 2, y - size / 3); g.scale(1.12, 1.12); g.translate(-(x + widths[i] / 2), -(y - size / 3)); }
      if (!P.box) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.16 * (P.outline || 1)); g.strokeStyle = on && P.hi === 'glow' ? $('subcolor').value : '#000'; g.strokeText(w, x, y); }
      if (on && P.hi === 'glow') { g.shadowColor = $('subcolor').value; g.shadowBlur = 10; }
      g.fillStyle = on ? $('subcolor').value : '#fff';
      g.fillText(w, x, y);
      g.restore();
      x += widths[i] + gapW;
    });
  }
  ['subpreset', 'subpos', 'subcolor', 'subsize'].forEach((id) => $(id).addEventListener('input', drawSubPreview));
  ['subpreset', 'subpos', 'subsize'].forEach((id) => $(id).addEventListener('change', drawSubPreview));
  setTimeout(drawSubPreview, 300); // ayarlar yuklendikten sonra

  // SRT dosyasindan altyazi: secili stile gore vurgulu katman ve/veya Premiere altyazi track'i
  $('subsrt').onclick = () => {
    const r = window.cep.fs.showOpenDialogEx(false, false, T('SRT dosyası seç'), A.exportDir(), ['srt']);
    if (!r || !r.data || !r.data[0]) return;
    const file = r.data[0];
    sourceJob(async () => {
      const items = X.parseSrt(fs.readFileSync(file, 'utf8'));
      if (!items.length) throw new Error(T('SRT dosyasında altyazı bulunamadı.'));
      const info = await seqInfo();
      const style = $('substyle').value;
      if (style === 'track' || style === 'both') {
        const q = String(await A.evalJSX('importSubtitles(' + JSON.stringify({ seqId: info.seqId, path: file, name: path.basename(file) }) + ')')).split('|');
        if (q[0] !== 'OK') throw new Error(I18N(q[1] || q[0]));
      }
      if (style !== 'track') {
        const lines = items.map((l) => ({ ...l, words: X.spreadWords(l) }));
        await A.styledSubtitles(lines, info.seqId, A.stamp(), info.fps);
      }
      return `${items.length} ${T('satır eklendi')} (${path.basename(file)})`;
    }, 'substat', null, T('SRT altyazısı ekleniyor'), true);
  };

  // acik bolumler hatirlansin
  document.querySelectorAll('details.tool').forEach((d) => {
    const k = 'coliezautocut_open_' + d.id;
    const v = localStorage.getItem(k);
    if (v === '1') d.open = true; else if (v === '0') d.open = false;
    d.addEventListener('toggle', () => { try { localStorage.setItem(k, d.open ? '1' : '0'); } catch (e) { /* yok */ } });
  });
  if ($('tl_lib').open) loadLib();
})();
