'use strict';
// "Hepsini yap" benzetimi: gercek panel kodu (main.js'ten allinone.js'e kadar index.html'deki sirayla) sahte Premiere, sahte ffmpeg ve sahte
// python ile calisir. Butun dosyalar gecici klasore yazilir, internete / ekran kartina / Premiere'e dokunulmaz.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { EventEmitter } = require('events'), { PassThrough } = require('stream');
const { makeDocument } = require('./flow-dom.test.js'), { makePremiere } = require('./flow-premiere.test.js');
const ROOT = path.join(__dirname, '..'), SR = 16000;
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const NAMES = [...HTML.matchAll(/<script defer src="js\/([\w-]+)\.js"/g)].map((m) => m[1]), LOAD = NAMES.slice(0, NAMES.indexOf('allinone') + 1).filter((n) => n !== 'i18n' && n !== 'icons' && n !== 'credits' && n !== 'chstats' && n !== 'focus' && n !== 'power');
const CODE = LOAD.map((n) => new vm.Script(fs.readFileSync(path.join(ROOT, 'js', n + '.js'), 'utf8'), { filename: path.join(ROOT, 'js', n + '.js') }));

// ---------- konusma senaryosu ----------
const TALK = 4.4, QUIET = 1.6, STEP = TALK + QUIET;
const LINES = ['şimdi kapıyı açıp içeri bakıyoruz sessizce tamam', 'karşıda birileri var galiba dikkatli olalım arkadaşlar', 'şuradan yukarı çıkarsak hepsini rahatça görebiliriz bence', 'elimdeki çanta doldu yenisini almam lazım hemen'];
function script(dur, o = {}) {
  const segs = [];
  for (let k = 0, t = 0.8; t + TALK < dur - 1; k++, t += STEP) {
    const text = (o.say && o.say[k]) || LINES[k % LINES.length], ws = text.split(' '), d = TALK / ws.length;
    segs.push({ s: t, e: t + TALK, loud: k % 9 === 4, words: ws.map((w, i) => ({ s: +(t + i * d + 0.02).toFixed(3), e: +(t + (i + 1) * d - 0.02).toFixed(3), w: i === ws.length - 1 ? w + '.' : w, p: 0.95 })) });
  }
  return { dur, segs: o.silent ? [] : segs };
}
const TALK_PCM = (() => { const a = new Int16Array(SR); let r = 5; for (let i = 0; i < SR; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; const t = i / SR; a[i] = (0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t)) * (2600 * Math.sin(2 * Math.PI * 140 * t) + ((r >> 12) % 3000) - 1500); } return a; })();
function pcm(m, lo, dur) {
  const n = Math.round(dur * SR), out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 7919) % 5 - 2;
  for (const g of m.segs) { const a = Math.max(0, Math.round((g.s - lo) * SR)), b = Math.min(n, Math.round((g.e - lo) * SR)), boom = Math.round((g.s + 2 - lo) * SR); for (let i = a; i < b; i++) out[i] = Math.max(-32000, Math.min(32000, TALK_PCM[i % SR] * (g.loud && i >= boom && i < boom + SR * 0.5 ? 9 : 1))); }   // boom: ani ses patlamasi
  return Buffer.from(out.buffer);
}
const wordsIn = (m, lo, hi) => m.segs.flatMap((g) => g.words).filter((w) => w.s >= lo - 0.01 && w.e <= hi + 0.01);

