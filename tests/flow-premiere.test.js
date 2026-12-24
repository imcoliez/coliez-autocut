'use strict';
// "Hepsini yap" benzetimi icin sahte Premiere: gercek jsx/host.jsx ve jsx/tools.jsx bunun ustunde calisir.
// Bilerek huysuz: yeni sequence'ler listenin BASINA girer; kopya, alt sequence ve XML sonrasinda acik sequence degisir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const TICKS = 254016000000, JSX = path.join(__dirname, '../jsx');
const list = (arr, name) => Object.defineProperty(arr, name, { get() { return this.length; }, configurable: true });
class Time { constructor(s) { this.seconds = s || 0; } get secs() { return this.seconds; } get ticks() { return String(Math.round(this.seconds * TICKS)); } set ticks(v) { this.seconds = Number(v) / TICKS; } }
const near = (a, b) => Math.abs(a - b) < 1e-4;

class Prop {
  constructor(v) { this.v = v; this.keys = null; }
  copy() { const p = new Prop(this.v); p.keys = this.keys && this.keys.map((k) => k.slice()); return p; }
  areKeyframesSupported() { return true; } isTimeVarying() { return !!this.keys; } setTimeVarying(on) { this.keys = on ? this.keys || [] : null; }
  getValue() { return this.v; } setValue(v) { this.v = v; }
  at(t) { return (this.keys || []).find((k) => near(k[0], t.seconds)); }
  addKey(t) { if (!this.at(t)) { this.keys.push([t.seconds, this.getValueAtTime(t)]); this.keys.sort((a, b) => a[0] - b[0]); } }
  setValueAtKey(t, v) { const k = this.at(t); if (!k) throw new Error('anahtar kare yok'); k[1] = v; }
  setInterpolationTypeAtKey() {}
  removeKeyRange(a, b) { this.keys = this.keys.filter((k) => k[0] < a.seconds - 1e-6 || k[0] > b.seconds + 1e-6); }
  getValueAtTime(t) {
    const ks = this.keys || [], s = t.seconds;
    if (!ks.length) return this.v;
    const i = ks.findIndex((k) => k[0] >= s);
    if (i === 0) return ks[0][1]; if (i < 0) return ks[ks.length - 1][1];
    const [a, b] = [ks[i - 1], ks[i]];
    return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0] || 1);
  }
}

