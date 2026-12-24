// ExtendScript (ES3) - Premiere Pro tarafi. Mesajlar bilerek ASCII.
function esc(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\x00-\x1f]/g, " ");   // satir sonu JSON'u bozar
}

function pad2(n) { return (n < 10 ? "0" : "") + n; }

// df: sequence drop-frame zaman kodu gosteriyorsa (29.97 / 59.94 DF) true. QE razor zaman kodunu
// sequence'in gosterim bicimiyle okur; DF'de duz sayim her dakika 2 (59.94'te 4) kare kayar (test edildi).
function tc(sec, fps, df) {
  var nf = Math.round(fps);
  var f = Math.round(sec * fps);
  var sep = ":";
  if (df && (nf === 30 || nf === 60)) {
    var D = nf === 30 ? 2 : 4, per10 = nf * 600 - 9 * D, perMin = nf * 60 - D;
    var d = Math.floor(f / per10), m = f % per10;
    f += 9 * D * d + (m > D ? D * Math.floor((m - D) / perMin) : 0);
    sep = ";";
  }
  var ff = f % nf;
  var t = Math.floor(f / nf);
  return pad2(Math.floor(t / 3600)) + ":" + pad2(Math.floor(t / 60) % 60) + ":" + pad2(t % 60) + sep + pad2(ff);
}

// QE razor zaman kodunu sequence'in gosterim biciminde okur (baslangic zaman kodundan bagimsiz, 0'dan; test edildi).
// Gosterim "kare" / "feet+kare" / ses ornegi ise razor hicbir sey kesmiyor (test edildi): kesim sirasinda
// gecici olarak zaman koduna alinir, sonra geri konur. Donus: {df, restore()}
var TC_FORMATS = { 100: 1, 101: 1, 102: 1, 103: 1, 104: 1, 105: 1, 106: 1, 107: 1, 108: 1, 110: 1, 113: 1 };
function tcFormatFor(fps) {
  var nf = Math.round(fps), ntsc = Math.abs(fps - nf * 1000 / 1001) < 0.01;
  if (nf === 24) return ntsc ? 110 : 100;
  if (nf === 25) return 101;
  if (nf === 30) return ntsc ? 103 : 104;
  if (nf === 48) return 113;
  if (nf === 50) return 105;
  if (nf === 60) return ntsc ? 107 : 108;
  if (nf > 60) return ntsc ? 107 : 108; // 120/144/240 fps: Premiere'de ayri zaman kodu bicimi yok, en ince olan
  return ntsc ? 103 : 104;
}

// 60 fps ustu sequence'lerde QE razor'un zaman kodunu hangi kare tabaniyla okudugu surume gore degisebilir:
// sirayla sequence fps'i, 60 ve 30 denenir, kesimin gercekten dustugu (klip o noktada bolundu) taban oturum boyunca saklanir.
var RZ_BASE = 0;
function razorBases(fps) {
  if (Math.round(fps) <= 60) return [fps];
  var c = [fps, 60, 30], out = [], i;
  if (RZ_BASE) out.push(RZ_BASE);
  for (i = 0; i < c.length; i++) { if (c[i] !== RZ_BASE) out.push(c[i]); }
  return out;
}
// Kesim istatistigi (applyChunk basinda sifirlanir, panele doner): kullanilan taban, yanlis yere dusen kesim, son hata
var RZ_STAT = { base: 0, miss: 0, err: "" };
// pt'yi iceren klibin [start, end] araligi (yoksa null)
function clipSpan(track, pt) {
  var clips = track.clips, idx = lowerBound(clips, pt);
  if (idx === 0) return null;
  var c = clips[idx - 1];
  return (c.end.seconds > pt) ? [c.start.seconds, c.end.seconds] : null;
}
// span icinde razor'dan sonra olusan, pt'ye en yakin klip kenari (yoksa -1)
function landedAt(track, span, pt) {
  var clips = track.clips, j, best = -1, e;
  for (j = Math.max(0, lowerBound(clips, span[0]) - 1); j < clips.numItems; j++) {
    var c = clips[j];
    if (c.start.seconds >= span[1]) break;
    e = c.start.seconds;
    if (e > span[0] + 1e-6 && e < span[1] - 1e-6 && (best < 0 || Math.abs(e - pt) < Math.abs(best - pt))) best = e;
  }
  return best;
}
// Razor uygular ve kesimin gercekten nereye dustugunu dogrular. Sequence fps'inde 1 kareden fazla kayan taban
// reddedilir (o kesim sayilir, sonraki taban denenir). Donus: kullanilan kare tabani (basarisizsa 0)
function razorAt(qtrack, track, pt, fps, rc) {
  var bases = razorBases(fps), b, base, span, land;
  for (b = 0; b < bases.length; b++) {
    base = bases[b];
    span = clipSpan(track, pt);
    try { qtrack.razor(tc(pt, base, base === fps ? rc.df : false)); }
    catch (e1) { RZ_STAT.err = String(e1); }
    if (!needsRazor(track, pt, 0.25 / fps)) {
      if (bases.length > 1) RZ_BASE = base;
      RZ_STAT.base = base;
      return base;
    }
    if (span) {
      land = landedAt(track, span, pt);
      if (land >= 0 && Math.abs(land - pt) <= 1 / fps) {
        if (bases.length > 1) RZ_BASE = base;
        RZ_STAT.base = base;
        return base;
      }
      if (land >= 0) RZ_STAT.miss++; // kesim baska yere dustu (zararsiz ek bolme): bu taban reddedilir
    }
    if (RZ_BASE === base) RZ_BASE = 0;
  }
  return 0;
}
function razorCtx(seq, fps) {
  var ctx = { df: false, restore: function () {} };
  try {
    var st = seq.getSettings(), fmt = Number(st.videoDisplayFormat);
    if (!TC_FORMATS[fmt]) {
      st.videoDisplayFormat = tcFormatFor(fps);
      seq.setSettings(st);
      ctx.restore = function () { try { var s2 = seq.getSettings(); s2.videoDisplayFormat = fmt; seq.setSettings(s2); } catch (e2) {} };
    } else {
      ctx.df = (fmt === 102 || fmt === 106);
    }
  } catch (e1) {}
  return ctx;
}

function getSeqEnd() {
  try {
    var seq = app.project.activeSequence;
    if (!seq) return "-1";
    var n = Number(seq.end);
    if (isNaN(n)) return "-1";
    return String(n / 254016000000);
  } catch (e) { return "-1"; }
}

