'use strict';
// Kesimin hicbir durumda konusma silmemesi: yarida hata, bolunemeyen track, kopya klip, soylenen "abone olmayi unutmayin"
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const D = require('../js/dsp.js'), S = require('../js/speech.js');

// Kucuk bir Premiere taklidi: tek kare tabani, ripple silme butun track'leri kaydirir
function premiere(tracks, opt = {}) {
  const list = (arr) => { arr.sort((a, b) => a.start.seconds - b.start.seconds); return new Proxy(arr, { get: (t, k) => (k === 'numItems' ? t.length : t[k]) }); };
  const raw = tracks.map((cs) => cs.map(([s, e]) => ({ start: { seconds: s }, end: { seconds: e }, src: s })));
  let removals = 0;
  const all = raw.map((arr) => ({ isLocked: () => false, get clips() { return list(arr); } }));
  raw.forEach((arr) => arr.forEach((c) => arm(arr, c)));
  function arm(arr, c) {
    c.remove = (ripple) => {
      if (opt.failAt === ++removals) throw new Error('Premiere | hata');
      arr.splice(arr.indexOf(c), 1);
      const d = c.end.seconds - c.start.seconds, at = c.start.seconds;
      if (ripple) for (const t of raw) for (const x of t) if (x.start.seconds >= at - 1e-6) { x.start = { seconds: x.start.seconds - d }; x.end = { seconds: x.end.seconds - d }; }
    };
  }
  const group = (ix) => { const g = ix.map((i) => all[i]); g.numTracks = ix.length; return g; };
  const seq = { sequenceID: 'x', videoTracks: group([0]), audioTracks: group([1]) };
  const sb = { app: { enableQE() {}, project: { activeSequence: seq } }, qe: { project: { getActiveSequence: () => ({ getVideoTrackAt: () => 0, getAudioTrackAt: () => 1 }) } }, $: {}, Time: function () {} };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../jsx/host.jsx'), 'utf8'), sb);
  sb.razorCtx = () => ({ restore() {} });
  sb.razorAt = (i, _t, pt, fps) => {
    if (opt.stuck === i) return 0;
    const arr = raw[i], c = arr.find((x) => x.start.seconds < pt - 1e-6 && x.end.seconds > pt + 1e-6);
    if (!c) return 0;
    const n = { start: { seconds: pt }, end: c.end, src: c.src + pt - c.start.seconds };
    c.end = { seconds: pt }; arr.push(n); arm(arr, n);
    return fps;
  };
  // hangi kaynak saniyeleri kaldi
  const left = (i) => { const o = []; for (const c of raw[i]) for (let k = 0; k < Math.round(c.end.seconds - c.start.seconds); k++) o.push(Math.round(c.src) + k); return o.sort((a, b) => a - b); };
  return { run: (cuts) => String(sb.applyChunk({ seqId: 'x', fps: 25, cuts })).split('|'), left };
}
const seconds = (...r) => { const o = []; for (const [a, b] of r) for (let i = a; i < b; i++) o.push(i); return o; };

test('applyChunk: all cuts are made', () => {
  const p = premiere([[[0, 100]], [[0, 100]]]), r = p.run([[10, 15], [30, 35]]);
  assert.strictEqual(r[0], 'OK');
  assert.deepStrictEqual(p.left(1), seconds([0, 10], [15, 30], [35, 100]));
});
test('applyChunk: after an error only the unfinished cuts are tried again, no speech is removed', () => {
  const p = premiere([[[0, 100]], [[0, 100]]], { failAt: 5 }), cuts = [[10, 15], [30, 35], [50, 55]];
  const r = p.run(cuts);
  assert.deepStrictEqual([r[0], r[2]], ['ERR', '2']);
  p.run(cuts.slice(0, cuts.length - r[2]));
  assert.deepStrictEqual(p.left(1), seconds([0, 10], [15, 30], [35, 50], [55, 100]));
  assert.deepStrictEqual(p.left(0), p.left(1));
});
test('applyChunk: a cut is left out when one track could not be split, picture and sound stay together', () => {
  const p = premiere([[[0, 100]], [[0, 100]]], { stuck: 0 }), r = p.run([[10, 15]]);
  assert.deepStrictEqual([r[0], r[6]], ['OK', '0']);
  assert.deepStrictEqual([p.left(0).length, p.left(1).length], [100, 100]);
});
test('mapSubtitles: a moment used twice gets its subtitle at both places, at its own length', () => {
  const piece = (mStart, mEnd, tStart) => ({ mStart, mEnd, tStart });
  const at = (ps) => D.mapSubtitles([{ s: 11, e: 11.4, text: 'a' }], ps, 0.02).map((x) => [+x.s.toFixed(2), +x.e.toFixed(2)]).sort((a, b) => a[0] - b[0]);
  assert.deepStrictEqual(at([piece(10, 13, 0), piece(0, 60, 3)]), [[1, 1.4], [14, 14.4]]);
  assert.deepStrictEqual(at([piece(10, 13, 0), piece(10, 60, 3)]), [[1, 1.4], [4, 4.4]]);
  assert.deepStrictEqual(at([piece(0, 11.2, 0), piece(11.3, 60, 11.2)]), [[11, 11.3]]);
});
test('flattenWords: a clearly heard "abone olmayi unutmayin" stays, an invented one goes', () => {
  const seg = (p) => [{ s: 0, e: 2, t: 'abone olmayı unutmayın arkadaşlar', words: ['abone', 'olmayı', 'unutmayın', 'arkadaşlar'].map((w, i) => ({ s: i / 2, e: i / 2 + 0.4, w, p })) }];
  assert.strictEqual(S.flattenWords(seg(0.98), 0, 'tr').length, 4);
  assert.strictEqual(S.flattenWords(seg(0.3), 0, 'tr').length, 0);
});
