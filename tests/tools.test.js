const test = require('node:test');
const assert = require('node:assert');
const X = require('../js/tools-core.js');

const L = (s, e, text) => ({ s, e, text });

test('chapters: first starts at 0, topics split where the vocabulary changes', () => {
  const lines = [];
  for (let i = 0; i < 40; i++) lines.push(L(i * 6, i * 6 + 5, 'ejderha kılıç ejderha savaş zırh'));
  for (let i = 40; i < 80; i++) lines.push(L(i * 6 + 3, i * 6 + 8, 'market alışveriş kasa ekmek süt'));
  const ch = X.chapters(lines, 490, 'az');
  assert.ok(ch.length >= 3);
  assert.strictEqual(ch[0].s, 0);
  assert.ok(ch.some((c) => Math.abs(c.s - 243) < 1), 'boundary at topic change');
  assert.match(X.chaptersText(ch).split('\n')[0], /^0:00 /);
  for (let i = 1; i < ch.length; i++) assert.ok(ch[i].s - ch[i - 1].s >= 10);
});

test('chapters: too short video gives none', () => {
  assert.deepStrictEqual(X.chapters([L(0, 5, 'merhaba'), L(6, 10, 'selam')], 20, 'normal'), []);
});

test('repeats: retake and false start are found, normal speech is not', () => {
  const lines = [
    L(0, 3, 'bugün sizlere yeni bir oyun göstereceğim'),
    L(4, 5, 'pardon bir daha'),
    L(6, 9, 'bugün sizlere yepyeni bir oyun göstereceğim'),
    L(10, 11, 'şimdi bu'),
    L(11.5, 14, 'şimdi bu kapıyı açıyoruz'),
    L(15, 18, 'içeride ne var bakalım')
  ];
  const r = X.repeats(lines);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].kind, 'tekrar'); assert.strictEqual(r[0].s, 0); assert.ok(r[0].e < 6 && r[0].e > 5.8);
  assert.strictEqual(r[1].kind, 'yarim'); assert.strictEqual(r[1].s, 10);
});

test('highlights: loud, hype-filled window scores highest', () => {
  const words = [];
  for (let t = 0; t < 300; t += 1) words.push({ s: t, e: t + 0.4, text: 'normal' });
  for (let t = 200; t < 230; t += 0.5) words.push({ s: t, e: t + 0.3, text: 'oha' });
  words.sort((a, b) => a.s - b.s);
  const h = X.highlights(words, 300, { len: 30, n: 3, loud: (a) => (a >= 190 && a <= 210 ? 1 : 0) });
  assert.ok(h.length >= 1);
  assert.ok(h[0].s >= 185 && h[0].s <= 215, 'best window covers the hype part: ' + h[0].s);
  assert.ok(h[0].score >= 90);
  for (let i = 1; i < h.length; i++) assert.ok(h[i].s >= h[0].e || h[i].e <= h[0].s, 'no overlap');
});

test('cameraPlan: louder speaker wins, short blips are ignored', () => {
  const step = 0.1, n = 200, a = [], b = [];
  for (let i = 0; i < n; i++) {
    const t = i * step;
    a.push(t < 10 ? -20 : -60);
    b.push(t < 10 ? -60 : -20);
  }
  for (let i = 30; i < 35; i++) { a[i] = -60; b[i] = -20; } // 0.5 sn karisma
  const p = X.cameraPlan([a, b], step, { minShot: 2 });
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[0].cam, 0); assert.strictEqual(p[1].cam, 1);
  assert.ok(Math.abs(p[1].s - 10) < 0.11);
});

test('parseSrt and spreadWords', () => {
  const s = X.parseSrt('1\r\n00:00:01,500 --> 00:00:03,000\r\nMerhaba <i>dünya</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,250\r\nİkinci\nsatır\r\n');
  assert.deepStrictEqual(s.map((x) => [x.s, x.e, x.text]), [[1.5, 3, 'Merhaba dünya'], [4, 5.25, 'İkinci satır']]);
  const w = X.spreadWords(s[0]);
  assert.strictEqual(w.length, 2);
  assert.strictEqual(w[0].s, 1.5);
  assert.ok(Math.abs(w[1].e - 3) < 1e-9);
});

