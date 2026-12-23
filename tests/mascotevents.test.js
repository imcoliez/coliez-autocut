const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const E = require('../js/mascotevents.js'), L = require('../js/mascotlife.js');
const R = { EN: Object.assign({}, require('../js/mascotrage.js').EN, require('../js/mascottea.js').EN) };
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), dict = read('js/i18n.js'), html = read('index.html'), life = read('js/mascotlife.js');
const lines = [].concat(...Object.values(E.EVENTS).map((ev) => [].concat(...ev.map((s) => s.say))), ...Object.values(E.SAY));
const day = new Date(2026, 11, 23, 14), night = new Date(2026, 11, 23, 2), weekend = new Date(2026, 11, 26, 14);

test('every event is a short story with its own drawing', () => {
  assert.ok(Object.keys(E.EVENTS).length >= 12);
  for (const n of Object.keys(E.EVENTS)) {
    const ev = E.EVENTS[n];
    assert.ok(ev.length >= 2 && ev.length <= 4 && ev.length === new Set(ev.map((s) => s.say[0])).size, n);
    ev.forEach((s) => assert.ok(['', 'mutlu', 'saskin', 'donmus', 'kizgin'].includes(s.face) && s.say.length >= 2, n));
    assert.ok(E.PROPS[n].length > 200 && html.includes(`body.hal_${n} .p-${n}`), n);
    const open = E.PROPS[n].match(/<g[ >]/g) || [], shut = E.PROPS[n].match(/<\/g>/g) || [];
    assert.equal(open.length, shut.length, n);
    for (const a of E.PROPS[n].match(/\ba\d/g) || []) assert.ok(+a[1] <= ev.length, n + a);
  }
  assert.ok(html.indexOf('js/mascotevents.js') < html.indexOf('js/mascotplay.js') && html.indexOf('js/mascotplay.js') < html.indexOf('js/mascotlife.js'));
});
test('lines are new, short, translated and clean', () => {
  assert.ok(lines.length >= 60);
  assert.equal(new Set(lines).size, lines.length);
  for (const l of lines) { assert.ok(l.length <= 52 && /[.!?]$/.test(l), l); assert.ok(R.EN[l] || dict.includes(JSON.stringify(l) + ':'), l); assert.ok(!life.includes(`'${l}'`), l); assert.ok(!/pizza|top sek|\p{Extended_Pictographic}/iu.test(l), l); }
});
test('chains lead only to states and calls that exist', () => {
  assert.ok(E.CHAINS.siparis.join(' ').includes('kurye doner molada keyif'));
  for (const [n, c] of Object.entries(E.CHAINS)) for (const q of c) {
    if (q.startsWith('telefon:')) assert.ok(life.includes(`\n    ['${q.slice(8)}'`), q);
    else assert.ok(E.EVENTS[q] || L.LASTS[q], n + ' ' + q);
  }
});
test('events come back late, the night cap only at night, sunglasses only at weekends, party never by itself', () => {
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const d of [day, night, weekend]) {
    let recent = []; const seen = new Set();
    for (let i = 0; i < 600; i++) {
      const before = recent.slice(-4), c = E.choose(recent, d, rnd(), rnd()); recent = c.recent;
      assert.ok(c.queue.length && !before.includes(c.queue[0]) || c.queue.length > 1);
      c.queue.forEach((q) => seen.add(q));
    }
    assert.equal(seen.has('pijama'), d === night); assert.equal(seen.has('tatil'), d === weekend);
    assert.ok(!seen.has('kutlama') && !seen.has('teselli') && seen.has('kedi') && seen.has('kar'));
  }
  assert.ok(E.choose(['x', null, 5], day, 0.999, 0.999).queue.length);
});
test('burst: only quick repeats count', () => {
  assert.ok(E.burst([0, 300, 600, 900, 1200], 1200, 5, 2500));
  assert.ok(!E.burst([0, 3000, 6000, 9000, 12000], 12000, 5, 2500));
});
test('figure CSS moves only transform and opacity', () => {
  for (const k of html.match(/@keyframes o[a-z]+\{(?:[^{}]*\{[^{}]*\})+\}/g)) for (const p of k.match(/[a-z-]+(?=:)/g)) assert.ok(['transform', 'opacity'].includes(p), k);
});