// Eklentinin kendi koydugu ses / panel dosyasi mi (anlatim, ayrilmis oyun sesi, abone paneli): konusma kaynagi sayilmaz
function isOwnMedia(c) {
  try { return /[\\\/]ColiezAutoCut[\\\/](voice|panel)[\\\/]/i.test(String(c.projectItem.getMediaPath())); } catch (e) { return false; }
}
// Resim (sesi olamaz): konusma dinleyen isler atlar
function isStill(c) {
  try { return /\.(webp|png|jpe?g|gif|bmp|tiff?|psd|ai|svg|heic|avif|tga)$/i.test(String(c.projectItem.getMediaPath())); } catch (e) { return false; }
}
// Kullanicinin sectigi klipler. Premiere yeni konan klibi secili birakabiliyor; kendi dosyalarimiz ayiklanir
function userSelection(seq) {
  var sel = seq.getSelection(), out = [], i;
  for (i = 0; sel && i < sel.length; i++) if (!isOwnMedia(sel[i]) && !isStill(sel[i])) out.push(sel[i]);
  return out;
}
// Hizi degistirilmis ya da ters cevrilmis klip: medya zamani timeline zamanina bire bir karsilik gelmez
function speedChanged(c, fps) {
  try { if (Math.abs(Number(c.getSpeed()) - 1) > 0.001) return true; } catch (e0) {}
  try { if (Number(c.isSpeedReversed()) === 1) return true; } catch (e1) {}
  return Math.abs((c.end.seconds - c.start.seconds) - (c.outPoint.seconds - c.inPoint.seconds)) > 2 / fps;
}
// Secili klipler (mode "sel") ya da bir ses track'i (mode "trk", ti 0 tabanli) - sayfa sayfa
function getClipsPage(mode, ti, off, n) {
  try {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"Aktif sequence yok."}';
    var list, total, isSel = (mode === "sel");
    if (isSel) {
      list = userSelection(seq);
      total = list ? list.length : 0;
      if (total === 0) return '{"error":"Timeline icinde konusma/ses kliplerini sec (ya da kaynak olarak bir A track sec)."}';
    } else {
      if (ti < 0 || ti >= seq.audioTracks.numTracks) return '{"error":"Ses track A' + (ti + 1) + ' yok."}';
      list = seq.audioTracks[ti].clips;
      total = list.numItems;
      if (total === 0) return '{"error":"A' + (ti + 1) + ' track bos."}';
    }
    var fps = 254016000000 / Number(seq.timebase);
    var end = Math.min(total, off + n), items = [], skipped = 0, pc = {}, i, skNest = 0, skSpeed = 0, skNone = 0;
    for (i = off; i < end; i++) {
      var c = list[i], mp = "", pid = "", nest = false;
      try {
        if (c.projectItem) {
          pid = String(c.projectItem.nodeId);
          if (pc[pid] === undefined) {
            var isSeq = false;
            try { isSeq = c.projectItem.isSequence(); } catch (eS) {}
            pc[pid] = isSeq ? "\u0001" : c.projectItem.getMediaPath();
          }
          mp = pc[pid];
        }
      } catch (e0) {}
      if (mp === "\u0001") { mp = ""; nest = true; }
      if (!mp) { skipped++; if (nest) skNest++; else skNone++; continue; }
      var st = c.start.seconds, en = c.end.seconds, ip = c.inPoint.seconds, op = c.outPoint.seconds;
      if (speedChanged(c, fps)) { skipped++; skSpeed++; continue; }
      items.push('{"media":"' + esc(mp) + '","start":' + st + ',"end":' + en + ',"inPoint":' + ip + ',"outPoint":' + op + '}');
    }
    return '{"seqId":"' + esc(seq.sequenceID) + '","fps":' + fps + ',"total":' + total + ',"skipped":' + skipped +
      ',"skip":{"nested":' + skNest + ',"speed":' + skSpeed + ',"nomedia":' + skNone + '},"clips":[' + items.join(",") + ']}';
  } catch (e) {
    return '{"error":"' + esc(e.toString()) + '"}';
  }
}

