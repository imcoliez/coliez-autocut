const test = require('node:test');
const assert = require('node:assert');
const { applyFixes, pickByAudio, lineTexts, latinOnly, preFix, keepIn } = require('../js/subcheck.js');
const seg = (...ws) => ({ s: 0, e: 9, words: ws.map((w, i) => ({ s: i, e: i + 0.5, w, p: 0.5 })) });

test('replaces a word without touching its time', () => {
  const r = applyFixes([seg('bir', 'kırgız', 'aldım')], [{ seg: 0, k: 1, n: 1, to: 'kılıç' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['bir', 'kılıç', 'aldım']);
  assert.deepStrictEqual([r[0].words[1].s, r[0].words[1].e], [1, 1.5]);
});
test('joined words keep the last end time, the rest stay', () => {
  const r = applyFixes([seg('hoş', 'gel', 'diniz', 'arkadaşlar')], [{ seg: 0, k: 1, n: 2, to: 'geldiniz' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['hoş', 'geldiniz', 'arkadaşlar']);
  assert.strictEqual(r[0].words[1].e, 2.5);
});
test('a fix outside the line is ignored and the input is not changed', () => {
  const src = [seg('tek')];
  const r = applyFixes(src, [{ seg: 0, k: 0, n: 3, to: 'x' }, { seg: 5, k: 0, n: 1, to: 'y' }]);
  assert.deepStrictEqual(r[0].words.map((w) => w.w), ['tek']);
  assert.strictEqual(src[0].words[0].w, 'tek');
});

test('the audio decides: unfitting ideas are dropped, best one wins a place', () => {
  const f = (k, to, fark) => ({ seg: 0, k, n: 1, to, fark });
  const list = [f(1, 'zırhı', 0.2), f(1, 'zorlu', 0.4), f(3, 'dodo', 0.6), f(4, 'navi', 0.4)];
  const got = pickByAudio(list, [[-8, -12.8], [-8, -10.5], [-4, -32], [-18, -22.7]]);
  assert.deepStrictEqual(got.map((x) => x.to), ['zorlu']);
  assert.deepStrictEqual(pickByAudio(list.slice(0, 1), [[-8, -12.8]]).map((x) => x.to), ['zırhı']);
  assert.deepStrictEqual(pickByAudio(list, []), []);
});
test('lineTexts gives the line with and without the fix', () => {
  assert.deepStrictEqual(lineTexts(seg('bir', 'tü', 'gördüm'), { k: 1, n: 2, to: 'tükürdüm' }), ['bir tü gördüm', 'bir tükürdüm']);
});

const said = (t) => [seg(...t.split(' '))];
const text = (segs) => segs[0].words.map((w) => w.w).join(' ');
test('foreign letters are cleaned, the word and its time stay', () => {
  assert.strictEqual(latinOnly('aldanmış\uc2a4\ud0c0hran,'), 'aldanmış,');
  assert.strictEqual(latinOnly('\uc2a4\ud0c0hran'), 'hran');
  assert.strictEqual(latinOnly('\uc2a4\ud0c0?'), '(?)?');
  assert.strictEqual(latinOnly('\u0430ma'), 'ama');           // Kiril a
  assert.strictEqual(latinOnly("İğde'yi,"), "İğde'yi,");
  const r = preFix(said('bir \uc2a4 iki'), []);
  assert.deepStrictEqual(r.segs[0].words.map((w) => [w.w, w.s]), [['bir', 0], ['(?)', 1], ['iki', 2]]);
});
test('the channel name is corrected only in a self-introduction', () => {
  const fix = (t, n) => text(preFix(said(t), [n || 'Coliez']).segs);
  assert.strictEqual(fix('Merhaba arkadaşlar ben Kuleyaz Arkadaşlar bugün'), 'Merhaba arkadaşlar ben Coliez Arkadaşlar bugün');
  assert.strictEqual(fix('merhaba ben kule yaz, bugün'), 'merhaba ben Coliez, bugün');
  assert.strictEqual(fix('Selam ben Mört.', 'Mert'), 'Selam ben Mert.');
  for (const t of ['ben kalayız dedim', 'Selam ben kolay bir iş', 'Kuleyaz geldi', 'merhaba ben Samet', 'ben Coliez geldim', 'tamam ben. Kuleyaz geldi', 'selam ben kalıyoz ama o kalıyoz dedi']) assert.strictEqual(fix(t), t);
  assert.strictEqual(text(preFix(said('ben Kuleyaz'), []).segs), 'ben Kuleyaz');
});
test('sure fixes reach the caller even when the check fails', () => {
  const mine = said('selam ben Kuleyaz'), ws = mine[0].words;
  mine[0].t = 'selam ben Kuleyaz';
  keepIn(mine, preFix(mine, ['Coliez']).segs);
  assert.strictEqual(ws[2].w, 'Coliez');
  assert.strictEqual(mine[0].t, 'selam ben Coliez');
});

// ---------- iki dinleyis ----------
const C2 = require('../js/subcheck.js');
const F = (arr) => arr.map(([text, p], i) => ({ text, p, s: 100 + i, e: 100.8 + i, ms: i, me: i + 0.8 }));
const H = (arr) => arr.map(([w, p, s], i) => ({ w, p, s: s === undefined ? i : s, e: (s === undefined ? i : s) + 0.8 }));
test('second hearing: everyday speech is not an error and is never rewritten', () => {
  for (const [a, b] of [['geliyo', 'geliyor'], ['napıyon', 'ne yapıyorsun'], ['bi', 'bir'], ['yapıcam', 'yapacağım'], ['sokuyodum', 'sokuyordum']]) assert.strictEqual(C2.street(a), C2.street(b), a);
  assert.notStrictEqual(C2.street('koydu'), C2.street('koydum'));
  assert.deepStrictEqual(C2.differences(F([['nereye', 0.5], ['geliyo', 0.5]]), H([['Nereye', 0.9], ['geliyor?', 0.9]])), []);
});
test('second hearing: words heard only once are kept, no word is invented, times do not move', () => {
  const a = F([['ben', 0.9], ['bunu', 0.6], ['koydu', 0.4], ['buraya', 0.9]]);
  const lost = C2.differences(a, H([['ben', 0.9, 0], ['buraya', 0.9, 3], ['fazladan', 0.9, 4]]));
  assert.ok(lost.every((d) => !C2.askable(a, d, () => false)));
  assert.deepStrictEqual(C2.mergeSecond(a, []).map((w) => w.text), ['ben', 'bunu', 'koydu', 'buraya']);
  const d = C2.differences(a, H([['ben', 0.9], ['bunu', 0.9], ['koydum', 0.99], ['buraya', 0.9]]));
  assert.strictEqual(d.length, 1);
  assert.ok(C2.askable(a, d[0], () => false) && C2.takeSecond(a, d[0], 'b') && !C2.takeSecond(a, d[0], 'a'));
  const m = C2.mergeSecond(a, d);
  assert.deepStrictEqual([m[2].text, m[2].s, m[2].e, m[2].ms, m[2].me], ['koydum', a[2].s, a[2].e, a[2].ms, a[2].me]);
});
test('second hearing: undecided keeps what was heard first; curses and credits are never swapped in', () => {
  const a = F([['şu', 0.9], ['giriyodu', 0.76], ['bak', 0.9]]);
  const d = C2.differences(a, H([['şu', 0.9], ['görüyordu', 0.7], ['bak', 0.9]]))[0];
  assert.strictEqual(C2.takeSecond(a, d, ''), false);
  assert.strictEqual(C2.askable(a, d, (t) => /görüyordu/.test(t)), false);
  assert.strictEqual(C2.askable(a, Object.assign({}, d, { b: H([['Altyazı', 0.9]]) }), () => false), false);
});
test('foreign-script or zero-confidence rubbish never stays in the subtitles', () => {
  assert.ok(!/[^\u0000-\u024f]/.test(C2.latinOnly('n下來rian') + C2.latinOnly('guligעל')));
  const a = F([['lan', 0.9], ['successes', 0.001], ['taktik', 0.9]]), d = C2.differences(a, H([['lan', 0.9, 0], ['taktik', 0.9, 2]]));
  assert.ok(C2.invented(a, d[0]));
  assert.deepStrictEqual(C2.mergeSecond(a, d).map((w) => w.text), ['lan', 'taktik']);
});
test('second hearing: another sentence never replaces a word, neighbours are not doubled, a stuck loop is replaced', () => {
  const no = () => false;
  const a = F([['Evet', 0.4], ['Ronaldo', 0.9]]);
  assert.ok(C2.differences(a, H([['koyayım', 0.95], ['Ronaldo', 0.9]])).every((d) => !C2.askable(a, d, no)));
  const b = F([['Kaleci', 0.9], ['avuk', 0.4], ['hareketler', 0.9]]);
  const d = C2.differences(b, H([['Kaleci', 0.9, 0], ['kaleci', 0.9, 0.6], ['abuk', 0.9, 1], ['hareketler', 0.9, 2]]));
  assert.deepStrictEqual(C2.mergeSecond(b, d).map((w) => w.text), ['Kaleci', 'abuk', 'hareketler']);
  const loop = F([['gel', 0.9]].concat(Array.from({ length: 14 }, () => ['nın', 0.7]), [['koydum', 0.9]]));
  const l = C2.differences(loop, H([['gel', 0.9, 0], ['aldım', 0.6, 3], ['bunda', 0.7, 5], ['koydum', 0.9, 15]]));
  assert.ok(C2.askable(loop, l[0], no) && C2.takeSecond(loop, l[0], ''));
  assert.deepStrictEqual(C2.mergeSecond(loop, l).map((w) => w.text), ['gel', 'aldım', 'bunda', 'koydum']);
});

test('a doubtful second hearing never spoils a word that made sense', () => {
  const take = (a, b) => {
    const mk = (list, key) => list.map(([w, p], i) => ({ [key]: w, p, ms: i, me: i + 1, s: i, e: i + 1 }));
    return C2.takeSecond(mk(a, 'text'), { i: 0, n: a.length, b: mk(b, 'w') }, 'b');
  };
  assert.equal(take([['Hormon', 0.67]], [['sormon', 0.59]]), false);
  assert.equal(take([['yan', 0.37]], [['yal', 0.63]]), false);
  assert.equal(take([['bak', 0.94], ['ha', 0.45], ['Kapsül', 0.62], ['daha', 0.84]], [['bakma', 0.57], ['kapsülde', 0.83]]), false);
  assert.equal(take([['avuk', 0.72], ['savuk', 0.72]], [['abuk', 0.58], ['sabuk', 0.57]]), true);
  assert.equal(take([['Gözüne', 0.73]], [['gözünü', 0.73]]), true);
  assert.equal(take([['band', 0.74]], [['bant', 0.89]]), true);
});
