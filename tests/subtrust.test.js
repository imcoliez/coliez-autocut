// Gercek kayittan olculen ornekler: soylenmeyen soz altyaziya girmez, soylenen soz kaybolmaz
const test = require('node:test'), assert = require('node:assert');
const R = require('../js/subtrust.js'), C = require('../js/subcheck.js');
const F = (l) => l.map(([text, p], i) => ({ text, p, s: i, e: i + 0.5, ms: i, me: i + 0.5 }));
const H = (l) => l.map(([w, p], i) => (w ? { w, p, s: i, e: i + 0.5 } : null)).filter(Boolean);
const out = (a, b) => R.trusted(F(a), b && H(b)).map((w) => w.text).join(' ');

test('soylenmeyen dini soz yazilmaz', () => {
  assert.equal(out([['kilo', 0.9], ['Vallahi', 0.34], ['toplamışız', 0.8]], []), 'kilo toplamışız');
  assert.equal(out([['Allah', 0.42], ['bana', 0.8]], [['Allah', 0.49], ['bana', 0.44]]), 'bana');
  assert.equal(out([['arkadaş', 0.9], ['cami', 0.7]], [['arkadaş', 0.9], ['can', 0.6]]), 'arkadaş');
  assert.equal(out([['Allah', 0.6], ['tamam', 0.9]], null), 'tamam');
  assert.ok(!R.sacred('camia') && !R.sacred('camdan') && !R.sacred('hocam') && !R.sacred('canım') && R.sacred('Camiye') && R.sacred('İnşallah'));
});
test('iki dinleyiste de cikan dini soz gercekten soylenmistir, kalir', () => {
  assert.equal(out([['Allah', 0.7], ['Allah', 0.86], ['hiç', 0.9]], [['Allah', 0.65], ['Allah', 0.8], ['hiç', 0.9]]), 'Allah Allah hiç');
});
test('uydurma kisa sozler atilir, kisik ama gercek sozler ve agiz farki kalir', () => {
  assert.equal(out([['Şu', 0], ['an', 0.9], ['bir', 0.13], ['hamle', 0.9]], [['', 0], ['an', 0.9], ['bi', 0.3], ['hamle', 0.9]]), 'an bir hamle');
  assert.equal(out([['Taktiiiik', 0.51], ['geliyor', 0.3]], [['Taktik', 0.9], ['geliyo', 0.3]]), 'Taktiiiik geliyor');
  assert.equal(out([['Tamam', 0.03], ['da', 0.9]], null), 'da');
  assert.equal(out([['net', 0.95], ['söz', 0.4]], []), 'net söz');   // ikinci dinleyis o yeri atlamis
});
test('ikinci dinleyis dini soz ekleyemez', () => {
  const a = F([['can', 0.3], ['geldi', 0.9]]);
  assert.equal(C.askable(a, { i: 0, n: 1, b: [{ w: 'cami', p: 0.9, s: 0, e: 0.5 }] }, () => false), false);
});
test('Ingilizce soz Ingilizce yazilir, zamani ve kufur korunur', () => {
  const a = F([['ledsgo', 0.3], ['gayz', 0.3], ['hadi', 0.9]]), en = [{ a: 0, b: 1.5, words: H([["Let's", 0.8], ['go', 0.95], ['guys', 0.9]]) }];
  const r = R.putEnglish(a, en, () => false);
  assert.equal(r.map((w) => w.text).join(' '), "Let's go guys hadi");
  assert.ok(r[0].ms === 0 && Math.abs(r[2].me - 1.5) < 1e-9 && r.every((w, i) => !i || w.ms >= r[i - 1].ms));
  assert.equal(R.trusted(r, H([['hadi', 0.9]]).map((x) => ({ ...x, s: 2 }))).length, 4);
  assert.equal(R.putEnglish(a, en, () => true), a);
  assert.deepEqual(R.softRuns(a), []);   // arada bosluk var
  assert.equal(R.softRuns([{ text: 'a', p: 0.2, ms: 0, me: 0.5 }, { text: 'b', p: 0.3, ms: 0.6, me: 1.1 }]).length, 1);
  assert.ok(R.spelled('Nays!') === 'Nice!' && R.spelled('hedşot') === 'headshot' && R.spelled('yutup') === 'yutup' && R.spelled('gel') === 'gel');
});
test('yazim: bitisik soru eki ve bilinen hatalar duzelir, dogru sozlere dokunulmaz', () => {
  assert.deepEqual(['Santranç', 'görürmüsün?', 'varmı', 'geliyormusun'].map(R.spelled), ['Satranç', 'görür müsün?', 'var mı', 'geliyor musun']);
  for (const w of ['alarmı', 'formu', 'kurumu', 'karmaşa', 'gördüm', 'yormuş', 'darmadağın']) assert.equal(R.spelled(w), w);
});
test('kesmeli parca onceki sozden ayrilmaz', () => {
  assert.equal(out([['N', 0.05], ["'apın", 0.45], ['lan', 0.9]], [['', 0], ["Napın", 0.5], ['lan', 0.9]]), "N 'apın lan");
  assert.equal(out([['Şu', 0], ["'nu", 0.01]], [['', 0], ['bak', 0.9]]), '');
});