test('fillFrame: 16:9 to 9:16 fills height, focus moves image within bounds', () => {
  const c = X.fillFrame(1920, 1080, 1080, 1920, 0.5);
  assert.ok(Math.abs(c.scaleMul - 1920 / 1080) < 1e-9);
  assert.strictEqual(c.posX, 0.5);
  const left = X.fillFrame(1920, 1080, 1080, 1920, 0);
  assert.ok(left.posX > 0.5);
  const imgW = (1920 * (1920 / 1080)) / 1080;
  assert.ok(left.posX - 0.5 <= (imgW - 1) / 2 + 1e-9);
});

test('zoomMoments respects spacing', () => {
  const lines = [L(0, 2, 'oha bu ne'), L(3, 5, 'oha yine'), L(15, 17, 'vay be!'), L(18, 20, 'normal konuşma')];
  const z = X.zoomMoments(lines, 10);
  assert.deepStrictEqual(z.map((m) => m.s), [0, 15]);
});

test('punchLine: skips profane lines, strips filler, prefers short hype lines', () => {
  const out = X.punchLine([
    { text: 'oğlum bu adam nereden çıktı şimdi tam ortada', bad: false },
    { text: 'lan oha yok artık!', bad: false },
    { text: 'çok kötü bir şey söyledim', bad: true }
  ], 18);
  assert.strictEqual(out, 'OHA YOK ARTIK!');
  assert.strictEqual(X.punchLine([{ text: 'tek', bad: false }], 18), null);
  assert.ok(X.isSlang('Lan,'));
  assert.ok(!X.isSlang('araba'));
  assert.strictEqual(X.trimWords('bir iki üç dört', 7), 'bir iki');
});

test('viralScore: lively moment scores high and says use it, dead moment is weak', () => {
  const hot = [];
  for (let i = 0; i < 90; i++) hot.push({ s: i * 0.3, e: i * 0.3 + 0.25, text: i % 6 === 0 ? 'oha!' : 'gel' });
  const a = X.viralScore({ words: hot, s: 0, e: 27, loud: () => 0.5, curse: () => false });
  assert.strictEqual(a.verdict, 'use');
  assert.ok(a.score >= 75 && a.score <= 100);
  assert.ok(a.good.some((g) => g.t === 'Güçlü başlangıç (ilk 3 sn)'));
  const dead = [{ s: 10, e: 10.5, text: 'evet' }, { s: 20, e: 20.4, text: 'tamam' }];
  const b = X.viralScore({ words: dead, s: 0, e: 30, loud: () => 0 });
  assert.strictEqual(b.verdict, 'weak');
  assert.ok(b.bad.some((x) => x.t === 'Sessiz boşluk var'));
  const c = X.viralScore({ words: hot, s: 0, e: 27, loud: () => 0.5, curse: (w) => w.text === 'oha!' });
  assert.ok(c.bad.some((x) => x.t === 'Küfür var: altyazıda maskele' && x.x === '15'));
});

test('overlayAss and shortsFilter build valid pieces', () => {
  assert.strictEqual(X.overlayAss({ w: 1080, h: 1920, dur: 10 }), null);
  const ass = X.overlayAss({ w: 1080, h: 1920, dur: 10, hook: 'A{B}', hookDur: 3, wm: '@kanal' });
  assert.match(ass, /Dialogue: 1,0:00:00\.00,0:00:03\.00,Hook,.*AB/);
  assert.match(ass, /Wm,,0,0,0,,@kanal/);
  assert.match(X.shortsFilter({ w: 1080, h: 1920, mode: 'black', zoom: 1, fx: 0.5, input: 'cv' }), /pad=1080:1920/);
  assert.match(X.shortsFilter({ w: 1080, h: 1920, mode: 'blur', zoom: 1, fx: 0.5, input: 'cv' }), /boxblur/);
  // once kirp, sonra olcekle (kaynaktan z kadar dar W/H pencere, sonra W x H)
  assert.match(X.shortsFilter({ w: 1080, h: 1920, mode: 'crop', zoom: 1.2, fx: 0, input: 'cv' }), /^\[cv\]crop=w='[^']*ih\/1\.2[^']*'.*,scale=1080:1920,setsar=1$/);
});

