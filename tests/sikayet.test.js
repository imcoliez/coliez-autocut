// Kullanicinin bildirdigi hatalar: her biri bir daha donmesin diye burada kilitli. Yeni sikayet = yeni test.
// Kesimden sonra yanlis video: seqguard/flow-premiere/allinone testleri. Kapak cokmesi: thumbstate. Kapaksiz Shorts: viral.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('index.html').replace(/\r\n/g, '\n');
// id'li ogenin icinde kaldigi katlanir kutular
function boxesOf(id) {
  const out = [], at = html.indexOf(`id="${id}"`);
  assert.ok(at > 0, id);
  for (const m of html.slice(0, at).matchAll(/<details([^>]*)>|<\/details>/g)) { if (m[0][1] === '/') out.pop(); else out.push(m[1]); }
  return out;
}

test('is penceresinde Chat Coliez kartin icinde, kirpilmadan durur', () => {
  const card = html.slice(html.indexOf('<div id="busy">'));
  assert.ok(card.indexOf('id="bmaskot"') > card.indexOf('class="card"') && card.indexOf('id="bmaskot"') < card.indexOf('id="btitle"'));
  const m = html.match(/\.allrun #bmaskot\{([^}]*)\}/)[1], top = +m.match(/top:(-?\d+)px/)[1];
  assert.ok(top >= -8, 'figur kartin ustunden tasar ve gorunmez: ' + top);
  assert.ok(!/display:none/.test(m) && !/\.allrun #bmaskot[^{]*\{[^}]*display:none/.test(html));
});

test('Shorts kapagi anahtari iki sekmede de katlanir kutuya girmeden gorunur', () => {
  assert.deepEqual(boxesOf('vr_cover').filter((a) => !/shbox/.test(a)), []);
  assert.deepEqual(boxesOf('all_shcover').filter((a) => !/shbox/.test(a)), []);
});

test('konusma balonu sayfa kayinca figurle birlikte gider, figur ekrandan cikinca gizlenir', () => {
  const on = {}, box = { top: 200, left: 50, width: 40, height: 40 }, timers = [];
  const mkEl = () => ({ style: {}, className: '', offsetWidth: 100, offsetHeight: 30, isConnected: false, remove() { this.isConnected = false; }, addEventListener() {} });
  let bubble = null;
  const src = read('js/mascotplay.js').replace(/\r\n/g, '\n');
  const a = src.indexOf('  function place(s, b)'), b = src.indexOf('  const POKE');
  assert.ok(a > 0 && b > a);
  const ctx = { clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), T: (x) => x, SAY_MS: 1, OFFER_MS: 1, LETTER_MS: 1, setTimeout: (f) => timers.push(f),
    root: { innerWidth: 400, innerHeight: 600, addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; } },
    document: { querySelectorAll: () => [], createElement: () => (bubble = mkEl()), body: { appendChild: (x) => { x.isConnected = true; } } } };
  vm.runInNewContext(src.slice(a, b) + ';this.say = say;', ctx);
  const fig = { isConnected: true, closest: () => null, getBoundingClientRect: () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height }) };
  ctx.say(fig, 'Merhaba');
  const before = parseFloat(bubble.style.top);
  box.top -= 60; on.scroll();
  assert.equal(parseFloat(bubble.style.top), before - 60);
  box.top = -300; on.scroll();
  assert.equal(bubble.style.visibility, 'hidden');
  timers.forEach((f) => f());
  assert.ok(!on.scroll && !on.resize, 'dinleyiciler birikmez');
});

test('sadelesen panelde hicbir ayar kaybolmadi ve hepsine ulasilir', () => {
  for (const id of ['th_ai', 'th_tastereset', 'vr_preset', 'vr_cload', 'm_episode', 'm_tpl', 'testwin', 'subsrt', 'subexport', 'censfind', 'mark', 'xmlseq', 'copylog', 'diagsave', 'clearcache']) {
    assert.equal(html.split(`id="${id}"`).length, 2, id);
  }
  for (const id of ['subs_seg', 'pane_sub', 'pane_cens']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('js/sade.js') && read('js/sade.js').includes("gizli"));
});

test('an episode number typed for one video never reaches the covers or titles of another', () => {
  const read = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'js', f), 'utf8');
  assert.match(read('thumb.js'), /ACMETA\.ownEpisode\(vr\.name\)/);
  assert.doesNotMatch(read('bot.js'), /m_episode/);
});

test('yanlis duyulmus hece tekrari Shorts adi olmaz, eski kayittan da geri gelmez', () => {
  const C = require('../js/shortscore.js'), span = { media: 'a.mp4', a: 10, b: 40 };
  assert.equal(C.titleOf('Nın nın nın nın nın nın nınri', true), '');
  assert.equal(C.titleOf('kaç kaç kaç', true), 'KAÇ KAÇ KAÇ!');
  const old = [Object.assign({ file: 'NIN NIN NIN NIN! #shorts.mp4', title: 'NIN NIN NIN NIN!' }, span)];
  assert.equal(C.nameAll([{ span, cands: ['BU NE BÖYLE!'] }], old, () => false, '')[0].title, 'BU NE BÖYLE!');
  assert.equal(C.nameAll([{ span, cands: ['BU NE BÖYLE!'] }], old, (f) => f === old[0].file, '')[0].title, 'BU NE BÖYLE!');
});