function makePremiere(o = {}) {
  let ids = 0;
  const w = { problems: [], calls: [], undo: 0, durOf: o.durOf || (() => 3), hasAudio: o.hasAudio || (() => true), onCall: null, seqs: [], active: null };
  const nid = () => 'n' + (++ids);
  class Item { constructor(name, media, seq) { this.name = name; this.media = media || ''; this.seq = seq || null; this.nodeId = nid(); this.type = 1; this.treePath = '\\Proje\\' + name; } getMediaPath() { return this.media; } isSequence() { return !!this.seq; } }
  class Bin { constructor(name, up) { this.name = name; this.type = 2; this.nodeId = nid(); this.up = up; this.children = list([], 'numItems'); this.treePath = (up ? up.treePath + '\\' : '\\') + name; }
    createBin(n) { const b = new Bin(n, this); this.children.push(b); return b; } add(it) { it.treePath = this.treePath + '\\' + it.name; this.children.push(it); return it; } }
  class Clip {
    constructor(track, item, s, e, inn) { Object.assign(this, { track, item, s, e, i: inn, name: item ? item.name : 'yazı', nodeId: nid(), disabled: false, trs: [] });
      const v = track.kind === 'v'; this.comps = v ? [['AE.ADBE Opacity', [new Prop(100)]], ['AE.ADBE Motion', [new Prop([0.5, 0.5]), new Prop(100)]]] : [['AE.ADBE Audio Volume', [new Prop(false), new Prop(0.17782794)]]]; }
    copyTo(track, s, e, i) { const c = new Clip(track, this.item, s, e, i); c.name = this.name; c.disabled = this.disabled; c.comps = this.comps.map(([n, p]) => [n, p.map((x) => x.copy())]); c.trs = this.trs.map((x) => x.slice()); return c; }
    get projectItem() { return this.item; }
    get start() { return new Time(this.s); } get end() { return new Time(this.e); } get inPoint() { return new Time(this.i); } get outPoint() { return new Time(this.i + this.e - this.s); }
    get components() { return list(this.comps.map(([matchName, p]) => ({ matchName, properties: list(p, 'numItems') })), 'numItems'); }
    getSpeed() { return 1; } isSpeedReversed() { return 0; }
    move(t) { this.s += t.seconds; this.e += t.seconds; }
    remove(ripple) {
      const q = this.track.seq, d = this.e - this.s, end = this.e;
      this.track.clips.splice(this.track.clips.indexOf(this), 1);
      if (ripple) for (const t of q.all()) if (!t.locked) for (const c of t.clips) if (c.s >= end - 1e-6) { c.s -= d; c.e -= d; }
      if (ripple) q.check();
    }
  }
  class Track {
    constructor(seq, kind, n) { Object.assign(this, { seq, kind, name: (kind === 'v' ? 'Video ' : 'Audio ') + n, clips: list([], 'numItems'), locked: false }); }
    isLocked() { return this.locked; } isMuted() { return false; }
    sort() { this.clips.sort((a, b) => a.s - b.s); }
    split(t) { const c = this.clips.find((x) => x.s < t - 1e-6 && x.e > t + 1e-6); if (!c) return; const b = c.copyTo(this, t, c.e, c.i + t - c.s); b.trs = c.trs.filter((x) => !x[1]); c.trs = c.trs.filter((x) => x[1]); c.e = t; this.clips.push(b); this.sort(); }
    put(item, at) {
      const d = item.seq ? item.seq.len() : w.durOf(item.media), hit = this.clips.filter((c) => c.s < at + d - 1e-6 && c.e > at + 1e-6);
      if (hit.length) w.problems.push(`${item.name} ${this.name} üstünde ${hit[0].name} klibini ezdi (${at.toFixed(2)})`);
      const c = new Clip(this, item, at, at + d, 0);
      this.clips.push(c); this.sort();
      return c;
    }
    overwriteClip(item, ticks) { this.seq.touched(); this.put(item, Number(ticks) / TICKS); }
    insertClip(item, ticks) {
      const at = Number(ticks) / TICKS, d = item.seq ? item.seq.len() : w.durOf(item.media), q = this.seq;
      q.touched();
      for (const t of [q.videoTracks[0], q.audioTracks[0]]) { if (!t) continue; t.split(at); t.clips.forEach((c) => { if (c.s >= at - 1e-6) { c.s += d; c.e += d; } }); t.put(item, at); }
      q.marks.forEach((m) => { if (m.s >= at - 1e-6) { m.s += d; if (m.e !== undefined) m.e += d; } });
    }
  }
  class Seq {
    constructor(name, fps, nv, na) {
      Object.assign(this, { name, fps, timebase: String(Math.round(TICKS / fps)), sequenceID: 'sid-' + nid(), frameSizeHorizontal: 1920, frameSizeVertical: 1080, audioSampleRate: 48000, videoTracks: list([], 'numTracks'), audioTracks: list([], 'numTracks'), captionTracks: list([], 'numTracks'), marks: [], sel: null, inn: -400000, out: -400000, ph: 0, set: { videoDisplayFormat: 104 }, writes: 0 });
      for (let i = 0; i < nv; i++) this.videoTracks.push(new Track(this, 'v', i + 1));
      for (let i = 0; i < na; i++) this.audioTracks.push(new Track(this, 'a', i + 1));
      this.projectItem = new Item(name, '', this);
      const me = this, wrap = (m) => m && { get start() { return new Time(m.s); }, get name() { return m.name || ''; }, set name(v) { m.name = v; }, set end(v) { m.e = v && v.seconds !== undefined ? v.seconds : v; }, setColorByIndex() {}, set comments(v) { m.note = v; }, m };
      this.markers = { createMarker(s) { me.touched(); const m = { s: +s }; me.marks.push(m); me.marks.sort((a, b) => a.s - b.s); return wrap(m); }, getFirstMarker: () => wrap(me.marks[0]), getNextMarker: (x) => wrap(me.marks[me.marks.indexOf(x.m) + 1]), get numMarkers() { return me.marks.length; } };
    }
    touched() { this.writes++; if (w.active !== this) w.problems.push(`${this.name} açık değilken değiştirildi`); }
    all() { return [...this.videoTracks, ...this.audioTracks]; }
    len() { return Math.max(0, ...this.all().flatMap((t) => t.clips.map((c) => c.e))); }
    get end() { return String(Math.round(this.len() * TICKS)); }
    check() { for (const t of this.all()) for (let i = 1; i < t.clips.length; i++) if (t.clips[i].s < t.clips[i - 1].e - 1e-3) { w.problems.push(`${this.name} ${t.name}: klipler üst üste (${t.clips[i].s.toFixed(2)})`); return; } }
    getSelection() { return (this.sel || []).filter((c) => c.track.clips.includes(c)); }
    getSettings() { return Object.assign({}, this.set); } setSettings(s) { this.set = Object.assign({}, s); }
    getPlayerPosition() { return new Time(this.ph); } setPlayerPosition(t) { this.ph = Number(t) / TICKS; }
    setInPoint(s) { this.inn = s; } setOutPoint(s) { this.out = s; } getInPointAsTime() { return new Time(this.inn); } getOutPointAsTime() { return new Time(this.out); }
    createCaptionTrack(item) { this.touched(); this.captionTracks.push({ name: item.name }); }
    overwriteClip(item, ticks, v, a) { this.touched(); this.videoTracks[v].put(item, Number(ticks) / TICKS); if (w.hasAudio(item.media)) this.audioTracks[a].put(item, Number(ticks) / TICKS); }
    slice(name, a, b) {
      const q = new Seq(name, this.fps, this.videoTracks.length, this.audioTracks.length);
      this.all().forEach((t, k) => t.clips.forEach((c) => { const s = Math.max(a, c.s), e = Math.min(b, c.e); if (e - s > 1e-4) q.all()[k].clips.push(c.copyTo(q.all()[k], s - a, e - a, c.i + s - c.s)); }));
      return q;
    }
    clone() { const q = this.slice(this.name + ' Copy', 0, Infinity); q.marks = this.marks.map((m) => Object.assign({}, m)); this.captionTracks.forEach((c) => q.captionTracks.push(c)); return w.add(q); }
    createSubsequence() { return w.add(this.slice(this.name + ' Alt', this.inn, this.out)); }
  }
  w.add = (q) => { w.seqs.unshift(q); w.active = q; root.add(q.projectItem); return q; };
  // Icerik fotografi: iki an arasinda sequence'e dokunuldu mu
  w.photo = (q) => JSON.stringify({ n: q.name, m: q.marks, c: q.captionTracks.length, t: q.all().map((t) => t.clips.map((c) => [c.name, +c.s.toFixed(4), +c.e.toFixed(4), +c.i.toFixed(4), c.disabled, c.trs, c.comps.map((x) => x[1].map((p) => [p.v, p.keys]))])) });
  const root = new Bin('Proje', null);
  w.root = root;
  w.newSeq = (name, media, opt = {}) => {
    const q = new Seq(name, opt.fps || 30, opt.v || 2, opt.a || 2);
    let at = 0;
    for (const m of [].concat(media)) {
      const it = root.add(new Item(path.win32.basename(m), m)), d = Math.round(w.durOf(m) * q.fps) / q.fps;
      for (const t of [q.videoTracks[0], q.audioTracks[0]]) t.clips.push(new Clip(t, it, at, at + d, 0));
      at += d;
    }
    return w.add(q);
  };
  function importXml(p) {
    const x = fs.readFileSync(p, 'utf8'), un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'), files = {};
    const fps = +x.match(/<timebase>(\d+)</)[1] * (/<ntsc>TRUE/.test(x) ? 1000 / 1001 : 1), name = un(x.match(/<sequence[^>]*><name>([^<]*)</)[1]);
    const [vx, ax] = [x.slice(x.indexOf('<media><video>'), x.indexOf('</video><audio><numOutput')), x.slice(x.indexOf('<audio><numOutput'))], cut = (s) => (s.match(/<track(?: [^>]*)?>[\s\S]*?<\/track>/g) || []);
    const v = cut(vx), a = cut(ax), q = new Seq(name, fps, v.length, a.length);
    v.concat(a).forEach((tx, k) => { for (const c of tx.match(/<clipitem [\s\S]*?<\/clipitem>/g) || []) {
      const id = c.match(/<file id="([^"]+)"/)[1], u = c.match(/<pathurl>([^<]*)</), g = (n) => +c.match(new RegExp(`<${n}>(\\d+)</${n}>`))[1];
      if (u) { const m = decodeURIComponent(un(u[1]).replace('file://localhost/', '')).replace(/\//g, '\\'); files[id] = root.add(new Item(path.win32.basename(m), m)); }
      q.all()[k].clips.push(new Clip(q.all()[k], files[id], g('start') / fps, g('end') / fps, g('in') / fps));
    } });
    w.add(q);
    if (w.seqs[1]) w.active = w.seqs[1];   // icerik geldi ama baska sequence acik kaldi
  }
  const other = () => w.active, project = { rootItem: root, name: 'Proje', importFiles(files, quiet, bin) { files.forEach((f) => { if (o.failImport && o.failImport(f)) throw new Error('içe aktarma hatası'); if (/\.xml$/i.test(f)) importXml(f); else (bin || root).add(new Item(path.win32.basename(f), f)); }); return true; },
    get sequences() { return list(w.seqs.slice(), 'numSequences'); }, get activeSequence() { return other(); }, set activeSequence(q) { w.active = q; }, openSequence(id) { const q = w.seqs.find((x) => x.sequenceID === id); if (q) w.active = q; return !!q; }, save() {} };
  const tcSec = (s, fps) => { const p = s.split(/[:;]/).map(Number), n = Math.round(fps); return ((p[0] * 3600 + p[1] * 60 + p[2]) * n + p[3]) / fps; };
  const qeTrack = (t) => ({ razor(s) { t.seq.touched(); t.split(tcSec(s, t.seq.fps)); }, get numItems() { return t.clips.length; }, getItemAt(n) { const c = t.clips[n]; return { start: new Time(c.s), addTransition(tr, atStart, dur) { t.seq.touched(); c.trs.push([tr.name, atStart, dur]); return true; } }; } });
  const qe = { project: { getActiveSequence() { const q = w.active; return { getVideoTrackAt: (i) => qeTrack(q.videoTracks[i]), getAudioTrackAt: (i) => qeTrack(q.audioTracks[i]),
    addTracks(nv, atV, na) { q.touched(); for (let i = 0; i < nv; i++) q.videoTracks.push(new Track(q, 'v', q.videoTracks.length + 1)); for (let i = 0; i < (na || 0); i++) q.audioTracks.push(new Track(q, 'a', q.audioTracks.length + 1)); } }; },
    getVideoTransitionByName: (n) => ({ name: /^Dip to/.test(n) ? n : '' }), getAudioTransitionByName: (n) => ({ name: n === 'Constant Power' ? n : '' }), getVideoTransitionList: () => [], getAudioTransitionList: () => [] } };
  class File { constructor(p) { this.p = p; } get exists() { return fs.existsSync(this.p); } execute() {} }
  const ctx = vm.createContext({ app: { version: '25.0', project, enableQE() {} }, qe, Time, File, Folder: File, ProjectItemType: { BIN: 2, CLIP: 1 }, $: { sleep() {}, evalFile: (f) => { vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f }); } } });
  for (const f of ['host.jsx', 'tools.jsx']) vm.runInContext(fs.readFileSync(path.join(JSX, f), 'utf8'), ctx, { filename: f });
  w.eval = (code) => {
    w.calls.push(code);
    if (w.onCall) w.onCall(code);
    const bad = o.failCall && o.failCall(code);
    if (bad) return bad;
    try { return String(vm.runInContext(code, ctx)); } catch (e) { w.problems.push(`jsx: ${e.message} · ${code.slice(0, 80)}`); return 'EvalScript error.'; }
  };
  // Medyanin m anindaki ses, sequence'te (fragman disinda) nerede duyuluyor
  w.whereIs = (q, media, m) => { const c = q.audioTracks[0].clips.find((x) => x.item && x.item.media === media && m >= x.i - 1e-6 && m < x.i + x.e - x.s); return c ? { t: c.s + m - c.i, clip: c } : null; };
  return w;
}
module.exports = { makePremiere };

if (require.main === module) {
  test('fake Premiere: real host.jsx cuts in place and ripples every track', () => {
    const w = makePremiere({ durOf: () => 20 }), q = w.newSeq('Video', 'C:\\a.mp4');
    assert.match(w.eval(`applyChunk({"seqId":"${q.sequenceID}","fps":30,"cuts":[[2,4],[10,11]]})`), /^OK\|4\|/);
    assert.strictEqual(+q.len().toFixed(3), 17);
    assert.strictEqual(+w.whereIs(q, 'C:\\a.mp4', 12).t.toFixed(3), 9);
    assert.deepStrictEqual(w.problems, []);
  });
}
