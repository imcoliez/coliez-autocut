const test = require('node:test'), assert = require('node:assert/strict'), Y = require('../js/bottype.js');
const rig = () => { const r = { now: 0, f: null, out: [] }; r.t = Y.make((x) => r.out.push(x), { set: (f) => { r.f = f; return 1; }, clear: () => { r.f = null; }, now: () => r.now }); r.run = (ms) => { for (let i = 0; i < ms; i += 33) { r.now += 33; if (r.f) r.f(); } }; return r; };
test('words that arrive in bursts are written without freezing or jumping', () => {
  const r = rig(); let text = ''; const lens = [];
  for (let i = 0; i < 20; i++) { text += 'kelime' + (i % 10) + ' '; r.t.to(text); for (let k = 0; k < 15; k++) { r.run(33); lens.push((r.out[r.out.length - 1] || '').length); } }
  const steps = lens.slice(60).map((x, i, a) => (i ? x - a[i - 1] : 0));
  assert.ok(Math.max(...steps) <= 2, 'jump ' + Math.max(...steps));
  let still = 0, worst = 0; steps.forEach((d) => { still = d ? 0 : still + 1; worst = Math.max(worst, still); });
  assert.ok(worst <= 5, 'freeze ' + worst);
});
test('the end is shown quickly and completely, done runs once', () => {
  const r = rig(); let n = 0; r.t.to('Merhaba'); r.run(100); r.t.end('Merhaba, nasılsın? '.repeat(20), () => n++); r.run(1200);
  assert.equal(r.out.pop(), 'Merhaba, nasılsın? '.repeat(20)); assert.equal(n, 1); assert.equal(r.f, null);
});
test('a rewritten answer continues from the shared part, a surrogate pair is never split', () => {
  const r = rig(); r.t.to('Sinirim t NPM'); r.run(3000); r.t.to('Sinirim tepemde'); r.run(33); assert.ok('Sinirim tepemde'.startsWith(r.out.pop()));
  assert.equal(Y.cut('a\u{1F600}b', 2), 'a');
});
