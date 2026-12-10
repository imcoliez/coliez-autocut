// Shorts arka plan muzigi: muzik klasorundeki parcalarin enerjisini olcer, her klibe anin heyecanina uyan parcayi secer.
// Saf fonksiyonlar (trackFeatures, energyRanks, clipExcitement, pickTracks, musicGain) node testleri icin disari acik.
(function () {
  'use strict';

  const FRAME_SEC = 0.1;          // olcum penceresi
  const ACTIVE_DB = -45;          // bundan sessiz kareler ortalamaya girmez
  const ONSET_RISE_DB = 4;        // ani yukselis = vurus
  const PEAK_WIN_SEC = 15;        // "en hareketli 15 sn" penceresi
  const REF_DB = -16;             // parcalar bu ortalama seviyeye esitlenir
  const GAIN_MIN = 0.35, GAIN_MAX = 2.5;
  const EXTS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus'];

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const dbOf = (ms) => 10 * Math.log10(Math.max(ms, 1e-10));

  // samples: Int16Array / dizi (mono), sr: ornekleme hizi -> parca ozellikleri
  function trackFeatures(samples, sr) {
    const n = Math.max(1, Math.round(FRAME_SEC * sr));
    const frames = [];
    let zc = 0, zn = 0;
    for (let i = 0; i + n <= samples.length; i += n) {
      let ss = 0, z = 0, prev = samples[i];
      for (let k = i; k < i + n; k++) {
        const v = samples[k] / 32768;
        ss += v * v;
        if ((samples[k] >= 0) !== (prev >= 0)) z++;
        prev = samples[k];
      }
      const db = dbOf(ss / n);
      frames.push(db);
      if (db > ACTIVE_DB) { zc += z / n; zn++; }
    }
    const active = frames.filter((d) => d > ACTIVE_DB);
    const dur = frames.length * FRAME_SEC;
    if (!active.length) return { dur, db: -90, onset: 0, bright: 0, dyn: 0, peakAt: 0, calmAt: 0 };
    const db = active.reduce((a, b) => a + b, 0) / active.length;
    // vurus sikligi: kisa ortalamanin uzerine ani cikislar (dakikada)
    let onsets = 0, last = -10;
    for (let i = 3; i < frames.length; i++) {
      const base = (frames[i - 1] + frames[i - 2] + frames[i - 3]) / 3;
      if (frames[i] > ACTIVE_DB && frames[i] - base >= ONSET_RISE_DB && i - last >= 2) { onsets++; last = i; }
    }
    const onset = (onsets * 60) / Math.max(1, dur);
    const sorted = active.slice().sort((a, b) => a - b);
    const dyn = sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.1)];
    // en hareketli pencere (aksiyon klibi buradan baslar) ve ilk oturmus yer (sakin klip)
    const w = Math.max(1, Math.round(PEAK_WIN_SEC / FRAME_SEC));
    let best = -Infinity, peakAt = 0, sum = 0;
    for (let i = 0; i < frames.length; i++) {
      sum += frames[i];
      if (i >= w) sum -= frames[i - w];
      if (i >= w - 1 && sum > best) { best = sum; peakAt = (i - w + 1) * FRAME_SEC; }
    }
    const calmIdx = frames.findIndex((d) => d > db - 6);
    const calmAt = calmIdx > 0 ? Math.min(calmIdx * FRAME_SEC, dur * 0.2) : 0;
    return { dur, db, onset, bright: zc / zn, dyn, peakAt, calmAt };
  }

  // Kutuphane icinde goreli enerji (0 sakin .. 1 en hareketli): ses yogunlugu + vurus sikligi + parlaklik
  function energyRanks(tracks) {
    const rank = (key) => {
      const v = tracks.map((t) => t[key]).slice().sort((a, b) => a - b);
      return (x) => (v.length < 2 ? 0.5 : v.indexOf(x) / (v.length - 1));
    };
    const rd = rank('db'), ro = rank('onset'), rb = rank('bright');
    const raw = tracks.map((t) => 0.4 * rd(t.db) + 0.4 * ro(t.onset) + 0.2 * rb(t.bright));
    const sorted = raw.slice().sort((a, b) => a - b);
    return raw.map((x) => (sorted.length < 2 ? 0.5 : sorted.indexOf(x) / (sorted.length - 1)));
  }

  // Klibin heyecani (0..1): viral skorun ses enerjisi + tepki + vurgu anlarinin sikligi
  function clipExcitement(parts, punches, dur) {
    const p = parts || {};
    const energy = clamp01((p.energy || 0) / 20), react = clamp01((p.react || 0) / 20);
    const hits = clamp01(((punches || 0) / Math.max(1, dur)) * 8);
    return clamp01(0.45 * energy + 0.35 * react + 0.2 * hits);
  }

  // Her klibe enerjisi en yakin parca; ayni partide parcalar bitene kadar tekrar yok
  // clips: [excitement], tracks: [{energy}] -> track indeksleri
  function pickTracks(clips, tracks) {
    if (!tracks.length) return clips.map(() => -1);
    const used = new Set();
    const order = clips.map((x, i) => i).sort((a, b) => clips[b] - clips[a]); // en heyecanli once secsin
    const out = new Array(clips.length).fill(-1);
    for (const i of order) {
      if (used.size >= tracks.length) used.clear();
      let best = -1, bd = Infinity;
      tracks.forEach((t, k) => {
        if (used.has(k)) return;
        const d = Math.abs(t.energy - clips[i]);
        if (d < bd) { bd = d; best = k; }
      });
      used.add(best);
      out[i] = best;
    }
    return out;
  }

  // Parcalarin ses seviyesi esitlenir: kullanicinin "muzik sesi" ayari her parcada ayni duyulur
  function musicGain(vol, trackDb) {
    const g = Math.pow(10, (REF_DB - (Number.isFinite(trackDb) ? trackDb : REF_DB)) / 20);
    return vol * Math.max(GAIN_MIN, Math.min(GAIN_MAX, g));
  }
  // Klip baslangici: aksiyonlu klipte parcanin en hareketli yeri, sakinde ilk oturmus yeri
  function startAt(track, excitement, clipDur) {
    const at = excitement >= 0.55 ? track.peakAt : track.calmAt;
    return at + clipDur > track.dur ? Math.max(0, track.dur - clipDur - 1) : at;
  }

  const api = { trackFeatures, energyRanks, clipExcitement, pickTracks, musicGain, startAt, EXTS };
  // CEP panelinde de 'module' tanimli (Node acik): disari ver ama panel tarafini atlama
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.ACF) return;

  // ---------- panel tarafi ----------
  const fs = require('fs'), path = require('path');
  const CACHE_KEY = 'coliezautocut_musiclib';
  const SR = 11025, MAX_SEC = 360;
  const loadCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (e) { return {}; } };
  const saveCache = (c) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) { /* dolu */ } };

  function listTracks(dir) {
    if (!dir || !fs.existsSync(dir)) return [];
    const out = [];
    const walk = (d, depth) => {
      for (const n of fs.readdirSync(d)) {
        const p = path.join(d, n);
        let st;
        try { st = fs.statSync(p); } catch (e) { continue; }
        if (st.isDirectory() && depth < 2) walk(p, depth + 1);
        else if (EXTS.includes(path.extname(n).toLowerCase())) out.push({ file: p, mtime: st.mtimeMs, size: st.size });
      }
    };
    walk(dir, 0);
    return out;
  }

  async function measure(file) {
    const A = window.ACF, os = require('os');
    const raw = path.join(os.tmpdir(), `coliez-mu-${process.pid}.raw`);
    try {
      await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', '-t', String(MAX_SEC), '-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', raw], { keep: 2000 });
      if (!fs.existsSync(raw)) return null;
      const b = fs.readFileSync(raw);
      if (b.length < SR * 2) return null;
      const n = Math.floor(b.length / 2);
      return trackFeatures(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 2)), SR);
    } catch (e) {
      return null;
    } finally {
      try { fs.unlinkSync(raw); } catch (e) { /* yok */ }
    }
  }

  // Klasordeki parcalar (yeni / degisenler olculur, sonuc saklanir) -> [{file, name, energy, ...ozellikler}]
  async function library(dir, onStep) {
    const files = listTracks(dir);
    const cache = loadCache();
    let changed = false;
    for (let i = 0; i < files.length; i++) {
      const f = files[i], c = cache[f.file];
      if (c && c.mtime === f.mtime && c.size === f.size) continue;
      if (onStep) onStep(i + 1, files.length, path.basename(f.file));
      const ft = await measure(f.file);
      if (ft) { cache[f.file] = Object.assign({ mtime: f.mtime, size: f.size }, ft); changed = true; }
    }
    if (changed) saveCache(cache);
    const tracks = files.map((f) => cache[f.file] && Object.assign({ file: f.file, name: path.basename(f.file) }, cache[f.file])).filter((t) => t && t.dur > 10);
    const en = energyRanks(tracks);
    return tracks.map((t, i) => Object.assign({}, t, { energy: en[i] }));
  }

  window.ACMUSIC = Object.assign({ library, listTracks }, api);
})();