test('snapClip: starts at a sentence start, ends at sentence end and after loud tail', () => {
  // cumle 1: 0-3.9, sessizlik, cumle 2: 5-9.9 (kelimeler 0.5 sn arayla, 0.4 sn uzun), sessizlik, cumle 3: 11-14
  const W = [];
  for (let t = 0; t < 4; t += 0.5) W.push({ s: t, e: t + 0.4 });
  for (let t = 5; t < 10; t += 0.5) W.push({ s: t, e: t + 0.4 });
  for (let t = 11; t < 14; t += 0.5) W.push({ s: t, e: t + 0.4 });
  // 6.2 cumle 2'nin ortasi -> 5'e (cumle basi) cekilir; 8.2 -> cumle sonu 9.9'a uzar
  const r = X.snapClip(W, 6.2, 8.2, { pre: 0, post: 0 });
  assert.ok(Math.abs(r.s - 5) < 1e-6, 'start ' + r.s);
  assert.ok(Math.abs(r.e - 9.9) < 1e-6, 'end ' + r.e);
  // geri sinir: cumle basi 2.5 sn'den uzaksa kelime basinda kalir
  const r2 = X.snapClip(W, 9.2, 9.6, { pre: 0, post: 0, back: 1 });
  assert.ok(r2.s >= 8 && r2.s <= 9.2, 'start ' + r2.s);
  // kahkaha: 9.9'dan sonra 10.6'ya kadar ses yuksek
  const r3 = X.snapClip(W, 6.2, 8.2, { pre: 0, post: 0, loudAt: (t) => t < 10.6 });
  assert.ok(r3.e >= 10.6 && r3.e < 10.8, 'loud end ' + r3.e);
});

test('punchMoments finds loud onsets, skips edges, keeps a gap', () => {
  const lv = new Float32Array(600).fill(-30);
  for (let i = 150; i < 170; i++) lv[i] = -8;   // 7.5 sn
  for (let i = 200; i < 210; i++) lv[i] = -9;   // 10 sn (7.5'e cok yakin degil)
  for (let i = 160 + 20 * 15; i < 190 + 20 * 15; i++) lv[i] = -12;
  for (let i = 101; i < 104; i++) lv[i] = -5;   // 5.05 sn: klip basina cok yakin
  const p = X.punchMoments(lv, 20, 5, 25, { gap: 2 });
  assert.ok(p.length >= 2, JSON.stringify(p));
  assert.ok(p.every((x) => x.t >= 0.8 && x.t <= 19.2));
  for (let i = 1; i < p.length; i++) assert.ok(p[i].t - p[i - 1].t >= 2);
  assert.ok(p.some((x) => Math.abs(x.t - 2.5) < 0.2), 'peak at 7.5s -> 2.5');
  assert.deepStrictEqual(X.punchMoments(new Float32Array(10).fill(-100), 20, 0, 0.4), []);
});

test('zoomPlan and zoomFilter: speed, no overlap, valid expression', () => {
  const ev = X.zoomPlan([{ t: 2.5, strong: true }, { t: 8, strong: false }], 8, { amount: 1.2, shake: true, rhythm: 2, speed: 1.25 });
  assert.ok(Math.abs(ev[0].t0 - (2.5 / 1.25 - 0.04)) < 1e-6);
  assert.ok(ev[0].shake && !ev.find((e) => e.t0 > 6 && e.z === 1.2 && e.shake));
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t0 >= ev[i - 1].t1 - 0.2 || ev[i].z !== ev[i - 1].z);
  const f = X.zoomFilter(ev, 8, { slow: 0.05, w: 1080, h: 1920, fps: 30 });
  assert.match(f, /^zoompan=z='max\(1,1\+0\.050\*it\/8\.000/);
  assert.ok(!/\d\.\d{4,}/.test(f), 'sayilar 3 basamak');
  assert.ok(f.includes(':d=1:s=1080x1920:fps=30'));
  assert.strictEqual(X.zoomFilter([], 8, { slow: 0, w: 1080, h: 1920, fps: 30 }), '');
  assert.deepStrictEqual(X.zoomPlan([{ t: 2 }], 8, { amount: 1 }), []);
});

