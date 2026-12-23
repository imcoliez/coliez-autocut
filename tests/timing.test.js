'use strict';
// Zamanlarin kaymamasi: gec baslayan / ortasi eksik ses, kopya klipler, klip sinirini asan kesim, hizli modda sansur
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { spawnSync } = require('child_process');
const D = require('../js/dsp.js'), S = require('../js/speech.js');
const MAIN = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8').replace(/\r\n/g, '\n');

function ffmpeg() {
  try {
    const p = fs.readFileSync(path.join(process.env.LOCALAPPDATA || '', 'ColiezAutoCut', 'runtime', 'ffmpeg.txt'), 'utf8').replace(/^\uFEFF/, '').trim();
    return fs.existsSync(p) ? p : '';
  } catch (e) { return ''; }
}
const FF = ffmpeg();

test('audioArgs: late and interrupted audio keeps its own time, tiny start times are accepted', { skip: !FF }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-Çığ #1 '));
  const run = (args) => { const r = spawnSync(FF, ['-y', '-v', 'error', ...args], { maxBuffer: 1 << 28, windowsHide: true }); assert.strictEqual(r.status, 0, String(r.stderr)); return r.stdout; };
  const beeps = (file, lo, dur) => {
    const b = run([...D.audioArgs(file, 1, 16000, lo, dur), '-f', 's16le', '-']);
    const x = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), on = [];
    for (let i = 0, last = false; i + 160 <= x.length; i += 160) {
      let e = 0; for (let j = i; j < i + 160; j++) e += x[j] * x[j];
      const loud = Math.sqrt(e / 160) > 1000;
      if (loud && !last) on.push(i / 16000);
      last = loud;
    }
    return on;
  };
  const near = (a, b) => { assert.strictEqual(a.length, b.length, String(a)); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.03, `${a} != ${b}`)); };
  try {
    const f = (n) => path.join(dir, n);
    run(['-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*440*t)*(between(t,5,5.5)+between(t,12,12.5))':s=48000:d=15", '-f', 'lavfi', '-i', 'color=s=64x64:r=10:d=15', '-map', '1', '-map', '0', '-c:v', 'mpeg4', '-c:a', 'aac', f('a.mp4')]);
    for (const ext of ['mp4', 'mkv']) {
      run(['-i', f('a.mp4'), '-itsoffset', '2', '-i', f('a.mp4'), '-map', '0:v', '-map', '1:a', '-c', 'copy', f('late.' + ext)]);
      run(['-i', f('a.mp4'), '-c', 'copy', '-bsf:a', "noise=drop='between(pts*tb,7,10)'", f('gap.' + ext)]);
      near(beeps(f('late.' + ext)), [7, 14]);
      near(beeps(f('late.' + ext), 1, 8), [6]);
      near(beeps(f('gap.' + ext)), [5, 12]);
    }
    near(beeps(f('a.mp4')), [5, 12]);
    near(beeps(f('a.mp4'), 4e-12, 8), [5]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const piece = (mStart, mEnd, tStart) => ({ key: 'k', mStart, mEnd, tStart });
const at = (ps, s, e) => D.mapSubtitles([{ s, e, text: 'a' }], ps, 0.02).map((x) => [+x.s.toFixed(2), +x.e.toFixed(2)]);
test('mapSubtitles: a short copy from the start of the recording does not hide the rest of the words', () => {
  assert.deepStrictEqual(at([piece(100, 110, 0), piece(0, 3600, 10)], 2000, 2000.4), [[2010, 2010.4]]);
});
test('mapSubtitles: a word split between two distant places does not cover everything between them', () => {
  assert.deepStrictEqual(at([piece(0, 11.2, 0), piece(11.2, 20, 500)], 11, 11.4), [[11, 11.2], [500, 500.2]]);
  assert.deepStrictEqual(at([piece(0, 11.1, 0), piece(11.3, 20, 11.3)], 11, 11.4), [[11, 11.4]]); // bosluk birakan kesim
});
test('parseProbe: 7.1, 4.0 and quad channel counts', () => {
  const ch = (l) => D.parseProbe(`  Stream #0:1: Audio: aac (LC), 48000 Hz, ${l}, fltp, 320 kb/s`).audio[0].channels;
  assert.deepStrictEqual(['7.1', '4.0', 'quad', '5.1(side)', '2.1', 'stereo', 'mono', '3 channels'].map(ch), [8, 4, 4, 6, 3, 2, 1, 3]);
});

test('refineCurses: a curse that is on the timeline twice is censored at both places', async () => {
  const body = MAIN.match(/ {2}const REFINE_PAD[\s\S]*?\n {2}async function refineCurses[\s\S]*?\n {2}\}\n/)[0];
  const el = { textContent: '', value: 'tr' };
  const sb = {
    fs, os, path, D, S, cancel: false, $: () => el, M: {}, T: (x) => x, log() {}, renderModal() {}, detectEngine: async () => ({ kind: 'fw' }),
    extractWav: async () => {}, curseRules: () => S.parseRules('sik*'), speechOf: () => null,
    runFw: async (_e, args) => { const list = JSON.parse(fs.readFileSync(args[1], 'utf8')); fs.writeFileSync(args[2], JSON.stringify({ windows: list.map((w) => ({ lo: w.lo, words: [{ s: 11, e: 11.4, w: 'siktir', p: 0.9 }] })) })); return { text: '' }; }
  };
  vm.createContext(sb);
  vm.runInContext(body + '\nthis.run = refineCurses;', sb);
  const word = (s) => ({ s, e: s + 0.4, ms: 11, me: 11.4, text: 'siktir', p: 0.9, key: 'k', media: 'm', stream: 1 });
  const r = await sb.run([word(1), word(21)], [piece(10, 20, 0), piece(0, 60, 10)], '');
  assert.deepStrictEqual(Array.from(r, (w) => [+w.s.toFixed(2), w.confirmed]), [[1, true], [21, true]]);
});
test('checked transcript keeps the parts that could not be listened to', () => {
  const saved = MAIN.match(/fs\.writeFileSync\(cf, JSON\.stringify\(\{.*?\}\)\)/g);
  assert.strictEqual(saved.length, 2);
  for (const s of saved) assert.match(s, /unheard:/);
});

// ---------- jsx ----------
function host(extra) {
  const sb = Object.assign({ app: {}, qe: {}, $: {}, Time: function () {} }, extra);
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../jsx/host.jsx'), 'utf8'), sb);
  return sb;
}
const sec = (v) => ({ seconds: v });
const clip = (s, e, o) => Object.assign({ start: sec(s), end: sec(e), inPoint: sec(s), outPoint: sec(e), projectItem: { nodeId: 'n', getMediaPath: () => 'C:\\v.mp4' } }, o);
const tracks = (...lists) => { const t = lists.map((l) => { l.numItems = l.length; return { clips: l, isLocked: () => false }; }); t.numTracks = t.length; return t; };

test('getClipsPage: reversed and speed-changed clips are skipped even when their length looks normal', () => {
  const list = [clip(0, 10), clip(10, 20, { isSpeedReversed: () => 1 }), clip(20, 30, { getSpeed: () => 2 }), clip(30, 40, { getSpeed: () => 1, isSpeedReversed: () => 0 })];
  const sb = host({ app: { project: { activeSequence: { sequenceID: 'x', timebase: 254016000000 / 25, audioTracks: tracks(list) } } } });
  const r = JSON.parse(sb.getClipsPage('trk', 0, 0, 100));
  assert.deepStrictEqual([r.clips.map((c) => c.start), r.skip.speed], [[0, 30], 2]);
});

// ripple silme butun track'leri silinen klibin boyu kadar kaydirir
function sequence(v, a, failAt) {
  const raw = [v, a].map((l) => l.map(([s, e]) => ({ start: sec(s), end: sec(e) })));
  let n = 0;
  raw.forEach((l) => l.forEach((c) => {
    c.remove = (ripple) => {
      if (++n === failAt) throw new Error('hata');
      l.splice(l.indexOf(c), 1);
      const d = c.end.seconds - c.start.seconds, from = c.start.seconds;
      if (ripple) for (const t of raw) for (const x of t) if (x.start.seconds >= from - 1e-6) { x.start = sec(x.start.seconds - d); x.end = sec(x.end.seconds - d); }
    };
  }));
  const tr = (l) => { const t = [{ isLocked: () => false, clips: new Proxy(l, { get: (o, k) => (k === 'numItems' ? o.length : o[k]) }) }]; t.numTracks = 1; return t; };
  const sb = host({ app: { enableQE() {}, project: { activeSequence: { sequenceID: 'x', videoTracks: tr(raw[0]), audioTracks: tr(raw[1]) } } }, qe: { project: { getActiveSequence: () => ({}) } } });
  sb.razorCtx = () => ({ restore() {} });
  return { run: () => String(sb.applyChunk({ seqId: 'x', fps: 25, cuts: [[8, 14]] })).split('|'), spans: () => raw.map((l) => l.map((c) => [c.start.seconds, c.end.seconds])) };
}
test('applyChunk: a silence that crosses from one clip into the next closes completely', () => {
  const split = [[0, 8], [8, 10], [10, 14], [14, 30]];
  for (const [v, a] of [[split, split], [[[0, 8], [8, 14], [14, 30]], split], [split, [[0, 8], [8, 11], [11, 14], [14, 30]]], [split, [[0, 8], [8, 14], [14, 30]]]]) {
    const q = sequence(v, a);
    assert.strictEqual(q.run()[0], 'OK');
    assert.deepStrictEqual(q.spans(), [[[0, 8], [8, 24]], [[0, 8], [8, 24]]]);
  }
});
test('applyChunk: an error after the right side has moved never leads to the same cut being tried again', () => {
  const split = [[0, 8], [8, 10], [10, 14], [14, 30]];
  assert.strictEqual(sequence(split, split, 3).run()[2], '0'); // henuz hicbir sey kaymadi: yeniden denenebilir
  assert.strictEqual(sequence(split, split, 4).run()[2], '1');
});

function censor(plan, lists) {
  const muted = [], ducks = [];
  const at2 = tracks(...lists);
  at2.forEach((t, i) => { t.overwriteClip = () => ducks.push(i); });
  const sb = host({ app: { project: { activeSequence: { sequenceID: 'x', audioTracks: at2, videoTracks: tracks([]) } } } });
  sb.muteByKeys = (c) => { muted.push(c.name); return true; };
  sb.importOnce = () => ({});
  const r = sb.censorChunk(Object.assign({ seqId: 'x', fps: 25, ranges: [[5, 6]], labels: [''], tracks: [], media: ['C:/v.mp4'], fade: 0.01, mute: true, mark: false, ducks: null, duckTrack: -1 }, plan));
  return { r: r.split('|'), muted, ducks };
}
test('censorChunk: without a track list (fast mode) the speech file is muted on every track, music is left alone', () => {
  const music = { name: 'music', projectItem: { getMediaPath: () => 'C:\\m.mp3' } };
  const x = censor({}, [[clip(0, 10, { name: 'L' })], [clip(0, 10, { name: 'R' })], [clip(0, 10, music)]]);
  assert.deepStrictEqual([x.r[0], x.r[1], x.r[4], x.muted], ['OK', '1', '0', ['L', 'R']]);
});
test('censorChunk: the censor sound never lands on a track that has music later in the video', () => {
  const lists = () => [[clip(0, 1000)], [clip(600, 700)], [clip(2000, 2100)]];
  const o = { tracks: [0], ducks: [{ path: 'd', dur: 0.3 }] };
  assert.strictEqual(censor(Object.assign({ duckRanges: [[5, 6], [650, 651]] }, o), lists()).r[5], '2');
});
