const test = require('node:test');
const assert = require('node:assert');
const M = require('../js/music.js');

const SR = 8000;
// sakin: yumusak, surekli ton; hareketli: yuksek, sik vuruslu gurultu
function calmTrack(sec) {
  const a = new Int16Array(sec * SR);
  for (let i = 0; i < a.length; i++) a[i] = Math.round(2500 * Math.sin((2 * Math.PI * 220 * i) / SR));
  return a;
}
function actionTrack(sec) {
  const a = new Int16Array(sec * SR);
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  for (let i = 0; i < a.length; i++) {
    const beat = (i % (SR / 4)) < SR / 20 ? 1 : 0.25; // saniyede 4 vurus
    a[i] = Math.round(20000 * beat * rnd());
  }
  return a;
}

test('music: an energetic track measures louder, busier and brighter than a calm one', () => {
  const c = M.trackFeatures(calmTrack(30), SR), x = M.trackFeatures(actionTrack(30), SR);
  assert.ok(x.db > c.db, 'louder');
  assert.ok(x.onset > c.onset, 'more beats');
  assert.ok(x.bright > c.bright, 'brighter');
  const en = M.energyRanks([c, x]);
  assert.ok(en[1] > en[0]);
});

test('music: exciting clips get energetic tracks, calm clips calm ones, no repeats in a batch', () => {
  const tracks = [{ energy: 0 }, { energy: 0.5 }, { energy: 1 }];
  assert.deepEqual(M.pickTracks([0.9, 0.1, 0.5], tracks), [2, 0, 1]);
  const many = M.pickTracks([0.9, 0.9, 0.9, 0.9], tracks);
  assert.equal(new Set(many.slice(0, 3)).size, 3);
  assert.deepEqual(M.pickTracks([0.5], []), [-1]);
});

test('music: clip excitement grows with energy, reactions and hits', () => {
  const calm = M.clipExcitement({ energy: 2, react: 1 }, 0, 30);
  const hot = M.clipExcitement({ energy: 18, react: 16 }, 6, 30);
  assert.ok(hot > 0.7 && calm < 0.2);
});

test('music: track loudness is evened out within limits', () => {
  assert.ok(Math.abs(M.musicGain(0.15, -16) - 0.15) < 1e-9);
  assert.ok(M.musicGain(0.15, -8) < 0.15);
  assert.ok(M.musicGain(0.15, -60) <= 0.15 * 2.5 + 1e-9);
});

test('music: action clips start at the busiest part, never past the end', () => {
  const t = { dur: 120, peakAt: 60, calmAt: 5 };
  assert.equal(M.startAt(t, 0.8, 30), 60);
  assert.equal(M.startAt(t, 0.2, 30), 5);
  assert.equal(M.startAt({ dur: 70, peakAt: 60, calmAt: 0 }, 0.9, 30), 39);
});
