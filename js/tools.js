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
  // Is surerken (dinleme, an secimi dakikalar surer) baska sequence acildiysa once isin kendi sequence'i geri acilir
  async function seqInfo() {
    await A.holdSeq();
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
    if (r.indexOf('OK') !== 0) throw new Error(T('Yedek sequence alınamadı') + ': ' + r.replace(/^ERR\|/, ''));
    log('ℹ ' + T('Sequence yedeği alındı (Project panelinde "Copy").'));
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
  const saveText = async (prefix, text, sub, name) => {
    const dir = A.videoDir(name, sub);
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
    chState = { seqId: f.info.seqId, name: info.name, list };
    renderCh();
    log(`✔ ${list.length} ${T('bölüm bulundu')}:\n${X.chaptersText(list)}`);
    return `${list.length} ${T('bölüm bulundu')} · ${T('başlıkları düzenleyebilirsin')}`;
  }, 'ch_stat', null, T('Bölümler bulunuyor'));
  $('ch_copy').onclick = () => {
    if (!chState) return;
    const ok = A.copyText(X.chaptersText(chState.list));
    log(ok ? '✔ ' + T('Bölümler panoya kopyalandı, açıklamaya yapıştırabilirsin.') : '⚠ ' + T('Panoya kopyalanamadı.'));
  };
  $('ch_save').onclick = async () => {
    if (!chState) return;
    log('✔ ' + T('Bölümler kaydedildi') + ': ' + await saveText('bolumler', X.chaptersText(chState.list), 'Bölümler', chState.name));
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
  // Timeline'in o anki hali (A1 klipleri + uzunluk): bulunduktan sonra kesim yapildiysa eski saniyeler baska yeri gosterir
  async function timelineSig() {
    const info = await seqInfo(), raw = JSON.parse(String(await A.evalJSX('toolTrackClips("a",0)')));
    return `${info.seqId}|${info.end.toFixed(3)}|${window.ACTOOLS_UI.clipSig(raw.clips)}`;
  }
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
    repState = { seqId: f.info.seqId, fps: f.info.fps, items, sig: await timelineSig() };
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
    if (await timelineSig() !== repState.sig) throw new Error(T('Timeline değişmiş, bulunan yerler kaydı. "Tekrarları bul"a yeniden bas.'));
    await backupIfWanted(repState.seqId);
    const cuts = sel.map((x) => [x.s, x.e]).sort((a, b) => a[0] - b[0]);
    const q = await jsx('applyChunk', { seqId: repState.seqId, fps: repState.fps, cuts, ripple: true });
    if (!+q[0]) throw new Error(T('Premiere hiçbir klibi silmedi. Track kilitlerini kontrol et.'));
    const saved = cuts.reduce((a, c) => a + c[1] - c[0], 0);
    repState = null; renderRep();
    log(`✔ ${cuts.length} ${T('tekrar kesildi')}, ~${fmt(saved)} ${T('kısaldı')}.` + (+q[1] ? ` (${q[1]} ${T('kilitli track atlandı')})` : ''));
    return `${cuts.length} ${T('tekrar kesildi')} · -${fmt(saved)}`;
  }, 'rep_stat', null, T('Tekrarlar kesiliyor'), true);

  // ---------- otomatik zoom ----------
  const ZOOM_SMOOTH = { inDur: 0.35, outDur: 0.45 }, ZOOM_SNAP = { inDur: 0.05, outDur: 0.08 };
  // Ses patlamasi zoom'u (uzun video): hizli yakinlasma, kisa bekleme, yumusak geri donus. Abartmamak icin
  // sikliga gore en az PUNCH_SPACING sn arayla ve sadece videonun en yuksek seslerinde.
  const ZOOM_PUNCH = { inDur: 0.12, outDur: 0.7, hold: 0.9 };
  const PUNCH_SPACING = { 20: 60, 10: 30, 5: 15 };
  async function punchZoom(f, o) {
    const info = await seqInfo(), [a, b] = rangeOf(info);
    const lv = await timelineLevels(f.clips, info.end, T('Ses seviyesi'));
    const spacing = PUNCH_SPACING[o.freq] || 30;
    const loudThr = percentile(lv, 0.9, -70);
    const peaks = X.punchMoments(lv, 1 / A.WIN, a, b, { max: Math.max(1, Math.round((b - a) / spacing)), gap: spacing * 0.5, pct: 0.92, edge: 1, minDb: loudThr - 1 });
    if (!peaks.length) throw new Error(T('Vurgulu an bulunamadı.'));
    const moments = peaks.map((p) => ({ s: a + p.t, e: a + p.t + ZOOM_PUNCH.hold })).sort((x, y) => x.s - y.s);
    if (o.backup !== false) await backupIfWanted(info.seqId);
    const q = await jsx('toolZoomKeys', { seqId: info.seqId, track: o.track, moments, zoom: o.zoom, inDur: ZOOM_PUNCH.inDur, outDur: ZOOM_PUNCH.outDur, fx: o.fx, fy: o.fy });
    return { n: +q[0], skipped: +q[1] };
  }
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
    if (mode === 'punch') {
      return sourceJob(async (f) => {
        const r = await punchZoom(f, { track, zoom, fx, fy, freq: +$('zm_freq').value });
        return `${r.n} ${T('zoom eklendi')}` + (r.skipped ? ` · ${r.skipped} ${T('atlandı (klip sınırı)')}` : '');
      }, 'zm_stat', null, T('Zoom ekleniyor'));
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
    const q = await makeVertical(info, useInOut, `${A.baseVideoName(info.name) || info.name} - ${T('Dikey')}`);
    log(`✔ ${T('Dikey sequence oluşturuldu')}: ${q[0]} (${q[1]} ${T('klip yeniden çerçevelendi')}). ${T('Yazı/grafik katmanlarını kontrol et.')}`);
    return `${T('Dikey sequence oluşturuldu')}: ${q[0]}`;
  }, 'sh_stat', null, T('Dikey kopya oluşturuluyor'), true);

  // Viral anlar (js/viral.js) ve kapak (js/thumb.js) bu ortak yardimcilari kullanir
  // Bolum ayarlarini hatirlar: ids'deki alanlar localStorage[key]'e yazilir; degisince onChange(id) cagrilir
  function bindPrefs(key, ids, onChange) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { saved = {}; }
    const save = () => {
      const o = {};
      ids.forEach((id) => { const e = $(id); o[id] = e.type === 'checkbox' ? e.checked : e.value; });
      try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) { /* dolu */ }
    };
    ids.forEach((id) => {
      const e = $(id);
      if (!e) throw new Error('bindPrefs: #' + id);
      if (id in saved) {
        if (e.type === 'checkbox') e.checked = !!saved[id];
        else if (e.tagName !== 'SELECT' || [...e.options].some((x) => x.value === String(saved[id]))) e.value = saved[id];
      }
      e.addEventListener(e.type === 'checkbox' || e.tagName === 'SELECT' ? 'change' : 'input', () => { save(); if (onChange) onChange(id); });
    });
  }
  // Kaydiricinin yanindaki deger etiketi (#id_v)
  function showVal(id, fmtFn) {
    const e = $(id), v = $(id + '_v');
    if (!e || !v) return;
    const upd = () => { v.textContent = fmtFn ? fmtFn(e.value) : e.value; };
    e.addEventListener('input', upd);
    upd();
  }
  window.ACTOOLS_UI = { punchZoom, jsx, seqInfo, el, btn, timeCell, focusName, timelineLevels, percentile, bindPrefs, showVal };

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
  // Premiere arayuz diline gore gecis adlari (en, tr, de, fr, es, it, pt-BR, ja, ko); QE yalnizca ada gore bulur
  const TRANS = {
    cross: ['Cross Dissolve', 'Çapraz Erime', 'Çapraz Geçiş', 'Çapraz Çözülme', 'Weiche Blende', 'Fondu enchaîné', 'Disolución cruzada', 'Dissolvenza incrociata', 'Dissolução cruzada', 'クロスディゾルブ', '교차 디졸브'],
    black: ['Dip to Black', 'Siyaha Dalma', 'Siyaha Geçiş', 'Siyaha Daldır', 'Schwarzblende', 'Fondu en noir', 'Pasar a negro', 'Fundido a negro', 'Dissolvenza al nero', 'Tuffo nel nero', 'Mergulhar no preto', 'Transição para preto', 'ブラックアウト', '暗転', '검정으로 물들이기', '검은색으로 디졸브'],
    white: ['Dip to White', 'Beyaza Dalma', 'Beyaza Geçiş', 'Beyaza Daldır', 'Weißblende', 'Fondu en blanc', 'Pasar a blanco', 'Fundido a blanco', 'Dissolvenza al bianco', 'Tuffo nel bianco', 'Mergulhar no branco', 'Transição para branco', 'ホワイトアウト', '흰색으로 물들이기', '흰색으로 디졸브'],
    film: ['Film Dissolve', 'Film Eritme', 'Film Çözülmesi', 'Film Geçişi', 'Filmblende', 'Fondu pellicule', 'Disolución de película', 'Dissolvenza pellicola', 'Dissolução de filme', 'フィルムディゾルブ', '필름 디졸브']
  };
  $('tr_go').onclick = () => sourceJob(async () => {
    const info = await seqInfo();
    await backupIfWanted(info.seqId);
    const q = await jsx('toolTransitions', { seqId: info.seqId, fps: info.fps, track: +$('tr_track').value, frames: Math.round(A.num('tr_frames', 8, 2)), names: TRANS[$('tr_kind').value] });
    if (+q[0] === 0 && +q[1] === 0) throw new Error(T('Bu track\'te bitişik kesim yok.'));
    return `${q[0]} ${T('geçiş eklendi')}` + (+q[1] ? ` · ${q[1]} ${T('eklenemedi')}` : '');
  }, 'tr_stat', null, T('Geçişler ekleniyor'), true);

  // ---------- basta / sonda karartma ----------
  $('ed_go').onclick = () => sourceJob(async () => {
    if (!$('ed_start').checked && !$('ed_end').checked) throw new Error(T('Başta ya da sonda karartmadan en az birini seç.'));
    const info = await seqInfo();
    await backupIfWanted(info.seqId);
    const q = await jsx('toolEdgeFades', { seqId: info.seqId, fps: info.fps, track: +$('ed_track').value, frames: Math.round(A.num('ed_frames', 45, 2)),
      start: $('ed_start').checked, end: $('ed_end').checked, audio: $('ed_audio').checked, vnames: TRANS.black });
    if (+q[0] === 0) throw new Error(T('Karartma eklenemedi: videonun başı ya da sonu bulunamadı.'));
    return `${q[0]} ${T('video karartması')}` + ($('ed_audio').checked ? ` · ${q[2]} ${T('ses geçişi')}` : '') + (+q[1] + +q[3] ? ` · ${+q[1] + +q[3]} ${T('eklenemedi')}` : '');
  }, 'ed_stat', null, T('Karartma ekleniyor'), true);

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
  // ---------- altyazi duzeltme ekrani ----------
  // groups: [{ title, words }] (kelime listeleri). Satir satir gosterilir; guveni dusuk kelimeler isaretlenir,
  // satira tiklayinca o yerin sesi calar. Ayni sayida kelimeyle duzeltilen satirda kelime zamanlari korunur.
  // Sonuc: her grup icin yeni kelime listesi (iptalde null). "Duzelttiklerimi sozluge ekle" acikken degisen
  // tek kelimeler duzeltme sozlugune eklenir, sonraki videolarda kendiliginden duzelir.
  const DOUBT_P = 0.5, EDIT_LINE_CHARS = 42;
  const DICT_KEY = 'coliezautocut_dict';
  const isDoubt = (w) => !w.fixed && w.p !== undefined && w.p < DOUBT_P;
  function spreadOver(src, tokens) {
    const first = src[0], last = src[src.length - 1];
    const total = tokens.reduce((x, t) => x + t.length + 1, 0) || 1;
    const d = Math.max(0.05, last.e - first.s), md = (last.me !== undefined && first.ms !== undefined) ? last.me - first.ms : d;
    let acc = 0;
    return tokens.map((t) => {
      const a = acc / total; acc += t.length + 1; const b = acc / total;
      const w = Object.assign({}, first, { s: first.s + d * a, e: first.s + d * b, text: t, p: 1, fixed: true });
      if (first.ms !== undefined) { w.ms = first.ms + md * a; w.me = first.ms + md * b; }
      return w;
    });
  }
  window.ACEDITWORDS = (groups, opts) => new Promise((resolve) => {
    const o = opts || {};
    const box = $('edlist'), rows = [];
    box.textContent = '';
    $('edok').textContent = o.okText || T('Tamam');
    let doubtCount = 0;
    groups.forEach((g, gi) => {
      if (g.title) box.appendChild(el('div', 'hd', g.title));
      const lines = S.buildLines(g.words, { maxChars: EDIT_LINE_CHARS, maxDur: 6 });
      lines.forEach((l) => {
        const doubt = l.src.filter(isDoubt);
        const row = el('div', 'trow edrow' + (doubt.length ? ' doubt' : ''));
        const tm = el('span', 'tm', ytTime(l.s + (o.offset || 0)));
        tm.title = T('Bu satırı dinle');
        const inp = el('input'); inp.type = 'text'; inp.value = l.text;
        const play = el('button', '', '▶'); play.title = T('Bu satırı dinle');
        const first = l.src[0], last = l.src[l.src.length - 1];
        const listen = () => {
          if (first.media === undefined || first.ms === undefined) return;
          const t0 = Math.max(0, first.ms - 0.25), dur = Math.min(20, (last.me !== undefined ? last.me : first.ms + (l.e - l.s)) - t0 + 0.35);
          A.playMedia(first.media, first.stream || 1, t0, dur);
        };
        tm.onclick = listen; play.onclick = listen;
        if (first.media === undefined) play.disabled = true;
        inp.onkeydown = (ev) => {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          const k = rows.findIndex((r) => r.inp === inp);
          const nx = rows.slice(k + 1).find((r) => r.row.style.display !== 'none');
          if (nx) nx.inp.focus(); else $('edok').focus();
        };
        row.appendChild(tm); row.appendChild(inp); row.appendChild(play);
        box.appendChild(row);
        if (doubt.length) {
          doubtCount++;
          const hint = el('div', 'edhint', T('Emin olunamayan') + ': ' + doubt.map((w) => w.text).join(', '));
          box.appendChild(hint);
          row.hint = hint;
        }
        rows.push({ gi, l, inp, row });
      });
    });
    $('ed_count').textContent = doubtCount ? `${doubtCount} ${T('satırda emin olunamayan kelime var (sarı)')}` : T('Emin olunamayan kelime yok.');
    const filter = () => {
      const only = $('ed_doubt').checked;
      for (const r of rows) {
        const show = !only || r.row.classList.contains('doubt');
        r.row.style.display = show ? '' : 'none';
        if (r.row.hint) r.row.hint.style.display = show ? '' : 'none';
      }
    };
    $('ed_doubt').onchange = filter;
    try { $('ed_learn').checked = localStorage.getItem('coliezautocut_edlearn') !== '0'; } catch (e) {}
    $('ed_learn').onchange = () => { try { localStorage.setItem('coliezautocut_edlearn', $('ed_learn').checked ? '1' : '0'); } catch (e) {} };
    filter();
    const done = (ok) => {
      $('edbox').classList.remove('show');
      if (A.stopAudio) A.stopAudio();
      if (!ok) return resolve(null);
      const out = groups.map(() => []);
      const learned = [];
      for (const r of rows) {
        const text = r.inp.value.replace(/\s+/g, ' ').trim();
        const src = r.l.src;
        if (text === r.l.text) { out[r.gi].push(...src); continue; }
        if (!text) continue; // bosaltilan satir silinir
        const tokens = text.split(' ');
        if (tokens.length === src.length) {
          learned.push(...S.learnPairs(src, text));
          tokens.forEach((t, i) => out[r.gi].push(t === src[i].text ? src[i] : Object.assign({}, src[i], { text: t, p: 1, fixed: true })));
        } else out[r.gi].push(...spreadOver(src, tokens));
      }
      if (learned.length && $('ed_learn').checked) {
        try {
          const before = localStorage.getItem(DICT_KEY) || '';
          const after = S.addToDict(before, learned);
          if (after !== before) {
            localStorage.setItem(DICT_KEY, after); S.setDict(after);
            if ($('dict')) $('dict').value = after;
            log('ℹ ' + T('Düzeltme sözlüğüne eklendi') + ': ' + learned.join(' · '));
          }
        } catch (e) { log('⚠ ' + e.message); }
      }
      resolve(out);
    };
    $('edok').onclick = () => done(true);
    $('edcancel').onclick = () => done(false);
    $('edbox').classList.add('show');
    const firstDoubt = rows.find((r) => r.row.classList.contains('doubt'));
    if (firstDoubt) setTimeout(() => firstDoubt.inp.focus(), 50);
  });
  // Eski arayuz (satir listesi) uyumlulugu
  window.ACEDIT = async (lines) => {
    const words = [];
    for (const l of lines) words.push(...(l.words && l.words.length ? l.words : X.spreadWords(l)));
    const r = await window.ACEDITWORDS([{ words }]);
    return r ? S.buildLines(r[0], {}) : null;
  };

  // ---------- duzeltme sozlugu ----------
  function loadDict() { try { return localStorage.getItem(DICT_KEY) || ''; } catch (e) { return ''; } }
  if ($('dict')) {
    $('dict').value = loadDict();
    const showDictCount = () => { $('dictstat').textContent = `${S.parseDict($('dict').value).length} ${T('düzeltme kayıtlı')}`; };
    showDictCount();
    $('dict').oninput = showDictCount;
    $('dictsave').onclick = () => {
      try { localStorage.setItem(DICT_KEY, $('dict').value); } catch (e) {}
      const n = S.setDict($('dict').value);
      A.clearWordCache && A.clearWordCache();
      log(`✔ ${T('Düzeltme sözlüğü kaydedildi')} (${n})`);
      showDictCount();
    };
  }
  S.setDict(loadDict());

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
      const items = X.parseSrt(X.decodeText(fs.readFileSync(file)));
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
  // Shorts / Kapak bolumlerinin basligi gizli (secici var): eski 'kapali' kaydi onlari bos birakmasin
  document.querySelectorAll('details.tool:not(.shbox)').forEach((d) => {
    const k = 'coliezautocut_open_' + d.id;
    const v = localStorage.getItem(k);
    if (v === '1') d.open = true; else if (v === '0') d.open = false;
    d.addEventListener('toggle', () => { try { localStorage.setItem(k, d.open ? '1' : '0'); } catch (e) { /* yok */ } });
  });
  if ($('tl_lib').open) loadLib();
})();
