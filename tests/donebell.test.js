const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { make, REST_MS } = require('../js/donebell.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const bell = () => { const got = []; return { got, b: make((ok) => got.push(ok)) }; };

test('her is bitince bir kez ses calar, hata olursa hata sesi', () => {
  const { got, b } = bell();
  b.tick(true, 1000); b.tick(false, 2000); assert.deepEqual(got, []);
  b.tick(false, 2000 + REST_MS); b.tick(false, 9000); assert.deepEqual(got, [true]);
  b.begin(10000); b.result(false); b.tick(false, 10100); b.tick(false, 11000); assert.deepEqual(got, [true, false]);
  b.tick(true, 12000, false, true); b.tick(false, 13000, false, true); b.tick(false, 14000, false, true); assert.deepEqual(got, [true, false, false]);
});

test('zincirleme iste arada calmaz; kendi sesini calan ve sohbetin okudugu is ikinci kez calmaz', () => {
  const { got, b } = bell();
  b.tick(true, 1000); b.tick(false, 2000, true); b.tick(false, 5000, true); b.tick(true, 5250, true); b.tick(false, 6000); b.rang(6000); b.tick(false, 7000);
  assert.deepEqual(got, []);
  b.begin(8000, true); b.result(true); b.tick(false, 9000); b.tick(false, 10000); assert.deepEqual(got, []);
  b.tick(true, 11000); b.tick(false, 12000); b.tick(false, 13000); assert.deepEqual(got, [true]);
});

test('panel zili mesgul bayragina, durum satirina ve kapak cizimine bagli', () => {
  const html = read('index.html'), main = read('js/main.js');
  assert.ok(html.indexOf('js/donebell.js') > 0 && html.indexOf('js/donebell.js') < html.indexOf('js/main.js'));
  assert.ok(/bell\.tick\(busy/.test(main) && /bell\.result\(ok\)/.test(main) && /bell\.begin\(/.test(main));
  assert.ok(/A\.playDone\(!!n\)/.test(read('js/paint.js')));
});

test('Premiere icinde module de window da var: hicbir panel dosyasi yalnizca birine yazmaz', () => {
  const dir = path.join(__dirname, '..', 'js');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) assert.ok(!read('js/' + f).split('\n').some((l) => /module\.exports\s*=\s*[^;]+;\s*else\b/.test(l) && !/typeof window === 'undefined'/.test(l)), f);
  const w = {}; new Function('window', 'module', read('js/donebell.js'))(w, { exports: {} });
  assert.equal(typeof w.ACBELL.make, 'function');
});
