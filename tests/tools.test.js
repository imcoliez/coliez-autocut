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