test('overlayAss end text options and flashes', () => {
  const a = X.overlayAss({ w: 1080, h: 1920, dur: 10, end: 'Devamı kanalda!', endColor: '#FF0000', endStyle: 'serit', endPos: 'alt', endSec: 4, endDim: true, endAnim: 'pulse', flashes: [3, 20] });
  assert.match(a, /Style: End,Impact,\d+,&H000000FF,/);
  assert.match(a, /Dialogue: 2,0:00:06\.00,0:00:10\.00,End/);
  assert.match(a, /Dialogue: 1,0:00:06\.00,0:00:10\.00,Dim/);
  assert.strictEqual((a.match(/1c&HFFFFFF&/g) || []).length, 1, 'ekran disi flas yok');
  assert.match(a, /\\pos\(540,1382\)/, 'alt konum (0.72 H)');
  assert.match(a, /\\1c&H000000&\\1a&H18&\\p1}m 0 0 l 1080 0/, 'serit bandi');
  assert.ok(X.overlayAss({ w: 1080, h: 1920, dur: 5, flashes: [1] }));
});

test('teaserRange: a long moment ends at the last sentence end within the max', () => {
  // cumleler: 100-104, 104.2-109 (bitis 109), 109.8-118 (sonrasi 0.8 sn bosluk)
  const W = [];
  for (let t = 100; t < 104; t += 0.5) W.push({ s: t, e: t + 0.4, text: 'a' });
  for (let t = 104.6; t < 109; t += 0.5) W.push({ s: t, e: t + 0.4, text: 'b' });
  for (let t = 109.8; t < 118; t += 0.5) W.push({ s: t, e: t + 0.4, text: 'c' });
  const r = X.teaserRange(W, 100, 118, { min: 5, max: 12 });
  assert.ok(r.e - r.s <= 12 + 1e-9, 'max asilmaz: ' + (r.e - r.s));
  assert.ok(r.e - r.s >= 5, 'min altina inmez');
  // 12 sn siniri icinde biten son cumle sonu: ikinci cumle (109.4 civari) + post
  assert.ok(Math.abs(r.e - (W.filter((w) => w.text === 'b').pop().e + 0.3)) < 1e-6, 'cumle sonunda biter: ' + r.e);
});

test('teaserRange: a short moment is extended to the minimum and kept inside the video', () => {
  const W = [{ s: 50, e: 50.5, text: 'x' }, { s: 50.6, e: 51, text: 'y' }];
  const r = X.teaserRange(W, 50, 51, { min: 10, max: 15, total: 1000 });
  assert.ok(Math.abs((r.e - r.s) - 10) < 1e-9);
  const end = X.teaserRange(W, 50, 51, { min: 10, max: 15, total: 55 });
  assert.ok(end.e <= 55 && Math.abs((end.e - end.s) - 10) < 1e-9, JSON.stringify(end));
});

test('teaserPicks: skips the opening, keeps moments apart, stops near the target and returns them in time order', () => {
  const items = [
    { s: 30, e: 36, score: 99 },   // ilk dakikada: atlanir
    { s: 400, e: 406, score: 95 },
    { s: 410, e: 416, score: 90 }, // 400'e cok yakin: atlanir
    { s: 200, e: 206, score: 85 },
    { s: 700, e: 707, score: 80 },
    { s: 900, e: 906, score: 70 }  // hedefe ulasildi: alinmaz
  ];
  const r = X.teaserPicks(items, { target: 18, skip: 60, spread: 20, maxN: 4 });
  assert.deepStrictEqual(r.map((x) => x.s), [200, 400, 700]);
  const sum = r.reduce((a, x) => a + x.e - x.s, 0);
  assert.ok(sum >= 16.5 && sum <= 21, String(sum));
});

test('teaserPicks: falls back to the best moment when nothing passes the filters', () => {
  const r = X.teaserPicks([{ s: 10, e: 16, score: 50 }], { skip: 60 });
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].s, 10);
});

