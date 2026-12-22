// Coliez AutoCut - Araclar sekmesi (ExtendScript, ES3). host.jsx'ten sonra yuklenir ve onun yardimcilarini kullanir
// (tc, razorCtx, isLocked, mkTime, ticksOf, esc, findItemByPath, lowerBound).

function toolSeq(seqId) {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Aktif sequence yok.");
  if (seqId && seq.sequenceID !== seqId) throw new Error("Aktif sequence degisti.");
  return seq;
}

// Oynatma kafasi ve In/Out (sn). Donus JSON
function toolSeqInfo() {
  try {
    var seq = toolSeq(null), fps = 254016000000 / Number(seq.timebase), inn = -1, out = -1, ph = 0, w = 1920, h = 1080;
    try { ph = Number(seq.getPlayerPosition().seconds); } catch (e0) {}
    try { inn = Number(seq.getInPointAsTime().seconds); out = Number(seq.getOutPointAsTime().seconds); } catch (e1) {}
    try { w = Number(seq.frameSizeHorizontal) || 1920; h = Number(seq.frameSizeVertical) || 1080; } catch (e2) {}
    return '{"seqId":"' + esc(seq.sequenceID) + '","name":"' + esc(seq.name) + '","fps":' + fps + ',"playhead":' + ph +
      ',"in":' + inn + ',"out":' + out + ',"end":' + (Number(seq.end) / 254016000000) + ',"w":' + w + ',"h":' + h +
      ',"vtracks":' + seq.videoTracks.numTracks + ',"atracks":' + seq.audioTracks.numTracks + '}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// ---------- markerlar ----------
// plan: {seqId, items:[{s, e, name, comment}], color (0-7)}
function toolMarkers(plan) {
  try {
    var seq = toolSeq(plan.seqId), i, n = 0;
    for (i = 0; i < plan.items.length; i++) {
      var it = plan.items[i], m = seq.markers.createMarker(it.s);
      m.name = it.name || "";
      if (it.comment) m.comments = it.comment;
      if (it.e > it.s) { try { m.end = it.e; } catch (e1) {} }
      try { m.setColorByIndex(plan.color || 0); } catch (e2) {}
      n++;
    }
    return "OK|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- Motion (Olcek / Konum) ----------
function motionOf(clip) {
  var comps = clip.components, i;
  for (i = 0; i < comps.numItems; i++) {
    var mn = "";
    try { mn = String(comps[i].matchName); } catch (e0) {}
    if (mn === "AE.ADBE Motion") return comps[i];
  }
  return comps.numItems > 1 ? comps[1] : null; // 0: Opacity, 1: Motion (eski surumler)
}
function motionProps(clip) {
  var m = motionOf(clip);
  if (!m || m.properties.numItems < 2) return null;
  return { pos: m.properties[0], scale: m.properties[1] };
}
// Konum degeri normalize (0..1) mi piksel mi: ikisini de destekle
function setPosX(pos, x01, w) {
  try {
    var v = pos.getValue();
    var norm = v && v.length === 2 && v[0] <= 2 && v[1] <= 2;
    pos.setValue(norm ? [x01, v[1]] : [x01 * w, v[1]], 1);
  } catch (e) {}
}
function focusPos(pos, fx, fy, z) {
  // odak noktasi (0..1) yakinlasirken ekranda ayni yerde kalsin: konum = merkez + (merkez - odak) * (z - 1)
  try {
    var v = pos.getValue(), norm = v && v.length === 2 && v[0] <= 2 && v[1] <= 2;
    var x = 0.5 + (0.5 - fx) * (z - 1), y = 0.5 + (0.5 - fy) * (z - 1);
    if (norm) return [x, y];
    var seq = app.project.activeSequence;
    return [x * Number(seq.frameSizeHorizontal), y * Number(seq.frameSizeVertical)];
  } catch (e) { return null; }
}

function clipsInRange(track, a, b) {
  var out = [], cl = track.clips, i;
  for (i = 0; i < cl.numItems; i++) {
    var c = cl[i];
    if (c.end.seconds <= a + 0.001 || c.start.seconds >= b - 0.001) continue;
    out.push(c);
  }
  return out;
}

// Atlamali zoom: araliktaki kliplerin bir atlayarak (2., 4., ...) olcegini sabit z yapar (jump cut hissi)
// plan: {seqId, track (0 tabanli V), a, b, zoom (yuzde, orn 115), fx, fy}
function toolZoomJump(plan) {
  try {
    var seq = toolSeq(plan.seqId), tr = seq.videoTracks[plan.track];
    if (!tr) return "ERR|Video track yok.";
    if (isLocked(tr)) return "ERR|Video track kilitli.";
    var cl = clipsInRange(tr, plan.a, plan.b), i, n = 0, z = plan.zoom / 100;
    for (i = 1; i < cl.length; i += 2) {
      var p = motionProps(cl[i]);
      if (!p) continue;
      if (p.scale.isTimeVarying()) continue; // kullanicinin kendi animasyonuna dokunma
      var base = 100;
      try { base = Number(p.scale.getValue()) || 100; } catch (e0) {}
      p.scale.setValue(base * z, 1);
      var fp = focusPos(p.pos, plan.fx, plan.fy, z);
      if (fp && !p.pos.isTimeVarying()) { try { p.pos.setValue(fp, 1); } catch (e1) {} }
      n++;
    }
    return "OK|" + n + "|" + cl.length;
  } catch (e) { return "ERR|" + e.toString(); }
}

// Anahtar kareli zoom: her an icin olcek 100 -> z (giris), bekle, z -> 100 (cikis). Zamanlar timeline sn.
// plan: {seqId, track, moments:[{s,e}], zoom, inDur, outDur, fx, fy}
function toolZoomKeys(plan) {
  try {
    var seq = toolSeq(plan.seqId), tr = seq.videoTracks[plan.track];
    if (!tr) return "ERR|Video track yok.";
    if (isLocked(tr)) return "ERR|Video track kilitli.";
    var i, n = 0, skipped = 0, z = plan.zoom / 100;
    for (i = 0; i < plan.moments.length; i++) {
      var m = plan.moments[i], cl = clipsInRange(tr, m.s, m.s + 0.01);
      if (!cl.length) { skipped++; continue; }
      var c = cl[0], p = motionProps(c);
      if (!p) { skipped++; continue; }
      var st = c.start.seconds, en = c.end.seconds, ip = c.inPoint.seconds;
      var A = Math.max(st, m.s - plan.inDur), B = Math.min(en, m.e + plan.outDur);
      if (B - A < plan.inDur + 0.1) { skipped++; continue; }
      var base = 100;
      if (!p.scale.isTimeVarying()) {
        try { base = Number(p.scale.getValue()) || 100; } catch (e0) {}
        p.scale.setTimeVarying(true);
      } else {
        try { base = Number(p.scale.getValueAtTime(mkTime(ip + (A - st)))) || 100; } catch (e1) {}
      }
      var keys = [[A, base], [Math.min(B, A + plan.inDur), base * z], [Math.max(A + plan.inDur, B - plan.outDur), base * z], [B, base]], k;
      for (k = 0; k < keys.length; k++) {
        var mt = mkTime(ip + (keys[k][0] - st));
        p.scale.addKey(mt);
        p.scale.setValueAtKey(mt, keys[k][1], k === keys.length - 1 ? 1 : 0);
        try { p.scale.setInterpolationTypeAtKey(mt, 5, 0); } catch (e2) {} // 5: Bezier (yumusak)
      }
      n++;
    }
    return "OK|" + n + "|" + skipped;
  } catch (e) { return "ERR|" + e.toString(); }
}

// Zoomlari temizle: araliktaki kliplerde olcek anahtar karelerini siler, olcegi 100, konumu merkeze alir
// plan: {seqId, track, a, b}
function toolZoomClear(plan) {
  try {
    var seq = toolSeq(plan.seqId), tr = seq.videoTracks[plan.track];
    if (!tr) return "ERR|Video track yok.";
    var cl = clipsInRange(tr, plan.a, plan.b), i, n = 0;
    for (i = 0; i < cl.length; i++) {
      var p = motionProps(cl[i]);
      if (!p) continue;
      try { if (p.scale.isTimeVarying()) p.scale.setTimeVarying(false); p.scale.setValue(100, 1); n++; } catch (e0) {}
      try { var fp = focusPos(p.pos, 0.5, 0.5, 1); if (fp && !p.pos.isTimeVarying()) p.pos.setValue(fp, 1); } catch (e1) {}
    }
    return "OK|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- alt sequence (In/Out araligindan) ----------
// plan: {seqId, s, e, name}. Donus: OK|ad|id
function toolSubseq(plan) {
  try {
    var seq = toolSeq(plan.seqId);
    var oldIn = null, oldOut = null;
    try { oldIn = seq.getInPointAsTime().seconds; oldOut = seq.getOutPointAsTime().seconds; } catch (e0) {}
    seq.setInPoint(plan.s); seq.setOutPoint(plan.e);
    var ns = seq.createSubsequence(false);
    try { if (oldIn !== null) { seq.setInPoint(oldIn); seq.setOutPoint(oldOut); } } catch (e1) {}
    if (!ns) return "ERR|Alt sequence olusturulamadi.";
    try { ns.name = plan.name; } catch (e2) {}
    return "OK|" + ns.name + "|" + ns.sequenceID;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- Shorts / dikey (9:16) ----------
// plan: {seqId, w, h, fx, useInOut, name}. Aktif sequence'in kopyasini (ya da In/Out araligini) yeni boyuta tasir,
// tum video kliplerini yeni kareyi dolduracak sekilde buyutur ve odak noktasina gore yatayda kaydirir.
function toolShorts(plan) {
  try {
    var seq = toolSeq(plan.seqId);
    var ow = Number(seq.frameSizeHorizontal), oh = Number(seq.frameSizeVertical);
    var ns = null, oldIn = null, oldOut = null;
    try { oldIn = seq.getInPointAsTime().seconds; oldOut = seq.getOutPointAsTime().seconds; } catch (e0) {}
    if (!plan.useInOut) { seq.setInPoint(0); seq.setOutPoint(Number(seq.end) / 254016000000); }
    ns = seq.createSubsequence(true);
    try { if (oldIn !== null) { seq.setInPoint(oldIn); seq.setOutPoint(oldOut); } } catch (e1) {}
    if (!ns) return "ERR|Kopya sequence olusturulamadi.";
    try { ns.name = plan.name; } catch (e2) {}
    var st = ns.getSettings();
    st.videoFrameWidth = plan.w; st.videoFrameHeight = plan.h;
    ns.setSettings(st);
    var k = Math.max(plan.w / ow, plan.h / oh);
    var imgW = (ow * k) / plan.w, lim = Math.max(0, (imgW - 1) / 2);
    var dx = Math.max(-lim, Math.min(lim, (0.5 - plan.fx) * imgW));
    var t, i, n = 0, vt = ns.videoTracks;
    for (t = 0; t < vt.numTracks; t++) {
      var cl = vt[t].clips;
      for (i = 0; i < cl.numItems; i++) {
        var p = motionProps(cl[i]);
        if (!p || p.scale.isTimeVarying()) continue;
        var base = 100;
        try { base = Number(p.scale.getValue()) || 100; } catch (e3) {}
        p.scale.setValue(base * k, 1);
        if (!p.pos.isTimeVarying()) setPosX(p.pos, 0.5 + dx, plan.w);
        n++;
      }
    }
    try { app.project.openSequence(ns.sequenceID); } catch (e4) {}
    return "OK|" + ns.name + "|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- kamera gecisi ----------
// plan: {seqId, fps, cams:[vIdx...], wide: vIdx | -1, segs:[{s,e,cam}]}  cam: cams indeksi, -1 genis aci
// Kamera track'lerini gecis noktalarindan keser, her parcada sadece secilen kamerayi acik birakir.
function toolCamera(plan) {
  try {
    var seq = toolSeq(plan.seqId), fps = plan.fps, i, k, t;
    var tracks = plan.cams.slice(0);
    if (plan.wide >= 0) tracks.push(plan.wide);
    for (k = 0; k < tracks.length; k++) {
      if (!seq.videoTracks[tracks[k]]) return "ERR|V" + (tracks[k] + 1) + " yok.";
      if (isLocked(seq.videoTracks[tracks[k]])) return "ERR|V" + (tracks[k] + 1) + " kilitli.";
    }
    app.enableQE();
    var qs = qe.project.getActiveSequence(), rc = razorCtx(seq, fps), cuts = 0;
    try {
      for (k = 0; k < tracks.length; k++) {
        var qt = qs.getVideoTrackAt(tracks[k]);
        for (i = 1; i < plan.segs.length; i++) {
          if (needsRazor(seq.videoTracks[tracks[k]], plan.segs[i].s, 0.5 / fps)) { qt.razor(tc(plan.segs[i].s, fps, rc.df)); cuts++; }
        }
      }
    } finally { rc.restore(); }
    var on = 0, off = 0;
    for (k = 0; k < tracks.length; k++) {
      var want = k < plan.cams.length ? k : -1, cl = seq.videoTracks[tracks[k]].clips, j = 0;
      for (i = 0; i < cl.numItems; i++) {
        var c = cl[i], mid = (c.start.seconds + c.end.seconds) / 2;
        while (j < plan.segs.length - 1 && plan.segs[j].e <= mid) j++;
        if (j > 0 && plan.segs[j].s > mid) j--;
        var seg = plan.segs[j];
        if (!seg || mid < seg.s || mid >= seg.e + 0.001) continue;
        var show = seg.cam === want;
        c.disabled = !show;
        if (show) on++; else off++;
      }
    }
    return "OK|" + cuts + "|" + on + "|" + off;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- video gecisleri ----------
// plan: {seqId, fps, track, frames, names:[...]} - V track'indeki her bitisik kesim noktasina gecis ekler
function toolTransitions(plan) {
  try {
    var seq = toolSeq(plan.seqId), tr = seq.videoTracks[plan.track];
    if (!tr) return "ERR|Video track yok.";
    if (isLocked(tr)) return "ERR|Video track kilitli.";
    app.enableQE();
    var i, trans = qeTransition(false, plan.names);
    if (!trans) return "ERR|Gecis bulunamadi: " + plan.names[0];
    var qt = qe.project.getActiveSequence().getVideoTrackAt(plan.track), dur = tcFrames(plan.frames, plan.fps);
    var cl = tr.clips, tol = 1 / plan.fps, joints = [];
    for (i = 1; i < cl.numItems; i++) {
      if (Math.abs(cl[i].start.seconds - cl[i - 1].end.seconds) < tol) joints.push(cl[i].start.seconds);
    }
    var added = 0, failed = 0, n, k;
    var qstarts = [];
    for (n = 0; n < qt.numItems; n++) { var s0 = -1; try { s0 = qt.getItemAt(n).start.secs; } catch (e1) {} qstarts.push(s0); }
    for (i = joints.length - 1; i >= 0; i--) {
      var qi = -1;
      for (k = 0; k < qstarts.length; k++) { if (Math.abs(qstarts[k] - joints[i]) < tol / 2) { qi = k; break; } }
      if (qi < 0) { failed++; continue; }
      try { if (qt.getItemAt(qi).addTransition(trans, true, dur) === false) failed++; else added++; } catch (e2) { failed++; }
    }
    return "OK|" + added + "|" + failed;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- basta ve sonda karartma ----------
// plan: {seqId, fps, track, frames, start, end, audio, vnames:[...]} - yalnizca ilk klibin basina / son klibin sonuna uygular
// bounds [bas, son] verilirse (ses track'leri) yalnizca sequence'in basinda baslayan / sonunda biten klibe uygulanir:
// eskiden her ses track'inin ilk ve son klibi (ortada biten anlatim dahil) kisiliyordu.
function edgeAdd(qt, clips, start, end, trans, dur, tol, bounds) {
  var added = 0, failed = 0, i, n, k, qstarts = [];
  if (!clips || clips.numItems < 1) return [0, 0];
  var first = clips[0], last = clips[clips.numItems - 1];
  for (i = 1; i < clips.numItems; i++) { if (clips[i].start.seconds < first.start.seconds) first = clips[i]; if (clips[i].end.seconds > last.end.seconds) last = clips[i]; }
  if (bounds) {
    if (Math.abs(first.start.seconds - bounds[0]) > tol) start = false;
    if (Math.abs(last.end.seconds - bounds[1]) > tol) end = false;
  }
  if (!start && !end) return [0, 0];
  for (n = 0; n < qt.numItems; n++) { var s0 = -1; try { s0 = qt.getItemAt(n).start.secs; } catch (e1) {} qstarts.push(s0); }
  var jobs = [];
  if (end) jobs.push([last, false]);
  if (start) jobs.push([first, true]);
  for (i = 0; i < jobs.length; i++) {
    var qi = -1, c = jobs[i][0];
    for (k = 0; k < qstarts.length; k++) { if (Math.abs(qstarts[k] - c.start.seconds) < tol / 2) { qi = k; break; } }
    if (qi < 0) { failed++; continue; }
    try { if (qt.getItemAt(qi).addTransition(trans, jobs[i][1], dur) === false) failed++; else added++; } catch (e2) { failed++; }
  }
  return [added, failed];
}
function toolEdgeFades(plan) {
  try {
    var seq = toolSeq(plan.seqId), tr = seq.videoTracks[plan.track];
    if (!tr) return "ERR|Video track yok.";
    if (isLocked(tr)) return "ERR|Video track kilitli.";
    app.enableQE();
    var qs = qe.project.getActiveSequence(), dur = tcFrames(plan.frames, plan.fps), tol = 1 / plan.fps, i, t;
    var vt = qeTransition(false, plan.vnames);
    if (!vt) return "ERR|Gecis bulunamadi: " + plan.vnames[0];
    var rv = edgeAdd(qs.getVideoTrackAt(plan.track), tr.clips, plan.start, plan.end, vt, dur, tol);
    var ra = 0, rf = 0;
    if (plan.audio) {
      var at = qeTransition(true, audioFadeNames());
      if (at) {
        // sequence'in icerik siniri: tum track'lerdeki en erken baslangic / en gec bitis
        var lo = Infinity, hi = 0, all = [seq.videoTracks, seq.audioTracks], g, cl;
        for (g = 0; g < 2; g++) {
          for (t = 0; t < all[g].numTracks; t++) {
            cl = all[g][t].clips;
            for (i = 0; i < cl.numItems; i++) { lo = Math.min(lo, cl[i].start.seconds); hi = Math.max(hi, cl[i].end.seconds); }
          }
        }
        for (t = 0; t < seq.audioTracks.numTracks; t++) {
          if (isLocked(seq.audioTracks[t])) continue;
          var r = edgeAdd(qs.getAudioTrackAt(t), seq.audioTracks[t].clips, plan.start, plan.end, at, dur, 2 * tol, [lo, hi]);
          ra += r[0]; rf += r[1];
        }
      }
    }
    return "OK|" + rv[0] + "|" + rv[1] + "|" + ra + "|" + rf;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- basa fragman ----------
// plan: {seqId, ranges:[[s,e],...] (zaman sirasiyla), name, fps, flash, flashFrames, flashNames:[...]}.
// Her araligi tum track'leriyle alt sequence yapar (once hepsi: ekleme zamanlari kaydirmadan), sonra sirayla V1'in basina
// insert eder (V1 + bagli ses ve sequence isaretleri kayar), insert'in kaydirmadigi diger track'leri toplam sure kadar kaydirir.
// Donus: OK|toplam sure|kaydirilan klip|parca sayisi|flas(1/0)
function teaserTracks(seq) {
  var list = [], t;
  for (t = 0; t < seq.videoTracks.numTracks; t++) list.push(seq.videoTracks[t]);
  for (t = 0; t < seq.audioTracks.numTracks; t++) list.push(seq.audioTracks[t]);
  return list;
}
function toolTeaser(plan) {
  try {
    var seq = toolSeq(plan.seqId), i, t;
    var v1 = seq.videoTracks[0];
    if (!v1) return "ERR|Video track yok.";
    if (!plan.ranges || !plan.ranges.length) return "ERR|Fragman icin an yok.";
    if (v1.clips.numItems > 0) {
      var c0 = v1.clips[0], mp = "x";
      try { mp = c0.projectItem ? c0.projectItem.getMediaPath() : "x"; } catch (e0) {}
      if (!mp && c0.start.seconds < 0.05 && /Fragman/.test(String(c0.name))) return "ERR|Basta zaten fragman var; ikinci kez eklenmedi.";
    }
    var tracks = teaserTracks(seq), counts = [];
    for (t = 0; t < tracks.length; t++) {
      if (tracks[t].clips.numItems > 0 && isLocked(tracks[t])) return "ERR|Kilitli track var (" + tracks[t].name + "): kilidi acip tekrar dene.";
      counts.push(tracks[t].clips.numItems);
    }
    var oldIn = null, oldOut = null, subs = [];
    try { oldIn = seq.getInPointAsTime().seconds; oldOut = seq.getOutPointAsTime().seconds; } catch (e1) {}
    for (i = 0; i < plan.ranges.length; i++) {
      seq.setInPoint(plan.ranges[i][0]); seq.setOutPoint(plan.ranges[i][1]);
      var ns = seq.createSubsequence(true);
      if (!ns) break;
      try { ns.name = plan.name + (plan.ranges.length > 1 ? " " + (i + 1) : ""); } catch (e3) {}
      subs.push(ns);
      app.project.openSequence(plan.seqId);
      seq = toolSeq(plan.seqId);
    }
    try { if (oldIn !== null) { seq.setInPoint(oldIn); seq.setOutPoint(oldOut); } } catch (e2) {}
    if (!subs.length) return "ERR|Fragman sequence'i olusturulamadi.";
    v1 = seq.videoTracks[0];
    var at = 0, n0;
    for (i = 0; i < subs.length; i++) {
      n0 = v1.clips.numItems;
      var tt = new Time(); tt.seconds = at;
      v1.insertClip(subs[i].projectItem, tt.ticks);
      if (v1.clips.numItems <= n0) return "ERR|Fragman timeline'a eklenemedi.";
      var c = v1.clips[i];
      at = c.end.seconds;
    }
    var d = at;
    // insert'in kaydirmadigi track'ler (klip sayisi degismeyenler) toplam sure kadar kayar; isaretleri insert kendisi kaydirir
    tracks = teaserTracks(seq);
    var moved = 0, sh = new Time();
    sh.seconds = d;
    for (t = 0; t < tracks.length; t++) {
      var cl = tracks[t].clips;
      if (cl.numItems === 0 || cl.numItems !== counts[t]) continue;
      for (i = cl.numItems - 1; i >= 0; i--) { try { cl[i].move(sh); moved++; } catch (e4) {} }
    }
    var flash = 0;
    if (plan.flash) {
      try {
        app.enableQE();
        var tr = qeTransition(false, plan.flashNames), qt = qe.project.getActiveSequence().getVideoTrackAt(0), tol = 1 / plan.fps;
        for (i = 0; tr && i < qt.numItems; i++) {
          var it = qt.getItemAt(i), st = -1;
          try { st = it.start.secs; } catch (e7) {}
          if (Math.abs(st - d) < tol / 2) { if (it.addTransition(tr, true, tcFrames(plan.flashFrames, plan.fps)) !== false) flash = 1; break; }
        }
      } catch (e8) {}
    }
    return "OK|" + d + "|" + moved + "|" + subs.length + "|" + flash;
  } catch (e) { return "ERR|" + e.toString(); }
}

// ---------- kutuphaneden oynatma kafasina ----------
function libBin() {
  var root = app.project.rootItem, i, name = "Coliez Kutuphane";
  for (i = 0; i < root.children.numItems; i++) {
    if (root.children[i].type === ProjectItemType.BIN && root.children[i].name === name) return root.children[i];
  }
  return root.createBin(name);
}
function subBin(parent, name) {
  var i;
  for (i = 0; i < parent.children.numItems; i++) {
    if (parent.children[i].type === ProjectItemType.BIN && parent.children[i].name === name) return parent.children[i];
  }
  return parent.createBin(name);
}
// Iptal / hata: bir isin yerlestirdigi klipleri (medya yolu dir altinda) tum track'lerden siler ve isin alt klasorunu
// (bin) projeden kaldirir; sequence isten onceki haline doner. plan: {seqId, dir, bin?}. Donus OK|silinen
function toolRemovePlaced(plan) {
  try {
    var seq = toolSeq(plan.seqId), dir = String(plan.dir).replace(/\\/g, "/").toLowerCase(), n = 0, g, t, j;
    if (dir.length < 4) return "ERR|Klasor gecersiz.";
    if (dir.charAt(dir.length - 1) !== "/") dir += "/";
    var all = [seq.videoTracks, seq.audioTracks];
    for (g = 0; g < 2; g++) {
      for (t = 0; t < all[g].numTracks; t++) {
        var cl = all[g][t].clips;
        for (j = cl.numItems - 1; j >= 0; j--) {
          var mp = "";
          try { mp = cl[j].projectItem ? String(cl[j].projectItem.getMediaPath()).replace(/\\/g, "/").toLowerCase() : ""; } catch (e0) {}
          if (mp && mp.indexOf(dir) === 0) { try { cl[j].remove(false, true); n++; } catch (e1) {} }
        }
      }
    }
    if (plan.bin) {
      var lib = libBin(), i;
      for (i = lib.children.numItems - 1; i >= 0; i--) {
        var c = lib.children[i];
        if (c.type === ProjectItemType.BIN && c.name === plan.bin) { try { c.deleteBin(); } catch (e2) {} }
      }
    }
    return "OK|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}
// plan: {seqId, path, kind: "audio" | "video", dur, at?, bin?}. bin: kutuphanede bu isin alt klasoru (iptalde toplu silinir). at verilmezse oynatma kafasinda bos bir track'e koyar (yoksa yeni track ekler)
function toolPlace(plan) {
  try {
    var seq = toolSeq(plan.seqId);
    var f = new File(plan.path);
    if (!f.exists) return "ERR|Dosya bulunamadi.";
    var bin = plan.bin ? subBin(libBin(), plan.bin) : libBin(), item = findItemByPath(bin, plan.path, 0);
    if (!item) { app.project.importFiles([plan.path], true, bin, false); item = findItemByPath(bin, plan.path, 0); }
    if (!item) return "ERR|Dosya projeye aktarilamadi.";
    var ph = (typeof plan.at === "number") ? plan.at : Number(seq.getPlayerPosition().seconds), rng = [[ph, ph + Math.max(0.5, plan.dur || 3)]];
    var tracks = plan.kind === "audio" ? seq.audioTracks : seq.videoTracks, t, pick = -1;
    for (t = (plan.kind === "audio" ? 0 : 1); t < tracks.numTracks; t++) {
      if (!isLocked(tracks[t]) && trackFree(tracks[t], rng)) { pick = t; break; }
    }
    if (pick < 0) {
      var before = tracks.numTracks;
      try {
        app.enableQE();
        var qs = qe.project.getActiveSequence();
        if (plan.kind === "audio") qs.addTracks(0, seq.videoTracks.numTracks, 1, 1, before, 0, 0);
        else qs.addTracks(1, before, 0);
      } catch (e1) {}
      tracks = plan.kind === "audio" ? seq.audioTracks : seq.videoTracks;
      if (tracks.numTracks > before) pick = tracks.numTracks - 1;
    }
    if (pick < 0) return "ERR|Bos track bulunamadi.";
    var had = tracks[pick].clips.numItems;
    tracks[pick].overwriteClip(item, ticksOf(ph));
    if (tracks[pick].clips.numItems <= had) return "ERR|Klip timeline'a yerlesmedi.";
    return "OK|" + (plan.kind === "audio" ? "A" : "V") + (pick + 1);
  } catch (e) { return "ERR|" + e.toString(); }
}

// plan: {seqId, a, b, db, skip}. [a,b] icindeki ses kliplerinin duzeyini db kadar kisar (anlatim altinda oyun sesi).
// skip: bu dosyanin klipleri (anlatimin kendisi) kisilmaz. Anahtar kareli kliplere dokunmaz.
function toolDuck(plan) {
  try {
    var seq = toolSeq(plan.seqId), t, i, n = 0, f = Math.pow(10, plan.db / 20), tol = 0.05;
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
      var tr = seq.audioTracks[t];
      if (isLocked(tr)) continue;
      for (i = 0; i < tr.clips.numItems; i++) {
        var c = tr.clips[i], mp = "";
        if (c.start.seconds < plan.a - tol || c.end.seconds > plan.b + tol) continue;
        try { mp = c.projectItem ? String(c.projectItem.getMediaPath()) : ""; } catch (e0) {}
        if (plan.skip && mp && String(mp).replace(/\\/g, "/").toLowerCase() === String(plan.skip).replace(/\\/g, "/").toLowerCase()) continue;
        var p = levelParam(c);
        if (!p || p.isTimeVarying()) continue;
        p.setValue(p.getValue() * f, 1);
        n++;
      }
    }
    return "OK|" + n;
  } catch (e) { return "ERR|" + e.toString(); }
}

// Video track'indeki kliplerin listesi (kamera / zoom on izleme icin). Donus JSON
function toolTrackClips(kind, ti) {
  try {
    var seq = toolSeq(null), tracks = kind === "v" ? seq.videoTracks : seq.audioTracks;
    if (ti < 0 || ti >= tracks.numTracks) return '{"error":"Track yok."}';
    var cl = tracks[ti].clips, i, out = [];
    for (i = 0; i < cl.numItems; i++) {
      var mp = "";
      try { mp = cl[i].projectItem ? cl[i].projectItem.getMediaPath() : ""; } catch (e0) {}
      out.push('{"media":"' + esc(mp) + '","start":' + cl[i].start.seconds + ',"end":' + cl[i].end.seconds +
        ',"inPoint":' + cl[i].inPoint.seconds + ',"outPoint":' + cl[i].outPoint.seconds + '}');
    }
    return '{"clips":[' + out.join(",") + ']}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// Hepsini yap oncesi: bu sequence daha once islenmis mi (kesilmis / sansurlu / fragmanli)? Donus JSON
function toolWorkInfo() {
  try {
    var seq = app.project.activeSequence, i, marks = 0, teaser = false;
    if (!seq) return '{"error":"Aktif sequence yok."}';
    var ms = seq.markers, m = ms.getFirstMarker();
    while (m) { if (/^Sansur/.test(String(m.name))) marks++; m = ms.getNextMarker(m); }
    var v1 = seq.videoTracks[0];
    if (v1 && v1.clips.numItems > 0) {
      var c0 = v1.clips[0];
      var mp0 = "";
      try { mp0 = c0.projectItem ? c0.projectItem.getMediaPath() : ""; } catch (eM) { mp0 = ""; }
      if (!mp0 && c0.start.seconds < 0.05 && /Fragman/.test(String(c0.name))) teaser = true;
    }
    // timeline altyazisi zaten var mi: vurgulu altyazi katmani (altyazi_vurgulu_*.mov, fragman altyazisi haric) ya da altyazi track'i
    var subs = false, t, j;
    for (t = 0; t < seq.videoTracks.numTracks && !subs; t++) {
      var vc = seq.videoTracks[t].clips;
      for (j = 0; j < vc.numItems; j++) {
        var mp = "";
        try { mp = vc[j].projectItem ? String(vc[j].projectItem.getMediaPath()) : ""; } catch (eV) {}
        if (/altyazi_vurgulu_\d{8}_\d{6}\.mov$/i.test(mp)) { subs = true; break; }
      }
    }
    var caps = 0;
    try { if (seq.captionTracks) caps = seq.captionTracks.numTracks || 0; } catch (eC) {}
    return '{"name":"' + esc(seq.name) + '","seqId":"' + esc(seq.sequenceID) + '","censor":' + marks + ',"teaser":' + teaser + ',"cut":' + (/\(Coliez\)\s*$/.test(String(seq.name)) ? 'true' : 'false') +
      ',"subs":' + (subs ? 'true' : 'false') + ',"captions":' + caps + '}';
  } catch (e) { return '{"error":"' + esc(e.toString()) + '"}'; }
}

// plan: {seqId, ranges:[[a,b]...], db, fade, skip:[yol...]}. Her araliktaki ses kliplerinin duzeyini anahtar kareyle db kadar kisar
// (tam anlatim: anlatim surerken oyun sesi hafif kisik, anlatim bitince eski duzeyine doner). Klip araligin bir kismindaysa
// yalnizca o kisim kisilir. skip: anlatim dosyalari kisilmaz. Donus OK|kisilan_parca
function duckByKeys(clip, a, b, fade, f) {
  var p = levelParam(clip);
  if (!p) return false;
  var st = clip.start.seconds, en = clip.end.seconds, ip = clip.inPoint.seconds;
  var A = Math.max(a, st), B = Math.min(b, en);
  if (B - A < 0.05) return false;
  var lo = ip, hi = ip + (en - st), mA = ip + (A - st), mB = ip + (B - st);
  var v0 = 0.17782794;
  if (!p.isTimeVarying()) {
    try { v0 = p.getValue(); } catch (e0) {}
    p.setTimeVarying(true);
    p.addKey(mkTime(lo)); p.setValueAtKey(mkTime(lo), v0, 0);
  } else {
    try { v0 = p.getValueAtTime(mkTime(Math.max(lo, mA - fade))); } catch (e1) {}
  }
  var keys = [[Math.max(lo, mA - fade), v0], [mA, v0 * f], [mB, v0 * f], [Math.min(hi, mB + fade), v0]], k;
  for (k = 0; k < keys.length; k++) {
    if (k === 0 && keys[0][0] >= mA - 0.001) continue;
    if (k === 3 && keys[3][0] <= mB + 0.001) continue;
    p.addKey(mkTime(keys[k][0]));
    p.setValueAtKey(mkTime(keys[k][0]), keys[k][1], k === 3 ? 1 : 0);
  }
  return true;
}
function toolDuckRanges(plan) {
  try {
    var seq = toolSeq(plan.seqId), t, i, r, n = 0, errs = 0, f = Math.pow(10, plan.db / 20), fade = plan.fade || 0.3;
    var skip = {};
    for (i = 0; i < (plan.skip || []).length; i++) skip[String(plan.skip[i]).replace(/\\/g, "/").toLowerCase()] = 1;
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
      var tr = seq.audioTracks[t];
      if (isLocked(tr)) continue;
      for (i = 0; i < tr.clips.numItems; i++) {
        var c = tr.clips[i], mp = "";
        try { mp = c.projectItem ? String(c.projectItem.getMediaPath()).replace(/\\/g, "/").toLowerCase() : ""; } catch (e0) {}
        if (mp && skip[mp]) continue;
        for (r = 0; r < plan.ranges.length; r++) {
          if (c.end.seconds <= plan.ranges[r][0] || c.start.seconds >= plan.ranges[r][1]) continue;
          try { if (duckByKeys(c, plan.ranges[r][0], plan.ranges[r][1], fade, f)) n++; } catch (e1) { errs++; }
        }
      }
    }
    return "OK|" + n + "|" + errs;
  } catch (e) { return "ERR|" + e.toString(); }
}
