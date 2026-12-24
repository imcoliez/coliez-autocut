'use strict';
// Kapak sekmesi: iptal yarim durum birakmaz, oyun adi baska videoya gecmez, ayni kare iki kapakta olmaz, bir anin hatasi digerlerini durdurmaz
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '../js/thumb.js'), 'utf8');
const VA = 'C:\\Kayıtlar\\çok güzel gün.mp4', VB = 'C:\\Kayıtlar\\öğle arası.mp4';

function panel(t, opt = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kapak testi ş_'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const els = {}, store = {}, st = { cancel: false, status: null }, logs = [], learned = [], shorts = [], texts = [], runs = [], doc = { activeElement: null };
  const ctx = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'fillText' ? (x) => { texts.push(x); } : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  const mk = () => { const on = {}; return { checked: false, value: '', textContent: '', className: '', style: {}, dataset: {}, options: [], width: 1280, height: 720, classList: { add() {}, remove() {}, toggle() {} }, getContext: ctx, append() {}, appendChild() {}, closest() { return this; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }), addEventListener(n, f) { (on[n] = on[n] || []).push(f); }, dispatchEvent(e) { (on[e.type] || []).forEach((f) => f(e)); } }; };
  const $ = (id) => els[id] || (els[id] = mk());
  $('th_n').value = String(opt.count || 2); $('th_mark').value = 'none'; $('th_fmt').value = 'png';
  const T = (x) => x;
  const A = { $, T, log: (m) => logs.push(m), S: {}, WIN: 0.01, isBusy: () => false, isCancelled: () => st.cancel, ytTime: String, fileUrlOf: (f) => f, ffmpegPath: () => 'ffmpeg', baseVideoName: (n) => String(n || ''),
    videoDir: (n) => { const d = path.join(dir, n); fs.mkdirSync(d, { recursive: true }); return d; }, probeMedia: async () => ({ video: { w: 3840, h: 2160 } }), evalJSX: async (c) => (/^getSeqFormat/.test(c) ? JSON.stringify({ name: st.open || '' }) : String(opt.end || 300)),
    sourceJob: async (fn) => { st.cancel = false; try { st.status = await fn(st.f); } catch (e) { st.status = e; } },
    runProc: async (c, args) => {
      runs.push(args);
      if (opt.onRun) opt.onRun(st, args);
      const fail = opt.fail && opt.fail(args);
      if (fail === 'empty') return { code: 0, text: '' };
      if (fail) return { code: 1, text: 'bozuk' };
      args.forEach((a, i) => { if (args[i - 2] === '-q:v') fs.writeFileSync(a, 'x'); });
      return { code: 0, text: '' };
    } };
  const vrOf = (f) => ({ seqId: f.info.seqId, name: f.name, end: opt.end || 300, f, lv: [], words: [], len: 30, n: +$('th_n').value, items: opt.items || [{ s: 20, e: 40, hit: 28, hitEnd: 30 }, { s: 100, e: 120, hit: 108, hitEnd: 110 }] });
  const U = { bindPrefs() {}, showVal() {}, getVr: () => null, findVr: async (f) => vrOf(f), momentLine: () => 'yazı', piecesOf: (clips, a) => (opt.gap && opt.gap(a) ? [] : [{ media: clips[0].media, m0: a }]) };
  const P = Object.assign({ ready: () => false, picks: () => [], learn: (...a) => learned.push(a), glowOf: () => null, subjectFor: () => null, editor: () => ({ sync() {}, grab: () => '', part() {} }) }, opt.P);
  const win = { ACF: A, ACTOOLS: { trimWords: (x) => x }, ACTOOLS_UI: U, ACPAINT: P, ACSUBJECT: Object.assign({}, require('../js/subject.js'), { fixedCamera: () => false, pasted: () => false }), ACCOVERPARTS: { get: () => ({ x: 0, y: 0, s: 1, t: '', tilt: 0 }), set() {}, unmove() {} }, ACCOVERSTYLE: require('../js/coverstyle.js'),
    ACSCENETEXT: { spotsOf: () => [1, 2], draw: () => ({ rows: [], spot: 0 }), tagSize: () => ({ w: 1, h: 1 }), cornerAt: () => ({ x: 0, y: 0 }), tag() {} },
    ACLOGO: Object.assign({}, require('../js/logo-finder.js'), { suggestGames: async () => [], findLogos: opt.findLogos || (async (g) => [{ file: VA + g, source: 's', title: g }]) }),
    ACSHCOVER: { splitLines: (l) => [l], frameScore: () => 1, stillPenalties: (c) => c.map((x) => (opt.still && opt.still(x.t) ? 80 : 0)), autoGrade: () => ({ b: 100, c: 100, s: 100 }), setLogo: async (img, g) => { shorts.push([img, g]); } } };
  function Image() { this.width = 1280; this.height = 720; Object.defineProperty(this, 'src', { set(v) { this.from = v; setImmediate(() => this.onload && this.onload()); } }); }
  const fsx = Object.assign({}, fs, { existsSync: (p) => String(p).startsWith(VA) || fs.existsSync(p) });
  const sb = { window: win, document: Object.assign(doc, { createElement: mk, createTextNode: () => ({}), addEventListener() {}, removeEventListener() {} }), Image, Event: class { constructor(n) { this.type = n; } }, require: (n) => (n === 'fs' ? fsx : require(n)), process, Buffer, setTimeout: () => 0, clearTimeout() {}, console, Date,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { if (st.full) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const open = (id, media) => ({ name: id, clips: [{ media, start: 0, end: 300, inPoint: 0 }], info: { seqId: id } });
  const TH = win.ACTHUMB, wait = () => new Promise((r) => setTimeout(r, 20));
  return { $, TH, store, texts, st, logs, learned, shorts, runs, doc, dir, wait, go: async (id, media) => { st.f = open(id, media); await $('th_go').onclick(); return st.status; },
    type: async (name) => { $('th_game').value = name; $('th_game').dispatchEvent({ type: 'change' }); await wait(); } };
}
const cover = (p) => p.TH.brief().covers;

test('a cancelled run keeps the video, folder and frames of the covers on screen', async (t) => {
  let stop = false;
  const p = panel(t, { onRun: (st) => { if (stop) st.cancel = true; } });
  await p.go('A', VA);
  assert.strictEqual(cover(p).length, 2);
  stop = true;
  assert.match(String((await p.go('B', VB)).message), /İptal/);
  assert.strictEqual(p.TH.brief().video.name, 'A');
  stop = false; p.st.cancel = false; p.runs.length = 0;
  await p.$('th_next').onclick();
  assert.ok(p.runs[0].includes(VA) && !p.runs[0].includes(VB), 'the frame is moved inside its own video');
  assert.deepStrictEqual(fs.readdirSync(path.join(p.dir, 'B')).filter((n) => /^_kare_/.test(n)), [], 'no leftovers of the cancelled run');
});
test('a moment without a frame is skipped, the text of the others stays with its own moment', async (t) => {
  const p = panel(t, { gap: (a) => a < 60 });
  await p.go('A', VA);
  assert.ok(cover(p).length >= 1 && cover(p).every((d) => d.t > 60), String(p.st.status));
  const q = panel(t, { gap: () => true });
  assert.match(String((await q.go('A', VA)).message), /Kare alınamadı/);
});
test('few moments: every cover has its own frame', async (t) => {
  const p = panel(t, { count: 10, items: [{ s: 20, e: 40, hit: 28, hitEnd: 30 }, { s: 100, e: 120, hit: 108, hitEnd: 110 }, { s: 200, e: 220, hit: 208, hitEnd: 210 }] });
  await p.go('A', VA);
  assert.strictEqual(cover(p).length, 10);
  assert.strictEqual(new Set(cover(p).map((d) => d.t)).size, 10);
  const q = panel(t, { count: 10, end: 15, items: [{ s: 2, e: 14, hit: 7, hitEnd: 8 }] });   // cok kisa video: az ama hepsi farkli
  await q.go('A', VA);
  assert.strictEqual(new Set(cover(q).map((d) => d.t)).size, cover(q).length);
});
test('a typed game belongs to the video shown in the box, not to the next one', (t) => {
  const p = panel(t);
  p.TH.gameOf(VA, 'A');
  p.$('th_game').value = 'Minecraft'; p.$('th_game').dispatchEvent({ type: 'change' });
  assert.strictEqual(p.TH.gameOf(VB, 'B'), '');
  assert.strictEqual(p.$('th_game').value, '');
  assert.strictEqual(p.TH.gameOf(VA, 'A'), 'Minecraft');
});
test('half typed names are not saved to any video and are not wiped while typing', (t) => {
  const p = panel(t), box = p.$('th_game');
  p.TH.gameOf(VA, 'A');
  p.doc.activeElement = box; box.value = 'Mine'; box.dispatchEvent({ type: 'input' });
  p.TH.gameOf(VB, 'B');   // pencereye tiklaninca acik video yeni okundu
  assert.strictEqual(box.value, 'Mine');
  box.value = 'Minecraft'; box.dispatchEvent({ type: 'change' });
  assert.strictEqual(p.TH.gameOf(VA, 'A'), '');
  assert.strictEqual(p.TH.gameOf(VB, 'B'), 'Minecraft');
});
test('a name typed before any video is known goes to the first one; setGame stays with its own video', (t) => {
  const p = panel(t);
  p.$('th_game').value = 'Rust'; p.$('th_game').dispatchEvent({ type: 'change' });
  assert.strictEqual(p.TH.setGame('', '', 'PEAK'), '');
  assert.strictEqual(p.TH.gameOf(VA, 'A'), 'Rust');
  assert.strictEqual(p.TH.gameOf(VB, 'B'), '');
  p.TH.setGame(VB, 'B', 'PEAK');
  assert.strictEqual(p.TH.gameOf(VA, 'A'), 'Rust');
  assert.strictEqual(p.TH.gameOf('', 'A'), 'Rust', 'only the name of the video just asked');
});
test('another video in the box: its logo and game never reach the covers on screen', async (t) => {
  const asked = [], p = panel(t, { findLogos: async (g) => { asked.push(g); return []; } });
  p.TH.setGame(VA, 'A', 'Minecraft'); p.TH.setGame(VB, 'B', 'Rust');
  await p.go('A', VA);
  p.TH.gameOf(VB, 'B');
  const cv = p.$('th_l1'); cv.value = 'x';
  await p.$('th_logonext').onclick();
  assert.deepStrictEqual(asked, ['Minecraft', 'Rust']);
  p.$('th_layout').onclick();
  const [video, d, game] = p.learned[0];
  assert.strictEqual(video, VA); assert.strictEqual(game, 'Minecraft');
  const before = d.logo;
  p.TH.gameOf(VA, 'A'); await p.$('th_logoretry').onclick();
  assert.notStrictEqual(d.logo, before, 'its own game does update the covers');
});
test('deleting the game name removes the old logo from the covers', async (t) => {
  const p = panel(t);
  p.TH.setGame(VA, 'A', 'Minecraft');
  await p.go('A', VA);
  p.$('th_layout').onclick();
  const d = p.learned[0][1];
  assert.ok(d.logo);
  await p.type('');
  assert.strictEqual(d.logo, null);
  assert.deepStrictEqual(p.shorts[p.shorts.length - 1], [null, '']);
  p.TH.setGame(VA, 'A', 'Rust'); await p.wait();
  assert.ok(d.logo, 'a corrected name brings its own logo');
});
test('game changes while the logo is loading: no crash, no other logo', async (t) => {
  let p = null;
  p = panel(t);
  p.TH.gameOf(VA, 'A'); p.$('th_game').value = 'Minecraft';
  const job = p.TH.logoFor('Minecraft');
  await new Promise((r) => setImmediate(r));
  p.TH.setGame(VB, 'B', 'Rust');
  assert.match(String((await job).from), /Minecraft/);
});
test('ffmpeg gives no picture: the previous file is not taken as the frame', async (t) => {
  let empty = false;
  const p = panel(t, { fail: () => (empty ? 'empty' : false) });
  await p.go('A', VA);
  const was = cover(p)[0].t;
  fs.writeFileSync(path.join(p.dir, 'A', '_kare_kaydir_1.jpg'), 'eski');
  empty = true;
  await p.$('th_next').onclick();
  assert.strictEqual(cover(p)[0].t, was);
});

const FIVE = [30, 80, 130, 180, 230].map((s) => ({ s, e: s + 20, hit: s + 8, hitEnd: s + 10 }));
test('five moments in menus and only two moving spare frames: all covers still come out', async (t) => {
  const p = panel(t, { count: 5, items: FIVE, still: (x) => x < 255 });   // yalnizca videonun sonu hareketli: 5 durgun ana 2 yedek kare
  await p.go('A', VA);
  assert.match(String(p.st.status), /^5 kapak/);
  assert.strictEqual(cover(p).length, 5);
  assert.strictEqual(new Set(cover(p).map((d) => d.t)).size, 5);
});
test('the search for faces or spare frames fails: the covers are made from the frames already taken', async (t) => {
  const p = panel(t, { count: 5, items: FIVE, P: { ready: () => true, faces: async () => { throw new Error('bozuk'); }, paint: async () => 0 } });
  p.$('th_ai').checked = true;
  await p.go('A', VA);
  assert.strictEqual(cover(p).length, 5, String(p.st.status));
  assert.ok(p.logs.some((l) => /bozuk/.test(l)));
  const q = panel(t, { count: 5, items: FIVE, P: { ready: () => true, faces: async () => { q.st.cancel = true; throw new Error('bozuk'); } } });
  q.$('th_ai').checked = true;
  assert.match(String((await q.go('A', VA)).message), /İptal/, 'stopping is not swallowed');
});
test('a face frame taken from the same moment never becomes two covers', async (t) => {
  const FACE = (i) => [{ x: (i % 9) * 0.1, y: (Math.floor(i / 9) % 6) * 0.15, w: 0.1, h: 0.14 }], colors = new Float32Array(13).fill(1 / 13);
  const p = panel(t, { count: 4, P: { ready: () => true, faces: async (files) => files.map((f, i) => FACE(i)), locate: async () => {}, located: () => ({ colors }), paint: async () => 0 } });
  p.$('th_ai').checked = true;
  await p.go('A', VA);
  const ts = cover(p).map((d) => d.t).sort((a, b) => a - b);
  assert.ok(ts.length >= 2 && cover(p).some((d) => d.face), String(p.st.status));
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] > 0.3, ts.join());
});
test('an episode number typed for one video does not go on the covers of the next one', async (t) => {
  const p = panel(t), no = p.$('th_epno');
  no.value = '3'; await p.go('A', VA);
  assert.strictEqual(no.value, '3');
  await p.go('A', VA);
  assert.strictEqual(no.value, '3', 'the same video keeps it');
  await p.go('B', VB);
  assert.strictEqual(no.value, '0');
  no.value = '4'; await p.go('A', VA);
  assert.strictEqual(no.value, '4', 'a new number is respected');
});
test('moving to another frame forgets the face of the old one; a second press waits', async (t) => {
  const p = panel(t);
  await p.go('A', VA);
  p.$('th_layout').onclick();
  const d = p.learned[0][1], was = d.t;
  d.face = { x: 0, y: 0, w: 0.1, h: 0.1 };
  await Promise.all([p.$('th_next').onclick(), p.$('th_next').onclick()]);
  assert.strictEqual(d.face, null);
  assert.strictEqual(d.t, was + 1.5);
  await p.$('th_next').onclick();
  assert.strictEqual(d.t, was + 3);
});
test('a drawing of the old frame is not put on a cover whose frame was changed meanwhile', async (t) => {
  let p = null;
  p = panel(t, { P: { ready: () => true, faces: async (f) => f.map(() => []), locate: async () => {}, located: () => null,
    paint: async (items, o) => { await p.$('th_next').onclick(); items.forEach((x, i) => o.onDone(i, { width: 1, height: 1, art: true }, null)); return items.length; } } });
  p.$('th_ai').checked = true;
  await p.go('A', VA);
  assert.deepStrictEqual([...cover(p).map((d) => !!d.img.art)], [false, true], String(p.st.status));
});
test('no logo found: the name is written with its own capitals (no dotted capital I in Minecraft)', async (t) => {
  const p = panel(t, { findLogos: async () => [] });
  await p.TH.logoFor('Minecraft'); await p.TH.logoFor('Çiftlik İşi');
  assert.deepStrictEqual([...p.texts], ['MINECRAFT', 'ÇİFTLİK İŞİ']);
});
test('an episode number typed after the covers came out belongs to that video, not to the next one', async (t) => {
  const p = panel(t), no = p.$('th_epno'), typeNo = async (v, open) => { p.st.open = open; no.value = v; no.dispatchEvent({ type: 'input' }); await p.wait(); };
  await p.go('A', VA);
  await typeNo('7', 'A');
  await p.go('A', VA);
  assert.strictEqual(no.value, '7', 'the same video keeps it');
  await typeNo('8', 'A');
  await p.go('B', VB);
  assert.strictEqual(no.value, '0', 'number of A is not put on B');
  await typeNo('8', 'A'); await p.go('A', VA);
  await typeNo('8', 'B'); await p.go('B', VB);
  assert.strictEqual(no.value, '8', 'the same number typed on purpose for B stays');
});
test('settings cannot be stored (storage full): the covers are not lost', async (t) => {
  const p = panel(t);
  p.st.full = true;
  await p.go('A', VA);
  assert.strictEqual((p.TH.brief() || { covers: [] }).covers.length, 2, String(p.st.status));
});