const clip = (media, start, end, inPoint) => ({ media, start, end, inPoint, outPoint: inPoint + end - start });

test('picturePieces: separate microphone file takes the picture from the video track, length stays equal to the sound', () => {
  const mic = [clip('mic.wav', 0, 10, 5), clip('mic.wav', 10, 30, 20)];
  const vid = [clip('a.mp4', 0, 12, 100), clip('b.mp4', 14, 40, 0)];
  const p = X.picturePieces(mic, vid, 8, 20);
  assert.deepStrictEqual(p.map((x) => x.media || 'gap'), ['a.mp4', 'a.mp4', 'gap', 'b.mp4']);
  assert.ok(Math.abs(p.reduce((n, x) => n + x.d, 0) - 12) < 1e-6);
  assert.strictEqual(p[0].m0, 108);
  assert.strictEqual(p[3].m0, 0);
  assert.deepStrictEqual(X.picturePieces(mic, [], 0, 10), [{ gap: true, d: 10 }]);
});

test('pictureChains: inputs start at base, gaps use no input, different sizes are fitted before concat', () => {
  const one = X.pictureChains([{ media: 'a', m0: 0, d: 2 }], { fps: 30 });
  assert.deepStrictEqual(one, ['[0:v:0]setpts=PTS-STARTPTS,fps=30[v0]', '[v0]concat=n=1:v=1:a=0[cv0]']);
  const g = X.pictureChains([{ media: 'a', d: 2 }, { gap: true, d: 1 }, { media: 'b', d: 2 }], { fps: 30, base: 3, size: { w: 1280, h: 720 } });
  assert.match(g[0], /^\[3:v:0\].*scale=1280:720/);
  assert.match(g[1], /^color=c=black:s=1280x720:r=30:d=1\.000/);
  assert.match(g[2], /^\[4:v:0\]/);
  assert.match(g[3], /concat=n=3/);
});

test('isSlang: clean words that only start like slang are allowed', () => {
  for (const w of ['lazım', 'laf', 'langırt', 'götürüyorum', 'sikke', 'sıçradı', 'boks', 'ulandı', 'Sgr']) assert.ok(!X.isSlang(w), w);
  for (const w of ['lan', 'Ulan!', 'la', 'lannn', 'amk', 'aq', 'mk', 'oç', 'siktir', 'hassiktir', 'sıçtım', 'göte', 'boktan', 'piç', 'laan', 'ulaan', 'oçlar']) assert.ok(X.isSlang(w), w);
});
test('punchLine: English speech keeps its own capital I', () => {
  assert.strictEqual(X.punchLine([{ text: 'this is insane' }], 40, 'en'), 'THIS IS INSANE!');
  assert.strictEqual(X.punchLine([{ text: 'bu inanılmaz bir iş' }], 40), 'BU İNANILMAZ BİR İŞ!');
});
test('cameraPlan: wide shots never leave a flash of a shot behind', () => {
  for (let len = 100; len < 400; len += 3) {
    const p = X.cameraPlan([new Array(len).fill(-20), new Array(len).fill(-60)], 0.1, { minShot: 2.5, maxShot: 10, wide: true });
    assert.ok(p.every((g) => g.e - g.s >= 2.49), len + ': ' + JSON.stringify(p));
    assert.ok(Math.abs(p[p.length - 1].e - len * 0.1) < 1e-6);
  }
});
test('decodeText: UTF-8, UTF-16 and old Turkish Windows files all read correctly', () => {
  const s = 'şığ İÖÜ';
  assert.strictEqual(X.decodeText(Buffer.from(s, 'utf8')), s);
  assert.strictEqual(X.decodeText(Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(s, 'utf16le')])), s);
  assert.strictEqual(X.decodeText(Buffer.from([0xFE, 0xFD, 0xF0, 0x20, 0xDD, 0xD6, 0xDC])), s);
});
test('parseSrt: position codes do not end up in the text', () => {
  assert.strictEqual(X.parseSrt('1\n00:00:01,000 --> 00:00:02,000\n{\\an8}Selam')[0].text, 'Selam');
});
