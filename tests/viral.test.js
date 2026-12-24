'use strict';
// Shorts cikarma: bosluklu timeline'da altyazi kaymaz, silinen altyazi geri gelmez, bir Shorts'un hatasi digerlerini durdurmaz
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const X = require('../js/tools-core.js'), S = require('../js/speech.js');
const SRC = fs.readFileSync(path.join(__dirname, '../js/viral.js'), 'utf8');

function panel(t, opt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viral_test_'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const els = {}, btns = [], runs = [], logs = [], st = { cancel: false, status: null };
  const mk = () => ({ checked: false, value: '0', textContent: '', className: '', style: {}, src: '', options: [], classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, append() {}, pause() {}, load() {}, removeAttribute(a) { this[a] = ''; }, play: async () => {}, scrollIntoView() {} });
  const $ = (id) => els[id] || (els[id] = mk());
  Object.assign($('vr_style'), { value: 'klasik' }); $('vr_subsize').value = '100'; $('vr_subpos').value = 'alt'; $('vr_subcol').value = '#FFFFFF'; $('vr_bg').value = 'crop'; $('vr_zoom').value = '100';
  $('vr_fps').value = '30'; $('vr_bar').value = 'none'; $('vr_q').value = 'normal'; $('vr_speed').value = '1'; $('vr_len').value = '20'; $('vr_n').value = String(opt.moments.length); $('sublang').value = 'tr';
  Object.assign($, opt.set && opt.set($));
  const T = (x) => x;
  const A = { $, T, log: (m) => logs.push(m), fmt: String, ytTime: String, S, WIN: 0.01, curseRules: () => [], isBusy: () => false, isCancelled: () => st.cancel, setProgress() {}, fileUrlOf: (f) => 'file:///' + f.replace(/\\/g, '/'),
    timelineWords: async () => ({ words: opt.words, lang: 'tr' }), probeMedia: async () => ({ video: { w: 1920, h: 1080 } }), ffmpegPath: () => 'ffmpeg', videoDir: () => dir, evalJSX: async () => '',
    sourceJob: async (fn) => { try { st.status = await fn({ clips: opt.clips, info: { seqId: 'S' } }); } catch (e) { st.status = e; } },
    runProc: async (cmd, args) => {
      if (args[0] === 'query' || args.includes('lavfi')) return { code: 1, text: '' };
      const out = args[args.length - 1], ass = fs.readdirSync(dir).filter((f) => /\.ass$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
      const len = args.reduce((a, x) => a + x.length + 3, 0), g = args.indexOf('-/filter_complex');
      runs.push({ out, ass, len, graph: g < 0 ? args[args.indexOf('-filter_complex') + 1] : fs.readFileSync(args[g + 1], 'utf8') });
      if (opt.fail && opt.fail(out)) return { code: 1, text: 'bozuk' };
      if (out !== '-') fs.writeFileSync(out, 'yeni');
      return { code: 0, text: '' };
    } };
  const el = () => mk();
  const U = { bindPrefs() {}, showVal() {}, jsx: async () => [], seqInfo: async () => ({ seqId: 'S', name: 'v', end: opt.end || 200, fps: 30 }), el, btn: (label, fn) => { btns.push({ label, fn }); return mk(); }, timeCell: el, focusName: String,
    timelineLevels: async () => new Array((opt.end || 200) * 100).fill(-30), percentile: () => -20 };
  const win = Object.assign({ ACF: A, ACTOOLS: X, ACTOOLS_UI: U, ACMOMENTS: { find: async () => opt.moments.map((m) => Object.assign({ hit: m.s, hitEnd: m.s + 1, event: 'olay' }, m)) },
    ACSHORTSCORE: require('../js/shortscore.js'), ACTRUST: require('../js/subtrust.js') }, opt.win);
  const sb = { window: win, document: { createElement: el, createTextNode: () => ({}) }, localStorage: { getItem: () => null, setItem() {} }, Event: function () {}, require, process, console, setTimeout, Date };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  return { $, U, A, st, runs, logs, btns, dir, win, find: () => U.findVr({ clips: opt.clips, info: { seqId: 'S' } }) };
}
const M = 'C:\\v.mp4';
const clip = (start, end, inPoint) => ({ media: M, stream: 1, start, end, inPoint });
const word = (s, text) => ({ s, e: s + 0.5, ms: s, me: s + 0.5, text, p: 0.9, media: M, stream: 1 });
const at = (ass, text) => { const l = ass.split('\n').find((x) => /^Dialogue/.test(x) && x.toLocaleLowerCase('tr').includes(text)); const m = l && l.match(/,(\d+):(\d+):([\d.]+),/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };

test('timeMap: gaps in the timeline are skipped', () => {
  const m = X.timeMap([clip(0, 10, 0), clip(15, 30, 40)], 5, 25);
  assert.strictEqual(m.dur, 15);
  assert.deepStrictEqual([5, 7, 10, 12, 15, 20, 25, 99].map(m.at), [0, 2, 5, 5, 5, 10, 15, 15]);
});
test('a gap left by the cut does not shift the subtitles of the Short', async (t) => {
  const p = panel(t, { clips: [clip(0, 10, 0), clip(15, 40, 40)], words: [word(2, 'merhaba'), word(20, 'patladı')], moments: [{ s: 0, e: 22, score: 90 }] });
  await p.U.exportList(await p.find());
  assert.ok(Math.abs(at(p.runs[0].ass, 'patladı') - 15) < 0.1, String(at(p.runs[0].ass, 'patladı')));
});
test('subtitles deleted by the user stay deleted', async (t) => {
  const p = panel(t, { clips: [clip(0, 200, 0)], words: [word(2, 'merhaba'), word(8, 'dostlar')], moments: [{ s: 0, e: 20, score: 90 }], win: { ACEDITWORDS: async () => [[]] } });
  await p.U.exportList(await p.find(), true);
  assert.ok(!/merhaba/i.test(p.runs[0].ass));
});
const three = { clips: [clip(0, 200, 0)], words: [word(2, 'bir'), word(52, 'iki'), word(102, 'üç')], moments: [{ s: 0, e: 20, score: 90 }, { s: 50, e: 70, score: 80 }, { s: 100, e: 120, score: 70 }] };
test('one failing Short does not stop the others, and the result says so', async (t) => {
  let painted = 0;
  const p = panel(t, Object.assign({ fail: (o) => /viral_1\./.test(o), set: ($) => { $('vr_cover').checked = true; },
    win: { ACSHCOVER: { reset() {}, setLogo() {}, make: async () => null, paintAll: async () => { painted++; } } } }, three));
  await assert.rejects(p.U.exportList(await p.find()), /2\/3.*Shorts 1: .*bozuk/);
  assert.strictEqual(fs.readdirSync(p.dir).filter((f) => / #shorts\.mp4$/.test(f)).length, 2);
  assert.strictEqual(painted, 1);
});
test('covers switched off: videos come out and no cover work is done at all', async (t) => {
  const did = [], hit = (n) => async () => { did.push(n); return null; };
  const p = panel(t, Object.assign({ set: ($) => { $('vr_cover').checked = false; },
    win: { ACSHCOVER: { reset() {}, setLogo() { did.push('logo'); }, make: hit('make'), paintAll: hit('paint') }, ACTHUMB: { gameOf: () => '', logoFor: hit('logo') }, ACCOVERTEXT: { write: hit('text'), badWords: () => [] } } }, three));
  await p.U.exportList(await p.find());
  assert.strictEqual(fs.readdirSync(p.dir).filter((f) => / #shorts\.mp4$/.test(f)).length, 3);
  assert.deepStrictEqual(did, []);
});
test('when nothing works the export stops early', async (t) => {
  const items = Array.from({ length: 8 }, (x, i) => ({ s: i * 25, e: i * 25 + 20, score: 90 }));
  const p = panel(t, { clips: [clip(0, 200, 0)], words: items.map((m) => word(m.s + 2, 'söz')), moments: items, fail: () => true, set: ($) => { $('vr_n').value = '8'; } });
  await assert.rejects(p.U.exportList(await p.find()), /bozuk/);
  assert.ok(p.runs.length < 5, String(p.runs.length));
});
test('stop during the export ends it at once', async (t) => {
  const p = panel(t, Object.assign({ fail: () => { p.st.cancel = true; return true; } }, three));
  await assert.rejects(p.U.exportList(await p.find()), /İptal edildi/);
  assert.strictEqual(p.runs.length, 1);
});
test('the MP4 button works on a moment that is not ticked', async (t) => {
  const p = panel(t, three), items = await p.find();
  items[2].on = false;
  await p.btns.filter((b) => b.label === 'MP4').slice(-1)[0].fn();
  assert.strictEqual(p.runs.length, 1);
  assert.match(String(p.st.status), /^1 /);
});
test('a Short made of very many pieces still fits the Windows command line', async (t) => {
  const long = 'C:\\' + 'kayitlar\\'.repeat(12) + 'v.mp4';
  const clips = Array.from({ length: 120 }, (x, i) => ({ media: long, stream: 1, start: i * 0.8, end: (i + 1) * 0.8, inPoint: i * 2 }));
  const p = panel(t, { clips, end: 96, words: [word(2, 'söz')], moments: [{ s: 0, e: 96, score: 90 }], set: ($) => { $('vr_len').value = '90'; $('vr_norm').checked = true; } });
  await p.U.exportList(await p.find());
  assert.ok(p.runs.every((r) => r.len < 32000 && /concat=n=1\d\d/.test(r.graph)), p.runs.map((r) => r.len).join());
  assert.deepStrictEqual(fs.readdirSync(p.dir).filter((f) => !/\.mp4$/.test(f)).sort(), ['Shorts başlıkları.txt', 'shorts.json']);
});
test('the player showing the old Short lets go of it before the new one takes its place', async (t) => {
  const p = panel(t, three), items = await p.find();
  await p.U.exportList(items.slice(0, 1));
  let free = false;
  const v = p.$('vr_prev');
  v.src = p.A.fileUrlOf(items[0].file) + '?1';
  v.load = () => { free = !v.src; };
  await p.U.exportList(items.slice(0, 1));
  assert.ok(free);
});
test('no logo for this game: the logo of the previous video does not stay on the Shorts covers', async (t) => {
  let now = 'eski logo';
  const C = { reset() {}, make: async () => {}, paintAll: async () => {}, setLogo: (img, g) => { now = [img, g]; } };
  const p = panel(t, { clips: [clip(0, 200, 0)], words: [word(2, 'bir')], moments: [{ s: 0, e: 20, score: 90 }], set: ($) => { $('vr_cover').checked = true; },
    win: { ACSHCOVER: C, ACTHUMB: { gameOf: () => 'Rust', logoFor: async () => { throw new Error('internet yok'); } } } });
  await p.U.exportList(await p.find());
  assert.deepStrictEqual(now, [null, 'Rust']);
});
const exported = (p) => fs.readdirSync(p.dir).filter((f) => /\.mp4$/.test(f)).sort();
const titled = Object.assign({}, three, { moments: three.moments.map((m, i) => Object.assign({ titles: [['burası çok büyük lan!'], ['aya güneş vurmuyor mu?'], ['burası çok büyük lan!']][i] }, m)) });
test('Shorts file name is a real title ending in #shorts and valid on Windows', async (t) => {
  const p = panel(t, titled);
  await p.U.exportList(await p.find());
  const files = exported(p);
  assert.deepStrictEqual(files, ['AYA GÜNEŞ VURMUYOR MU! #shorts.mp4', 'BURASI ÇOK BÜYÜK LAN! #shorts.mp4', 'BURASI ÇOK BÜYÜK LAN! 2 #shorts.mp4']);
  assert.ok(files.every((f) => !/[<>:"/\\|?*\u0000-\u001f]/.test(f) && !/viral/.test(f)));
  const txt = fs.readFileSync(path.join(p.dir, 'Shorts başlıkları.txt'), 'utf8');
  assert.match(txt, /AYA GÜNEŞ VURMUYOR MU\? #shorts #\S+ #\S+/);
});
test('re-export of the same moment replaces its own file and never another Short', async (t) => {
  const p = panel(t, titled), items = await p.find();
  await p.U.exportList(items);
  const before = exported(p);
  items[0].titles = ['bambaşka bir başlık oldu!'];
  await p.U.exportList(items.slice(0, 1));
  assert.deepStrictEqual(exported(p), before);
  fs.writeFileSync(path.join(p.dir, 'KENDİ DOSYAM! #shorts.mp4'), 'kullanici');
  items[1].titles = ['kendi dosyam!'];
  fs.unlinkSync(items[1].file);
  await p.U.exportList(items.slice(1, 2));
  assert.strictEqual(fs.readFileSync(path.join(p.dir, 'KENDİ DOSYAM! #shorts.mp4'), 'utf8'), 'kullanici');
});
test('no title from the text model: the moment\'s own clean sentence is the name, never a curse', async (t) => {
  const say = (s, text) => text.split(' ').map((w, i) => Object.assign(word(s + i * 0.5, w), { seg: s }));
  const p = panel(t, { clips: [clip(0, 200, 0)], words: say(2, 'Vay siktir lan bu ne?').concat(say(8, 'Kapsül nasıl uçuyor böyle?')), moments: [{ s: 0, e: 20, score: 90 }] });
  p.A.curseRules = () => S.parseRules ? S.parseRules('siktir') : ['siktir'];
  await p.U.exportList(await p.find());
  assert.deepStrictEqual(exported(p), ['KAPSÜL NASIL UÇUYOR BÖYLE! #shorts.mp4']);
});
const second = require('../js/subcheck.js');
test('Shorts are heard a second time even when the first pass used the same model; timing stays', async (t) => {
  const asked = [];
  const p = panel(t, { clips: [clip(0, 200, 0)], words: [word(2, 'merhaba'), Object.assign(word(6, 'n下來rian'), { p: 0.02 }), word(9, 'dostlar')], moments: [{ s: 0, e: 20, score: 90 }], set: ($) => { $('vr_relisten').checked = true; } });
  p.$('vr_relisten').checked = true;
  p.A.transcriptModel = () => p.$('submodel').value;
  p.A.relisten = async (wins) => { asked.push(...wins); return Object.assign(wins.map(() => [{ w: 'Merhaba', s: 2, e: 2.5, p: 0.9 }, { w: 'roket', s: 6, e: 6.5, p: 0.9 }, { w: 'dostlar', s: 9.2, e: 9.7, p: 0.9 }]), { lang: 'tr' }); };
  p.win.ACSUBCHECK = { latinOnly: second.latinOnly, broken: second.broken, second: async (groups) => groups.map((g) => second.mergeSecond(g.first, second.differences(g.first, g.second).filter((d) => second.takeSecond(g.first, d, '')))) };
  await p.U.exportList(await p.find());
  assert.strictEqual(asked.length, 1);
  assert.ok(Math.abs(at(p.runs[0].ass, 'roket') - 6) < 0.1);
  assert.ok(!/下/.test(p.runs[0].ass));
});
test('foreign letters never reach the subtitles even without the second hearing', async (t) => {
  const p = panel(t, { clips: [clip(0, 200, 0)], words: [word(2, 'merhaba'), word(3, 'guligעל'), word(4, 'dostlar')], moments: [{ s: 0, e: 20, score: 90 }] });
  p.win.ACSUBCHECK = { latinOnly: second.latinOnly, broken: second.broken };
  await p.U.exportList(await p.find());
  assert.ok(!/[\u0590-\u05ff\u4e00-\u9fff]|gulig/i.test(p.runs[0].ass));
  assert.ok(/merhaba/i.test(p.runs[0].ass) && /dostlar/i.test(p.runs[0].ass));
});
test('English video: hook and Shorts title use English capitals', async (t) => {
  const p = panel(t, { clips: [clip(0, 200, 0)], words: 'This is insane, look!'.split(' ').map((w, i) => word(2 + i * 0.5, w)), moments: [{ s: 0, e: 20, score: 90 }], set: ($) => { $('sublang').value = 'en'; $('vr_hook').checked = true; $('vr_hooktxt').value = ''; $('vr_hookdur').value = '3'; } });
  await p.U.exportList(await p.find());
  assert.match(p.runs[0].ass, /THIS IS INSANE/);
  assert.ok(!/THİS|İNSANE/.test(p.runs[0].ass + exported(p).join()));
});
test('text model crashed while picking moments: the Shorts result says so, and only then', async (t) => {
  for (const failed of [true, false]) {
    const p = panel(t, { clips: [clip(0, 200, 0)], words: Array.from({ length: 60 }, (x, i) => word(i * 3, 'söz' + i)), moments: [{ s: 0, e: 20, score: 90 }] });
    if (failed) p.win.ACMOMENTS = { find: async () => null, failed: () => true };
    const msg = await p.U.exportList((await p.find()).slice(0, 1));
    assert.strictEqual(/⚠ Yapay zekâ anları seçemedi/.test(msg), failed, msg);
  }
});