// Kurgu: {main: [medya adlari], say, dur, channel, set: {id: deger}, onSpawn, evil}
async function panel(t, o = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akış ş_')), at = (...p) => { const f = path.join(dir, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const touch = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s || 'x'); return f; };
  const LA = path.join(dir, 'Yerel'), RT = path.join(LA, 'ColiezAutoCut', 'runtime'), out = path.join(dir, 'Desktop');
  fs.mkdirSync(out); fs.mkdirSync(at('tmp', '.')); fs.mkdirSync(path.join(dir, 'Documents'));
  for (const [n, f] of [['python.txt', 'python.exe'], ['llama.txt', 'llama-server.exe'], ['llm_model.txt', 'm.gguf'], ['ytdlp.txt', 'yt-dlp.exe'], ['ffmpeg.txt', 'ffmpeg.exe']]) touch(path.join(RT, n), touch(path.join(RT, 'x', f)));
  // medya
  const media = {};
  const addMedia = (name, so = {}) => { const f = touch(at('Kayıtlar', name)); media[f] = script(so.dur || o.dur || 300, so.say || so.silent ? so : { say: o.say, silent: o.silent }); return f; };
  const mains = (o.media || ['oyun kaydı.mp4']).map((n) => addMedia(n)), decoy = addMedia('başka video.mp4', { dur: 200 });
  const durs = new Map(), W = makePremiere({ durOf: (f) => (media[f] ? media[f].dur : durs.get(f) || 3), hasAudio: () => true, failCall: o.failCall });
  const others = [W.newSeq('Başka video A', decoy)], main = W.newSeq(o.name || 'Oyun kaydı', mains);
  others.push(W.newSeq('Başka video B', decoy)); W.active = main;

  // ---------- sahte surecler ----------
  const runs = [], wavs = {};
  const writeOut = (args) => { for (let i = 1; i < args.length; i++) if (/\.(wav|mov|mp4|jpg|png|trj)$/i.test(args[i]) && args[i - 1] !== '-i') { touch(args[i]); const d = args.join(' ').match(/:d=([\d.]+),format=argb/); durs.set(args[i], d ? +d[1] : /\.wav$/.test(args[i]) ? 0.3 : 3); durs.set(args[i].replace('.tmp.mov', ''), 3); } };
  const val = (a, k) => a[a.indexOf(k) + 1];
  function py(args) {
    const name = path.basename(args.find((a) => /\.py$/.test(a)) || ''), json = (f, d) => fs.writeFileSync(f, JSON.stringify(d));
    if (args.includes('-c')) return `PYOK ${path.join(RT, 'x', 'python.exe')}\nFWOK\n`;
    if (name === 'fw_transcribe.py') {
      const a = args.slice(args.findIndex((x) => /\.py$/.test(x)) + 1), W2 = (f) => wavs[f] || { m: { segs: [] }, lo: 0, dur: 1 };
      const rel = (x) => wordsIn(x.m, x.lo, x.lo + x.dur).map((v) => Object.assign({}, v, { s: v.s - x.lo, e: v.e - x.lo }));
      if (a[0] === 'full') { const x = W2(a[1]), sg = x.m.segs.filter((g) => g.s >= x.lo - 0.01 && g.e <= x.lo + x.dur + 0.01); json(a[2], { speech: sg.map((g) => [g.s - x.lo, g.e - x.lo]), quiet: [], unheard: [], quiet_ok: true, lang: 'tr', segs: sg.map((g) => ({ s: g.s - x.lo, e: g.e - x.lo, t: g.words.map((v) => v.w).join(' '), words: g.words.map((v) => Object.assign({}, v, { s: v.s - x.lo, e: v.e - x.lo })) })) }); }
      else { const l = JSON.parse(fs.readFileSync(a[1], 'utf8')); json(a[2], a[0] === 'score' ? { scores: l.map((x) => x.texts.map(() => 0)) } : { lang: 'tr', windows: l.map((x) => ({ words: rel(W2(x.wav)).map((v) => Object.assign({}, v, { s: v.s + (x.lo || 0), e: v.e + (x.lo || 0) })), speech: [] })) }); }
      return 'P 1\n';
    }
    if (name === 'sub_check.py') { json(val(args, '--out'), { fixes: [] }); return ''; }
    if (name === 'moments.py') { const n = JSON.parse(fs.readFileSync(val(args, '--input'), 'utf8')).lines.length, k = Math.min(14, Math.floor(n / 3)); json(val(args, '--out'), { items: Array.from({ length: k }, (_, i) => { const a = Math.floor(i * n / k); return { ilk: a, vurus: a + 1, son: Math.min(n - 1, a + 2), puan: 95 - i * 2, olay: 'kapı açıldı', tur: 'komik', yazi: [['KAPI', 'AÇILDI']], neden: 'komik', oneri: '' }; }) }); return ''; }
    if (name === 'cover_text.py') { json(val(args, '--out'), { items: JSON.parse(fs.readFileSync(val(args, '--input'), 'utf8')).items.map((x) => ({ id: x.id, options: [['KAPI', 'AÇILDI']] })) }); return ''; }
    if (name === 'video_meta.py') { const ch = val(args, '--channel'), g = val(args, '--game'); json(val(args, '--out'), { basliklar: ['KAPI AÇILDI!' + (g ? ` (${g})` : '')], aciklama: fs.readFileSync(val(args, '--template'), 'utf8').replace('{ACIKLAMA}', `Ben ${ch}! ${g}`), bolum_metni: '0:00 Giriş', bolumler: [{ s: 0 }], hashtagler: ch ? ['#' + ch.toLowerCase()] : [], etiket_metni: g }); return ''; }
    return '';
  }
  function ff(args) {
    const inp = val(args, '-i'), m = media[inp];
    if (args.includes('-version')) return { text: 'ffmpeg version 7' };
    if (args[args.length - 1] === inp || (args.length < 6 && args.includes('-hide_banner'))) {
      const d = m ? m.dur : durs.get(inp) || 0.3, c = (d % 60).toFixed(2).padStart(5, '0');
      return { code: 1, err: `  Duration: 00:${String(Math.floor(d / 60)).padStart(2, '0')}:${c}, start: 0\n${m ? '    Stream #0:0: Video: h264, yuv420p, 1920x1080, 30 fps\n' : ''}    Stream #0:1: Audio: aac, 48000 Hz, stereo, fltp\n` };
    }
    const lo = args.includes('-ss') ? +val(args, '-ss') : 0, dur = args.includes('-t') ? +val(args, '-t') : m ? m.dur - lo : 1, last = args[args.length - 1];
    if (last === '-' && args.includes('s16le')) return { buf: m ? pcm(m, lo, Math.min(dur, m.dur - lo)) : Buffer.alloc(3200) };
    if (/loudnorm/.test(args.join(' ')) && args.includes('null')) return { err: '{ "input_i" : "-20", "input_tp" : "-3", "input_lra" : "5", "input_thresh" : "-30", "target_offset" : "0" }' };
    writeOut(args);
    if (/\.wav$/.test(last) && m) wavs[last] = { m, lo, dur };
    return {};
  }
  function spawn(cmd, args) {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), pid: 0, exitCode: null, signalCode: null, killed: false });
    p.stdin.resume();
    let over = false;
    const end = (code) => { if (over) return; over = true; p.exitCode = code; let n = 0; const fin = () => { if (++n === 2) setImmediate(() => p.emit('close', code)); }; p.stdout.on('end', fin); p.stderr.on('end', fin); p.stdout.end(); p.stderr.end(); p.stdout.resume(); p.stderr.resume(); };
    p.kill = () => { p.killed = true; end(1); return true; };
    const base = path.basename(cmd).toLowerCase(), kind = /^py/.test(base) ? path.basename(args.find((a) => /\.py$/.test(a)) || 'python') : /ffmpeg/.test(base) ? 'ffmpeg' : base, run = { kind, args, p };
    runs.push(run);
    const work = () => {
      if (over) return;
      const bad = o.onSpawn && o.onSpawn(run, kit);
      if (over) return;
      if (bad) { p.stderr.write(String(bad)); return end(1); }
      if (kind === 'ffmpeg') { const r = ff(args); if (r.buf) p.stdout.write(r.buf); if (r.text) p.stdout.write(r.text); if (r.err) p.stderr.write(r.err); return end(r.code || 0); }
      if (/\.py$|^python$/.test(kind)) { p.stdout.write(py(args)); return end(0); }
      return end(1);
    };
    if (args.includes('rawvideo')) p.stdin.on('end', work); else setImmediate(work);
    return p;
  }

  // ---------- sayfa ----------
  const document = makeDocument(), store = new Map(), timers = new Set(), wl = {};
  const quiet = (fn) => (f, ms, ...a) => { const h = fn(f, (ms || 0) >= 1000 ? ms : (ms || 0) / 25, ...a);   // kisa beklemeler hizlandirilir
    if (h && h.unref && (ms || 0) >= 1000) h.unref(); timers.add(h); return h; };
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  const proc = { env: { LOCALAPPDATA: LA, SystemRoot: 'C:\\Windows', USERPROFILE: dir, TEMP: path.join(dir, 'tmp') }, pid: 4242, platform: 'win32', versions: process.versions, nextTick: process.nextTick, on() {}, cwd: () => dir, hrtime: process.hrtime };
  const mods = { child_process: { spawn, execFileSync() { throw new Error('yok'); }, execFile: (a, b, c, d) => setImmediate(() => (d || c)(new Error('yok'))), exec() {} },
    os: Object.assign({}, os, { homedir: () => dir, tmpdir: () => path.join(dir, 'tmp'), totalmem: () => 8e9, freemem: () => 4e9 }),
    https: { get() { const r = new EventEmitter(); r.destroy = r.end = r.setTimeout = () => r; setImmediate(() => r.emit('error', new Error('internet yok'))); return r; } } };
  mods.http = mods.https;
  const Image = function () { const im = document.createElement('img'); im.width = im.naturalWidth = 1280; im.height = im.naturalHeight = 720; let src = ''; Object.defineProperty(im, 'src', { get: () => src, set(v) { src = v; setImmediate(() => im.onload && im.onload()); } }); return im; };
  if (o.channel) { store.set('coliez_sub', JSON.stringify({ name: o.channel })); store.set('coliez_channel_info', JSON.stringify({ ad: o.channel, kulp: '@' + o.channel.toLowerCase() })); store.set('coliez_channel', '@' + o.channel.toLowerCase()); }
  for (const [k, v] of Object.entries(o.store || {})) store.set(k, v);
  const win = { document, localStorage, Image, console: { log() {}, warn() {}, error() {}, info() {} }, Buffer, process: proc, URL, URLSearchParams, performance, TextDecoder, TextEncoder, navigator: { language: 'tr-TR', userAgent: 'x' }, location: { href: 'file:///', reload() {} }, innerWidth: 400, innerHeight: 800, devicePixelRatio: 1,
    Event: class { constructor(type, x) { Object.assign(this, { type }, x); } preventDefault() {} stopPropagation() {} }, require: (n) => mods[n] || require(n), setTimeout: quiet(setTimeout), clearTimeout, setInterval: (f, ms) => { const h = setInterval(f, ms); h.unref(); timers.add(h); return h; }, clearInterval, setImmediate, queueMicrotask,
    requestAnimationFrame: (f) => { const h = setTimeout(() => f(performance.now()), 5); timers.add(h); return h; }, cancelAnimationFrame: clearTimeout, getComputedStyle: () => ({ getPropertyValue: () => '' }), matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), addEventListener(n, f) { (wl[n] = wl[n] || []).push(f); }, removeEventListener() {},
    cep: { fs: {} }, __adobe_cep__: { getSystemPath: () => 'file:///' + ROOT.replace(/\\/g, '/'), evalScript: (c, cb) => setImmediate(() => { const r = /^\$\.evalFile/.test(c) ? 'undefined' : W.eval(c); if (cb) cb(r); }), addEventListener() {} } };
  for (const n of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver']) win[n] = class { observe() {} unobserve() {} disconnect() {} };
  win.Option = function (text, value) { const e = document.createElement('option'); e.textContent = text; e.setAttribute('value', value === undefined ? text : value); return e; };
  win.AudioContext = undefined; win.window = win; win.self = win;
  vm.createContext(win);
  for (const s of CODE) s.runInContext(win);
  // panel cizimi yuzlerce kare uretir: sureye etkisi olmasin
  const render = win.ACSUBPANEL.render;
  win.ACSUBPANEL.render = async (x) => { if (o.realPanel) return render(x); runs.push({ kind: 'panel', args: [x.out, x.name] }); touch(x.out); durs.set(x.out, 3); return 3; };
  const $ = (id) => document.getElementById(id);
  const kit = { W, $, win, store, runs, main, others, dir, out, media, mains, document, seqs: () => W.seqs, active: () => W.active };
  const set = (map) => { for (const [k, v] of Object.entries(map)) { const e = $(k); if (!e) throw new Error('yok: ' + k); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new win.Event('change')); } };
  await new Promise((r) => setTimeout(r, 30));
  set(Object.assign({ method: 'fast', vr_n: '3', th_n: '3' }, o.set));
  kit.set = set;
  kit.report = () => [...$('all_report').children].filter((r) => r.classList.contains('arow')).map((r) => ({ ok: r.classList.contains('ok'), name: r.querySelector('b').textContent, msg: r.children[1].childNodes[1].textContent }));
  kit.sum = () => { const s = $('all_report').querySelector('.asum'); return s ? s.textContent : ''; };
  kit.log = () => $('log').textContent;
  kit.files = (sub = '') => { const res = []; const go = (d) => { for (const n of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const f = path.join(d, n.name); if (n.isDirectory()) go(f); else res.push(path.relative(out, f)); } }; go(path.join(out, sub)); return res; };
  // Oyun sorusu acilirsa cevap verilir (null: "Adsiz devam et")
  $('gamebox').classList.add = function (c) { if (!$('gamebox')._cls.includes(c)) $('gamebox')._cls.push(c); if (c === 'show') { kit.asked = (kit.asked || 0) + 1; setImmediate(() => { if (o.game) $('ga_name').value = o.game; (o.game ? $('ga_ok') : $('ga_skip')).onclick(); }); } };
  const before = () => new Map(W.seqs.map((q) => [q, W.photo(q)]));
  kit.run = async () => {
    kit.before = before();
    await win.ACALL.runAll();
    await new Promise((r) => setTimeout(r, 20));
    return kit.report();
  };
  // Benzetim bitince acik zamanlayici kalmasin
  t.after(() => timers.forEach((h) => { clearTimeout(h); clearInterval(h); }));
  return kit;
}
module.exports = { panel, STEP, TALK, wordsIn };

if (require.main === module) {
  test('the whole panel loads without a single error', async (t) => {
    const k = await panel(t);
    assert.ok(k.win.ACALL && k.win.ACTHUMB && k.win.ACMETA && k.win.ACCALLS && k.win.ACSHCOVER, 'every module is there');
    assert.match(k.log(), /hazır/);
  });
}