// Sequence bicimi (hizli mod icin)
function getSeqFormat() {
  try {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"Aktif sequence yok."}';
    var w = 1920, h = 1080, ar = 48000;
    try { w = Number(seq.frameSizeHorizontal) || 1920; } catch (e1) {}
    try { h = Number(seq.frameSizeVertical) || 1080; } catch (e2) {}
    try { ar = Number(seq.audioSampleRate) || 48000; } catch (e3) {}
    return '{"name":"' + esc(seq.name) + '","w":' + w + ',"h":' + h + ',"audioRate":' + ar + ',"fps":' + (Math.round(254016000000 / Number(seq.timebase) * 1000) / 1000 || 30) + '}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// Hizli mod (XML ile yeni sequence) yalnizca analiz edilen medyanin parcalarini tasir. Sequence'te baska icerik varsa
// (V2+/A2+ klipleri, ayri mikrofon/video dosyalari, ayar katmani / yazi gibi medyasiz klipler, altyazi, hizi degistirilmis
// ya da ic ice klipler) hizli mod bunlari sessizce dusururdu. Donus JSON: {reasons:{...}, lockedClips:n}
function seqComplexity() {
  try {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"Aktif sequence yok."}';
    var fps = 254016000000 / Number(seq.timebase), r = { upper: 0, files: 0, nomedia: 0, captions: 0, speed: 0, nested: 0 };
    var vMedia = {}, aMedia = {}, base = {}, lockedClips = 0, pass, t, j, nv = 0, na = 0, fileNames = {}, nNames = 0;
    var mediaKey = function (c) {
      var mp = "";
      try {
        if (c.projectItem) {
          try { if (c.projectItem.isSequence()) return "\u0001"; } catch (eS) {}
          mp = String(c.projectItem.getMediaPath() || "");
        }
      } catch (e0) {}
      return mp ? mp.replace(/\\/g, "/").toLowerCase() : "";
    };
    var addName = function (k) {
      if (fileNames[k] || nNames >= 8) return;
      fileNames[k] = 1; nNames++;
    };
    // V1/A1'deki medya: ayni dosyanin A2+ ses akislari (OBS cok kanalli mp4) "ust track" sayilmaz
    for (pass = 0; pass < 2; pass++) {
      var tr0 = pass === 0 ? seq.videoTracks : seq.audioTracks;
      if (tr0.numTracks < 1) continue;
      for (j = 0; j < tr0[0].clips.numItems; j++) { var k0 = mediaKey(tr0[0].clips[j]); if (k0) base[k0] = 1; }
    }
    for (pass = 0; pass < 2; pass++) {
      var tracks = pass === 0 ? seq.videoTracks : seq.audioTracks, seen = pass === 0 ? vMedia : aMedia;
      for (t = 0; t < tracks.numTracks; t++) {
        var cl = tracks[t].clips, n = cl.numItems;
        if (!n) continue;
        if (isLocked(tracks[t])) lockedClips += n;
        for (j = 0; j < n; j++) {
          var c = cl[j], k = mediaKey(c);
          if (k === "\u0001") { r.nested++; continue; }
          if (!k) { r.nomedia++; continue; }
          if (t > 0 && !base[k]) { r.upper++; addName(k); }
          if (!seen[k]) { seen[k] = 1; if (pass === 0) nv++; else na++; }
          try {
            if (speedChanged(c, fps)) r.speed++;
          } catch (e1) {}
        }
      }
    }
    // ayri mikrofon / video dosyasi, ya da ayni track'teki fotograf / muzik: sesi olan dosya ile goruntusu olan dosya ayni degil
    var key;
    for (key in aMedia) { if (aMedia.hasOwnProperty(key) && nv && !vMedia[key]) { r.files++; addName(key); } }
    for (key in vMedia) { if (vMedia.hasOwnProperty(key) && na && !aMedia[key]) { r.files++; addName(key); } }
    try { if (seq.captionTracks && seq.captionTracks.numTracks > 0) r.captions = seq.captionTracks.numTracks; } catch (eC) {}
    var parts = [], names = [];
    for (key in r) { if (r.hasOwnProperty(key)) parts.push('"' + key + '":' + r[key]); }
    for (key in fileNames) { if (fileNames.hasOwnProperty(key)) names.push('"' + esc(key.replace(/^.*\//, "")) + '"'); }
    return '{"reasons":{' + parts.join(",") + '},"lockedClips":' + lockedClips + ',"names":[' + names.join(",") + ']}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// Oynatma kafasini tasi (kesim listesinden)
function goTo(plan) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    seq.setPlayerPosition(String(Math.round(plan.t * 254016000000)));
    return "OK";
  } catch (e) { return "ERR|" + e.toString(); }
}

// Kimligi verilen sequence'i acar ve GERCEKTEN acildigini dogrular (openSequence hata vermeden etkisiz kalabiliyor)
function activeIs(id) {
  var a = app.project.activeSequence;
  return !!a && String(a.sequenceID) === String(id);
}
function activateSeq(id) {
  if (activeIs(id)) return true;
  var list = app.project.sequences, s = null, i;
  for (i = 0; i < list.numSequences; i++) if (String(list[i].sequenceID) === String(id)) s = list[i];
  if (!s) return false;
  for (i = 0; i < 3; i++) {
    try { app.project.openSequence(s.sequenceID); } catch (e1) {}
    if (activeIs(id)) return true;
    try { app.project.activeSequence = s; } catch (e2) {}
    if (activeIs(id)) return true;
    $.sleep(200);
  }
  return activeIs(id);
}
// Donus: OK|0 (zaten acikti) | OK|1 (yeniden acildi) | ERR
function openSeq(id) {
  try {
    if (activeIs(id)) return "OK|0";
    return activateSeq(id) ? "OK|1" : "ERR|Aktif sequence degisti.";
  } catch (e) { return "ERR|" + e.toString(); }
}

function backupSequence(seqId) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== seqId) return "ERR|Aktif sequence degisti.";
    if (typeof seq.clone !== "function") return "ERR|Bu surumde sequence.clone() yok.";
    seq.clone();
    // clone sonrasi aktif sequence degistiyse orijinale don
    if (!activateSeq(seqId)) return "ERR|Yedekten sonra asil sequence'e donulemedi; islem durduruldu.";
    return "OK";
  } catch (e) { return "ERR|" + e.toString(); }
}

function isLocked(tr) {
  try { return tr.isLocked(); } catch (e) { return false; }
}

// clips icinde start >= t olan ilk indeks (klipler zamana gore sirali)
function lowerBound(clips, t) {
  var lo = 0, hi = clips.numItems;
  while (lo < hi) {
    var mid = (lo + hi) >> 1;
    if (clips[mid].start.seconds < t) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function needsRazor(track, pt, eps) {
  var clips = track.clips;
  var idx = lowerBound(clips, pt);
  if (idx === 0) return false;
  var c = clips[idx - 1];
  return (c.start.seconds < pt - eps && c.end.seconds > pt + eps);
}

function collectRange(tracks, a, b, tol, hits) {
  var t, j;
  for (t = 0; t < tracks.numTracks; t++) {
    if (isLocked(tracks[t])) continue;
    var clips = tracks[t].clips;
    for (j = lowerBound(clips, a - tol); j < clips.numItems; j++) {
      var c = clips[j];
      if (c.start.seconds >= b - tol) break;
      if (c.end.seconds <= b + tol) hits.push(c);
    }
  }
}

// Silinecek parcalardan sagdan sola uc uca dizilen zincir: her biri silinirken kendi boyu kadar kaydirir. Kesim klip
// sinirini asiyorsa (art arda iki kayit, bolunmus klip) tek parcanin kaydirmasi boslugun yalnizca bir kismini kapatir.
// Donus: once kaydirmadan silinecekler, ardindan zincir (rip: 1)
function removalOrder(hits, eps) {
  var l = [], first = [], chain = [], k, lim = null;
  for (k = 0; k < hits.length; k++) l.push({ c: hits[k], s: hits[k].start.seconds, e: hits[k].end.seconds, rip: 0 });
  l.sort(function (x, y) { return Math.abs(y.e - x.e) > eps ? y.e - x.e : x.s - y.s; });
  for (k = 0; k < l.length; k++) {
    if (lim === null || l[k].e <= lim + eps) { l[k].rip = 1; lim = l[k].s; chain.push(l[k]); } else first.push(l[k]);
  }
  return first.concat(chain);
}

// plan: {seqId, fps, cuts:[[a,b],...]} - cuts artan sirada, hepsi tek parca islenir
// ERR|mesaj|biten: sondan kac kesim tamamlandi (onlarin sagi kaymistir, ayni zamanlarla bir daha denenmez)
function applyChunk(plan) {
  var done = 0, moved = false;
  try {
    app.enableQE();
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti, islem durduruldu.";
    var qs = qe.project.getActiveSequence();
    var fps = plan.fps, cuts = plan.cuts, eps = 0.25 / fps, tol = 1 / fps;
    var vt = seq.videoTracks, at = seq.audioTracks;
    var ripple = (plan.ripple !== false);
    var i, t, p, k, locked = 0, removed = 0, rzFail = 0, offBase = false;
    RZ_STAT = { base: 0, miss: 0, err: "" };
    var rc = razorCtx(seq, fps);

    for (t = 0; t < vt.numTracks; t++) { if (isLocked(vt[t])) locked++; }
    for (t = 0; t < at.numTracks; t++) { if (isLocked(at[t])) locked++; }

    // 1) kesim noktalarinda, sadece o noktada klip olan track'lerde razor; razor'un gercekten bolup bolmedigi
    // kontrol edilir (eskiden hata yutuluyor, hicbir sey kesilmeden "tamam" donuyordu)
    var used, unsplit = {}, skippedCuts = [], split;
    for (i = 0; i < cuts.length; i++) {
      for (p = 0; p < 2; p++) {
        var pt = cuts[i][p];
        for (t = 0; t < vt.numTracks; t++) {
          if (!isLocked(vt[t]) && needsRazor(vt[t], pt, eps)) {
            used = razorAt(qs.getVideoTrackAt(t), vt[t], pt, fps, rc);
            if (!used) { rzFail++; unsplit[i] = 1; } else if (used !== fps) offBase = true;
          }
        }
        for (t = 0; t < at.numTracks; t++) {
          if (!isLocked(at[t]) && needsRazor(at[t], pt, eps)) {
            used = razorAt(qs.getAudioTrackAt(t), at[t], pt, fps, rc);
            if (!used) { rzFail++; unsplit[i] = 1; } else if (used !== fps) offBase = true;
          }
        }
      }
    }
    rc.restore();
    if (offBase) tol = 1.25 / fps; // baska tabanla kesildiyse kenar en fazla bir kare kayar (fazlasi reddedildi)

    // 2) sondan basa sessiz parcalari sil; son silinen ripple yapar
    for (i = cuts.length - 1; i >= 0; i--) {
      // bir track bolunemediyse o kesim yapilmaz: digerleri kayarken o yerinde kalir, ses ve goruntu ayrilirdi
      if (unsplit[i]) {
        split = true;
        for (p = 0; p < 2 && split; p++) {
          for (t = 0; t < vt.numTracks && split; t++) if (!isLocked(vt[t]) && needsRazor(vt[t], cuts[i][p], tol)) split = false;
          for (t = 0; t < at.numTracks && split; t++) if (!isLocked(at[t]) && needsRazor(at[t], cuts[i][p], tol)) split = false;
        }
        if (!split) { skippedCuts.push(i); done++; continue; }
      }
      var hits = [];
      collectRange(vt, cuts[i][0], cuts[i][1], tol, hits);
      collectRange(at, cuts[i][0], cuts[i][1], tol, hits);
      hits = removalOrder(hits, eps);
      for (k = 0; k < hits.length; k++) {
        hits[k].c.remove(ripple && hits[k].rip === 1, true);
        removed++;
        if (ripple && hits[k].rip) moved = true;
      }
      moved = false;
      done++;
    }
    return "OK|" + removed + "|" + locked + "|" + rzFail + "|" + RZ_STAT.base + "|" + RZ_STAT.miss + "|" + skippedCuts.join(",") + "|" + String(RZ_STAT.err).replace(/[|\r\n]+/g, " ").slice(0, 200);
  } catch (e) {
    try { if (rc) rc.restore(); } catch (e3) {}
    if (moved) done++; // bu kesimin sagi kaydi: ayni zamanlarla bir daha denenirse konusma silinir
    return ["ERR", String(e).replace(/[|\r\n]+/g, " "), done, skippedCuts ? skippedCuts.join(",") : ""].join("|");
  }
}

// Silence araliklarini timeline'a marker olarak koyar (kesmeden onizleme)
function markSilences(plan) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    var cuts = plan.cuts, i, n = 0;
    for (i = 0; i < cuts.length; i++) {
      try {
        var m = seq.markers.createMarker(cuts[i][0]);
        var kind = (cuts[i].length > 2) ? cuts[i][2] : 0;
        m.name = kind === 1 ? "Dolgu sesi" : (kind === 2 ? "Nefes" : "Sessizlik");
        try { var te = new Time(); te.seconds = cuts[i][1]; m.end = te; }
        catch (e1) { try { m.end = cuts[i][1]; } catch (e1b) {} }
        try { m.setColorByIndex(kind === 1 ? 3 : (kind === 2 ? 2 : 1)); } catch (e2) {}
        n++;
      } catch (e3) {}
    }
    return "OK|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}

function tcFrames(n, fps) {
  var nf = Math.round(fps);
  return "00:00:" + pad2(Math.floor(n / nf)) + ":" + pad2(n % nf);
}

// Ses gecisi adlari, Premiere arayuz diline gore (en, tr, de, fr, es, it, pt-BR, ja, ko): once Constant Power,
// bulunamazsa Constant Gain, o da yoksa Exponential Fade. QE'de dile bagli olmayan (matchName) arama yok.
function audioFadeNames() {
  return ["Constant Power", "Sabit G\u00fc\u00e7", "Konstante Leistung", "Puissance constante", "Potencia constante", "Potenza costante", "Pot\u00eancia constante", "\u30b3\u30f3\u30b9\u30bf\u30f3\u30c8\u30d1\u30ef\u30fc", "\uc77c\uc815\ud55c \ud30c\uc6cc", "\uc9c0\uc18d \ud30c\uc6cc"]
    .concat(["Constant Gain", "Sabit Kazan\u00e7", "Konstante Verst\u00e4rkung", "Gain constant", "Ganancia constante", "Guadagno costante", "Ganho constante", "\u30b3\u30f3\u30b9\u30bf\u30f3\u30c8\u30b2\u30a4\u30f3", "\uc77c\uc815\ud55c \uac8c\uc778", "\uc9c0\uc18d \uac8c\uc778"])
    .concat(["Exponential Fade", "\u00dcstel Ge\u00e7i\u015f", "\u00dcstel Solma", "Exponentielle \u00dcberblendung", "Fondu exponentiel", "Fundido exponencial", "Dissolvenza esponenziale", "Fade exponencial", "Desvanecimento exponencial", "\u6307\u6570\u30d5\u30a7\u30fc\u30c9", "\uc9c0\uc218 \ud398\uc774\ub4dc"]);
}

// QE gecis nesnesi: Premiere arayuz diline gore adi degisir ("Dip to Black" / "Siyaha Dalma"). Bulunamayan ad hata vermez,
// bos (adsiz) bir nesne dondurur; bu yuzden adi dolu olan ilk eslesme secilir, olmazsa listeden kucuk harfle aranir.
function qeTransition(isAudio, names) {
  var i, tr, l, j, want;
  for (i = 0; i < names.length; i++) {
    tr = null;
    try { tr = isAudio ? qe.project.getAudioTransitionByName(names[i]) : qe.project.getVideoTransitionByName(names[i]); } catch (e0) {}
    var nm = ""; try { nm = tr ? String(tr.name) : ""; } catch (e1) {}
    if (tr && nm.length) return tr;
  }
  try {
    l = isAudio ? qe.project.getAudioTransitionList() : qe.project.getVideoTransitionList();
    for (i = 0; i < names.length; i++) {
      want = String(names[i]).toLowerCase();
      for (j = 0; j < l.length; j++) {
        if (String(l[j]).toLowerCase() === want) {
          try { return isAudio ? qe.project.getAudioTransitionByName(l[j]) : qe.project.getVideoTransitionByName(l[j]); } catch (e2) {}
        }
      }
    }
  } catch (e3) {}
  return null;
}

// Kesim noktalarina (ripple sonrasi yeni zamanlar) ses gecisi (Constant Power) ekler.
// plan: {seqId, fps, frames, joints:[saniye,...] artan}
function addAudioFades(plan) {
  try {
    app.enableQE();
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    var qs = qe.project.getActiveSequence();
    var i, trans = qeTransition(true, audioFadeNames());
    if (!trans) return "ERR|Ses gecisi (Constant Power) bulunamadi.";
    var fps = plan.fps, tol = 1 / fps, dur = tcFrames(plan.frames, fps);
    var at = seq.audioTracks, joints = plan.joints;
    var t, n, k, added = 0, skipped = 0, failed = 0;
    for (t = 0; t < at.numTracks; t++) {
      if (isLocked(at[t])) continue;
      var clips = at[t].clips, qt = qs.getAudioTrackAt(t);
      // QE ogelerinin baslangiclari (artan sirada; okunamayanlar atlanir) ve QE indeksleri
      var qstarts = [], qidx = [];
      for (n = 0; n < qt.numItems; n++) {
        var st = -1;
        try { st = qt.getItemAt(n).start.secs; } catch (e1) {}
        if (st >= 0) { qstarts.push(st); qidx.push(n); }
      }
      // sondan basa: eklenen gecisler onceki indeksleri kaydirmaz. Eklemler de azalan sirada oldugu icin QE
      // listesinde tek bir isaretci geriye yurur (eskiden her eklem icin bastan arama: O(n^2))
      var qp = qstarts.length - 1;
      for (i = joints.length - 1; i >= 0; i--) {
        var T = joints[i];
        var idx = lowerBound(clips, T - tol / 2);
        if (idx <= 0 || idx >= clips.numItems) { skipped++; continue; }
        var c = clips[idx], pv = clips[idx - 1];
        var cs = c.start.seconds;
        if (Math.abs(cs - T) > tol || Math.abs(pv.end.seconds - T) > tol) { skipped++; continue; }
        while (qp >= 0 && qstarts[qp] >= cs + tol / 2) qp--;
        var qi = (qp >= 0 && Math.abs(qstarts[qp] - cs) < tol / 2) ? qidx[qp] : -1;
        if (qi < 0) { failed++; continue; }
        try { if (qt.getItemAt(qi).addTransition(trans, true, dur) === false) failed++; else added++; }
        catch (e2) { failed++; }
      }
    }
    return "OK|" + added + "|" + skipped + "|" + failed;
  } catch (e) { return "ERR|" + e.toString(); }
}

// Sorun giderme raporu
function selfTest() {
  var out = [], seq;
  try { out.push("Premiere surumu: " + app.version); } catch (e0) { out.push("Surum okunamadi"); }
  try { app.enableQE(); out.push("QE DOM: tamam"); } catch (e1) { out.push("QE DOM: HATA " + e1); }
  try {
    seq = app.project.activeSequence;
    if (!seq) { out.push("Aktif sequence: YOK (bir sequence ac)"); return out.join("\n"); }
    var fps = 254016000000 / Number(seq.timebase);
    out.push("Sequence: " + seq.name + " | " + fps.toFixed(3) + " fps | " +
      seq.videoTracks.numTracks + " video / " + seq.audioTracks.numTracks + " ses track");
    var sel = seq.getSelection();
    out.push("Secili oge: " + (sel ? sel.length : 0));
    out.push("sequence.clone: " + (typeof seq.clone === "function" ? "var" : "YOK (yedek alinamaz)"));
    out.push("sequence.end: " + getSeqEnd() + (getSeqEnd() === "-1" ? " (okunamadi, uzunluk kontrolu kapali)" : " sn"));
    var lk = 0, t;
    for (t = 0; t < seq.videoTracks.numTracks; t++) { if (isLocked(seq.videoTracks[t])) lk++; }
    for (t = 0; t < seq.audioTracks.numTracks; t++) { if (isLocked(seq.audioTracks[t])) lk++; }
    out.push("Kilitli track: " + lk);
  } catch (e2) { out.push("Sequence okunamadi: " + e2); }
  try {
    var found = "bulunamadi", fa = null;
    try { app.enableQE(); fa = qeTransition(true, audioFadeNames()); if (fa) found = String(fa.name); } catch (e3) {}
    out.push("Ses gecisi: " + found);
  } catch (e4) { out.push("Ses gecisi kontrolu yapilamadi"); }
  return out.join("\n");
}

// Projeye dosya aktarir; ayni isimli proje ogesini bulur
function importAndFind(path, name) {
  var root = app.project.rootItem;
  app.project.importFiles([path], true, root, false);
  var i;
  for (i = root.children.numItems - 1; i >= 0; i--) {
    if (root.children[i].name === name) return root.children[i];
  }
  return null;
}

// SRT'yi projeye aktarir ve caption track olarak timeline'a koymayi dener
// plan: {seqId, path, name}
function importSubtitles(plan) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    var f = new File(plan.path);
    if (!f.exists) return "ERR|SRT dosyasi bulunamadi.";
    var item = importAndFind(plan.path, plan.name);
    if (!item) return "OK|imported";
    var made = false, t0 = null;
    try { t0 = new Time(); t0.seconds = 0; } catch (e0) {}
    try { seq.createCaptionTrack(item, t0 ? t0.ticks : 0); made = true; } catch (e1) {}
    if (!made) { try { seq.createCaptionTrack(item, 0); made = true; } catch (e2) {} }
    return made ? "OK|track" : "OK|imported";
  } catch (e) { return "ERR|" + e.toString(); }
}

// XML'i (xmeml) iceri aktarir; Premiere yeni sequence olusturur ve acilir
// plan: {path, name}. Donus: OK|kimlik|ad, NOACT|kimlik|ad (olustu ama acilamadi: panel yeniden dener, yerinde kesime ASLA gecmez), ERR|mesaj (olusmadi), UNK|mesaj (olustu mu bilinmiyor: yerinde kesilmez)
function importXml(plan) {
  var s = null, asked = false;
  try {
    var f = new File(plan.path);
    if (!f.exists) return "ERR|XML dosyasi bulunamadi.";
    // Yeni sequence listenin sonunda olmayabilir (Premiere sirayi degistiriyor): kimliginden bulunur
    var list = app.project.sequences, old = {}, i, bad = null;
    for (i = 0; i < list.numSequences; i++) old[String(list[i].sequenceID)] = 1;
    asked = true;
    try { app.project.importFiles([plan.path], true, app.project.rootItem, false); } catch (e1) { bad = e1; }
    list = app.project.sequences;
    for (i = 0; i < list.numSequences; i++) { if (old[String(list[i].sequenceID)] !== 1 && (!s || String(list[i].name) === plan.name)) s = list[i]; }
    if (!s) {
      if (bad) return "ERR|" + bad.toString();
      return "ERR|Premiere XML'den sequence olusturmadi.";
    }
    return (activateSeq(s.sequenceID) ? "OK|" : "NOACT|") + s.sequenceID + "|" + s.name;
  } catch (e) { return s ? "NOACT|" + s.sequenceID + "|" + s.name : (asked ? "UNK|" : "ERR|") + e.toString(); }
}

// ================= KUFUR SANSURU =================
function ticksOf(sec) { return String(Math.round(sec * 254016000000)); }
function mkTime(sec) { var t = new Time(); t.seconds = sec; return t; }

// Konusmanin oldugu ses track'leri (0 tabanli). mode "trk": [ti]; "sel": secili ses kliplerinin track'leri
function getSourceTracks(mode, ti) {
  try {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"Aktif sequence yok."}';
    if (mode !== "sel") return '{"tracks":[' + ti + ']}';
    var sel = userSelection(seq), ids = {}, n = 0, i, t, j, out = [];
    for (i = 0; i < sel.length; i++) { try { ids[String(sel[i].nodeId)] = 1; n++; } catch (e0) {} }
    if (!n) return '{"tracks":[]}';
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
      var cl = seq.audioTracks[t].clips;
      for (j = 0; j < cl.numItems; j++) { if (ids[String(cl[j].nodeId)]) { out.push(t); break; } }
    }
    return '{"tracks":[' + out.join(",") + ']}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// Ses klibinin "Ses Duzeyi / Level" parametresi (dil bagimsiz: Volume bileseninin sayisal, anahtar kare destekli ilk parametresi)
function levelParam(clip) {
  var comps = clip.components, pass, i, j;
  for (pass = 0; pass < 2; pass++) {
    for (i = 0; i < comps.numItems; i++) {
      var c = comps[i], mn = "";
      try { mn = String(c.matchName); } catch (e0) {}
      var ok = pass === 0 ? (/volume/i.test(mn) && !/channel/i.test(mn)) : (i === 0);
      if (!ok) continue;
      for (j = 0; j < c.properties.numItems; j++) {
        var p = c.properties[j];
        try { if (p.areKeyframesSupported() && typeof p.getValue() === "number") return p; } catch (e1) {}
      }
    }
  }
  return null;
}

// [a,b] (timeline sn) araliginda klibin sesini anahtar karelerle sifira ceker. Anahtar kare zamani medya zamanidir.
function muteByKeys(clip, a, b, fade) {
  var p = levelParam(clip);
  if (!p) return false;
  var st = clip.start.seconds, en = clip.end.seconds, ip = clip.inPoint.seconds;
  var A = Math.max(a, st), B = Math.min(b, en);
  if (B - A < 0.01) return false;
  var lo = ip, hi = ip + (en - st);
  var mA = ip + (A - st), mB = ip + (B - st);
  var v0 = 0.17782794, v1; // 0 dB
  if (!p.isTimeVarying()) {
    try { v0 = p.getValue(); } catch (e0) {}
    p.setTimeVarying(true);
    p.addKey(mkTime(lo)); p.setValueAtKey(mkTime(lo), v0, 0);
  } else {
    try { v0 = p.getValueAtTime(mkTime(Math.max(lo, mA - fade))); } catch (e1) {}
    try { v1 = p.getValueAtTime(mkTime(Math.min(hi, mB + fade))); } catch (e2) {}
    // aralikta kullanicinin koydugu ses noktalari kalirsa ses orada yeniden yukselir, kufur duyulurdu
    try { p.removeKeyRange(mkTime(Math.max(lo, mA - fade)), mkTime(Math.min(hi, mB + fade)), false); } catch (e3) {}
  }
  if (typeof v1 !== "number") v1 = v0;
  var keys = [[Math.max(lo, mA - fade), v0], [mA, 0], [mB, 0], [Math.min(hi, mB + fade), v1]], k;
  for (k = 0; k < keys.length; k++) {
    if (k === 0 && keys[0][0] >= mA - 0.001) continue;
    if (k === 3 && keys[3][0] <= mB + 0.001) continue;
    p.addKey(mkTime(keys[k][0]));
    p.setValueAtKey(mkTime(keys[k][0]), keys[k][1], k === 3 ? 1 : 0);
  }
  return true;
}

// Anahtar kare olmazsa: araligi sadece o ses track'inde kesip parcayi devre disi birakir
function muteByRazor(seq, ti, a, b, fps) {
  app.enableQE();
  var qt = qe.project.getActiveSequence().getAudioTrackAt(ti);
  var rc = razorCtx(seq, fps);
  try { qt.razor(tc(a, fps, rc.df)); qt.razor(tc(b, fps, rc.df)); }
  finally { rc.restore(); }
  var cl = seq.audioTracks[ti].clips, i, done = false, tol = 1.5 / fps;
  for (i = 0; i < cl.numItems; i++) {
    var c = cl[i];
    if (c.start.seconds >= a - tol && c.end.seconds <= b + tol) { c.disabled = true; done = true; }
  }
  return done;
}

function findItemByPath(bin, p, depth) {
  var i;
  for (i = 0; i < bin.children.numItems; i++) {
    var it = bin.children[i];
    try {
      if (it.type === ProjectItemType.BIN) { if (depth > 0) { var r = findItemByPath(it, p, depth - 1); if (r) return r; } }
      else if (it.getMediaPath() === p) return it;
    } catch (e) {}
  }
  return null;
}

function censorBin() {
  var root = app.project.rootItem, i, name = "Coliez Sansur";
  for (i = 0; i < root.children.numItems; i++) {
    if (root.children[i].type === ProjectItemType.BIN && root.children[i].name === name) return root.children[i];
  }
  return root.createBin(name);
}

function importOnce(p) {
  var bin = censorBin();
  var it = findItemByPath(bin, p, 0);
  if (it) return it;
  app.project.importFiles([p], true, bin, false);
  return findItemByPath(bin, p, 0);
}

function trackFree(tr, ranges) {
  var cl = tr.clips, i;
  for (i = 0; i < ranges.length; i++) {
    var idx = lowerBound(cl, ranges[i][0]);
    if (idx > 0 && cl[idx - 1].end.seconds > ranges[i][0] + 0.001) return false;
    if (idx < cl.numItems && cl[idx].start.seconds < ranges[i][1] + 1.0) return false;
  }
  return true;
}

// Ordek icin bos ses track'i: once tamamen bos olani, yoksa araliklarda bos olani; hic yoksa yeni track ekler
function pickDuckTrack(seq, ranges, avoid) {
  var at = seq.audioTracks, t, skip = {}, i;
  for (i = 0; i < avoid.length; i++) skip[avoid[i]] = 1;
  for (t = 0; t < at.numTracks; t++) { if (!skip[t] && !isLocked(at[t]) && at[t].clips.numItems === 0) return t; }
  for (t = 0; t < at.numTracks; t++) { if (!skip[t] && !isLocked(at[t]) && trackFree(at[t], ranges)) return t; }
  var before = at.numTracks;
  try {
    app.enableQE();
    var qs = qe.project.getActiveSequence();
    try { qs.addTracks(0, seq.videoTracks.numTracks, 1, 1, before, 0, 0); } catch (e1) {}
    if (seq.audioTracks.numTracks === before) { try { qs.addTracks(0, 0, 1); } catch (e2) {} }
  } catch (e0) {}
  return seq.audioTracks.numTracks > before ? seq.audioTracks.numTracks - 1 : -1;
}

function normPath(p) { return String(p || "").replace(/\\/g, "/").toLowerCase(); }
// Ordek / sansur sesi klibi mi (Coliez Sansur kutusundan): bunlar susturulmaz
function isDuckItem(c) {
  try { var pi = c.projectItem; return !!(pi && pi.treePath && /Coliez Sansur/.test(String(pi.treePath))); } catch (e) { return false; }
}

// plan: {seqId, fps, ranges:[[a,b]...], labels:[...], tracks:[ti...], media:[yol...], fade,
//        mute, mark, ducks:[{path, dur}] (kisadan uzuna) | null, duckTrack (-1 = sec),
//        duckRanges: butun parcalarin araliklari (track secilirken hepsinde bos olmali)}
// Donus: OK|susturulan|ordek|marker|hata|ordekTrack
function censorChunk(plan) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    var at = seq.audioTracks, i, k, t, muted = 0, ducks = 0, marks = 0, failed = 0;
    var media = {};
    for (i = 0; i < plan.media.length; i++) media[normPath(plan.media[i])] = 1;
    var anyMedia = plan.media.length === 0;
    // track verilmediyse (hizli moddaki yeni sequence) butun ses track'lerinde yalnizca konusma dosyasi susturulur
    var everywhere = !plan.tracks.length, muteTracks = plan.tracks;
    if (everywhere) { muteTracks = []; for (t = 0; t < at.numTracks; t++) muteTracks.push(t); }

    if (plan.mute) {
      for (i = 0; i < plan.ranges.length; i++) {
        var a = plan.ranges[i][0], b = plan.ranges[i][1], hitAny = false;
        for (k = 0; k < muteTracks.length; k++) {
          t = muteTracks[k];
          if (t < 0 || t >= at.numTracks || isLocked(at[t])) continue;
          var cl = at[t].clips, j = lowerBound(cl, a);
          if (j > 0) j--;
          var targets = [], other = [];
          for (; j < cl.numItems; j++) {
            var c = cl[j];
            if (c.start.seconds >= b) break;
            if (c.end.seconds <= a) continue;
            var mp = "";
            try { mp = c.projectItem ? c.projectItem.getMediaPath() : ""; } catch (e0) {}
            if (anyMedia || media[normPath(mp)]) targets.push(c);
            else if (!isDuckItem(c)) other.push(c);
          }
          // konusma track'inde kaynak yolu eslesmediyse (ic ice sequence, yeniden baglanmis dosya) oradaki konusma klibini kis
          if (!targets.length && !everywhere) targets = other;
          for (j = 0; j < targets.length; j++) {
            var ok = false;
            try { ok = muteByKeys(targets[j], a, b, plan.fade); } catch (e1) { ok = false; }
            if (!ok) { try { ok = muteByRazor(seq, t, a, b, plan.fps); } catch (e2) { ok = false; } }
            if (ok) hitAny = true;
          }
        }
        if (hitAny) muted++; else failed++;
      }
    }

    var dt = plan.duckTrack;
    if (plan.ducks && plan.ducks.length) {
      if (dt < 0 || dt >= at.numTracks) dt = pickDuckTrack(seq, plan.duckRanges && plan.duckRanges.length ? plan.duckRanges : plan.ranges, plan.tracks);
      if (dt < 0) return "ERR|Ordek sesi icin bos ses track'i bulunamadi. Timeline'a bos bir ses track'i ekleyip tekrar dene.";
      var items = [];
      for (k = 0; k < plan.ducks.length; k++) items.push(importOnce(plan.ducks[k].path));
      for (i = 0; i < plan.ranges.length; i++) {
        var len = plan.ranges[i][1] - plan.ranges[i][0], pick = 0;
        for (k = 0; k < plan.ducks.length; k++) { if (plan.ducks[k].dur <= len + 0.12) pick = k; }
        if (!items[pick]) { failed++; continue; }
        try { at[dt].overwriteClip(items[pick], ticksOf(plan.ranges[i][0])); ducks++; } catch (e3) { failed++; }
      }
    }

    if (plan.mark) {
      for (i = 0; i < plan.ranges.length; i++) {
        try {
          var m = seq.markers.createMarker(plan.ranges[i][0]);
          m.name = "Sansur: " + (plan.labels[i] || "");
          try { m.end = mkTime(plan.ranges[i][1]); } catch (e4) {}
          try { m.setColorByIndex(4); } catch (e5) {}
          marks++;
        } catch (e6) {}
      }
    }
    return "OK|" + muted + "|" + ducks + "|" + marks + "|" + failed + "|" + dt;
  } catch (e) { return "ERR|" + e.toString(); }
}

// Klasoru isletim sistemi dosya yoneticisinde acar
function openFolder(path) {
  try {
    var f = new Folder(path);
    if (!f.exists) return "ERR|Klasor yok.";
    f.execute();
    return "OK";
  } catch (e) { return "ERR|" + e.toString(); }
}

// Vurgulu altyazi katmanini (seffaf video) en ustteki bos video track'ine 0. saniyeden koyar.
// Ustte bos track yoksa en uste yeni video track ekler. plan: {seqId, path}
// Donus: OK|<track no (1'den)> ya da ERR|mesaj
function placeOverlay(plan) {
  try {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== plan.seqId) return "ERR|Aktif sequence degisti.";
    var f = new File(plan.path);
    if (!f.exists) return "ERR|Altyazi katmani dosyasi bulunamadi.";
    var root = app.project.rootItem, bin = null, i, name = "Coliez Altyazi";
    for (i = 0; i < root.children.numItems; i++) {
      if (root.children[i].type === ProjectItemType.BIN && root.children[i].name === name) bin = root.children[i];
    }
    if (!bin) bin = root.createBin(name);
    var item = findItemByPath(bin, plan.path, 0);
    if (!item) { app.project.importFiles([plan.path], true, bin, false); item = findItemByPath(bin, plan.path, 0); }
    if (!item) return "ERR|Altyazi katmani projeye aktarilamadi.";
    var vt = seq.videoTracks, top = vt.numTracks - 1, t = -1;
    if (top >= 0 && vt[top].clips.numItems === 0 && !isLocked(vt[top])) t = top;
    if (t < 0) {
      var before = vt.numTracks;
      try { app.enableQE(); qe.project.getActiveSequence().addTracks(1, before, 0); } catch (e1) {}
      if (seq.videoTracks.numTracks > before) t = seq.videoTracks.numTracks - 1;
    }
    if (t < 0) return "ERR|Altyazi katmani icin bos video track'i eklenemedi. Ustte bos bir video track'i acip tekrar dene.";
    seq.videoTracks[t].overwriteClip(item, ticksOf(0));
    // katman sequence'ten kucuk cizildiyse (4K'da en fazla 1080p) Motion > Olcek ile tam kareye buyutulur
    if (plan.scale && plan.scale > 0 && typeof motionProps === "function") {
      try {
        var cl = seq.videoTracks[t].clips, j;
        for (j = 0; j < cl.numItems; j++) {
          if (Math.abs(cl[j].start.seconds) >= 0.01) continue;
          // tercihen "kare boyutuna olcekle" (Premiere'in varsayilan olcekleme tercihi ne olursa olsun dogru sonuc);
          // yoksa olcek yalnizca 100 ise elle ayarlanir (tercih zaten buyuttuyse ikinci kez buyutulmez)
          if (typeof cl[j].setScaleToFrameSize === "function") { cl[j].setScaleToFrameSize(); break; }
          var mp = motionProps(cl[j]), cur = 100;
          try { cur = Number(mp.scale.getValue()); } catch (eV) {}
          if (mp && Math.abs(cur - 100) < 0.5) mp.scale.setValue(plan.scale, 1);
          break;
        }
      } catch (eS) {}
    }
    return "OK|" + (t + 1);
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- Chat Coliez: projenin o anki durumu (yalnizca okur) ve istenen kucuk isler ----------
function botTracks(list, t, under) {
  var out = [], i, k, n, c;
  for (i = 0; i < list.numTracks && i < 20; i++) {
    n = list[i].clips.numItems;
    var muted = false, locked = false;
    try { muted = !!list[i].isMuted(); } catch (e0) {}
    try { locked = !!list[i].isLocked(); } catch (e1) {}
    k = lowerBound(list[i].clips, t);   // imlecten sonra baslayan ilk klip; altindaki klip hemen oncesindedir
    for (k = Math.min(k, n - 1); k >= 0; k--) {
      c = list[i].clips[k];
      if (c.start.seconds <= t) { if (c.end.seconds > t && under.length < 6) under.push('"' + esc(c.name) + '"'); break; }
    }
    out.push('{"n":' + n + ',"muted":' + muted + ',"locked":' + locked + '}');
  }
  return "[" + out.join(",") + "]";
}
function botState() {
  try {
    var p = app.project, names = [], i, seq = p.activeSequence;
    for (i = 0; i < p.sequences.numSequences && i < 12; i++) names.push('"' + esc(p.sequences[i].name) + '"');
    var head = '{"project":"' + esc(p.name) + '","seqCount":' + p.sequences.numSequences + ',"seqs":[' + names.join(",") + ']';
    if (!seq) return head + "}";
    var f = getSeqFormat(), t = seq.getPlayerPosition().seconds, under = [], sel = [], marks = [], mc = 0, sl = null, m;
    var v = botTracks(seq.videoTracks, t, under), a = botTracks(seq.audioTracks, t, under);
    try { sl = seq.getSelection(); } catch (e1) {}
    for (i = 0; sl && i < sl.length && i < 5; i++) sel.push('{"name":"' + esc(sl[i].name) + '","s":' + sl[i].start.seconds + ',"e":' + sl[i].end.seconds + '}');
    try {
      mc = seq.markers.numMarkers;
      m = mc ? seq.markers.getFirstMarker() : null;
      for (i = 0; m && i < 12; i++) { marks.push('{"t":' + m.start.seconds + ',"name":"' + esc(m.name) + '"}'); m = seq.markers.getNextMarker(m); }
    } catch (e2) {}
    return head + ',"seq":' + f.slice(0, -1) + ',"end":' + Number(getSeqEnd()) + ',"playhead":' + t + ',"video":' + v + ',"audio":' + a + ',"under":[' + under.join(",") +
      '],"selCount":' + (sl ? sl.length : 0) + ',"sel":[' + sel.join(",") + '],"markCount":' + mc + ',"marks":[' + marks.join(",") + ']}}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}
function botSeq() { var s = app.project.activeSequence; if (!s) throw new Error("Aktif sequence yok."); return s; }
function botGo(sec) { try { botSeq().setPlayerPosition(ticksOf(sec)); return "OK"; } catch (e) { return "ERR: " + e.message; } }
function botMark(sec, name) {
  try {
    var s = botSeq(), m = s.markers.createMarker(sec < 0 ? s.getPlayerPosition().seconds : sec);
    if (name) m.name = name;
    return "OK";
  } catch (e) { return "ERR: " + e.message; }
}
function botSave() { try { app.project.save(); return "OK"; } catch (e) { return "ERR: " + e.message; } }
function botOpen(name) {
  try {
    var i, q = String(name).toLowerCase(), part = null, s;
    for (i = 0; i < app.project.sequences.numSequences; i++) {
      s = app.project.sequences[i];
      if (String(s.name).toLowerCase() === q) { app.project.openSequence(s.sequenceID); return "OK"; }
      if (!part && String(s.name).toLowerCase().indexOf(q) >= 0) part = s;
    }
    if (!part) return "ERR: Bu adda sequence yok.";
    app.project.openSequence(part.sequenceID);
    return "OK";
  } catch (e) { return "ERR: " + e.message; }
}
