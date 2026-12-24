// node --test tests/panelguard.test.js : odak bekcisi, hata kaydi maskesi, guc modu maskesi
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const cp = require('child_process');
const { EventEmitter } = require('events');

const el = () => ({ textContent: '', addEventListener() {}, style: {} });
const load = (file, win) => {
  const keep = { window: global.window, document: global.document, localStorage: global.localStorage };
  const box = Object.assign({ addEventListener() {} }, win);
  global.window = box;
  global.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null };
  global.localStorage = box.localStorage || { length: 0, key: () => null, getItem: () => null };
  delete require.cache[require.resolve(file)];
  require(file);
  return { box, done: () => Object.assign(global, keep) };
};

test('focus: old watcher ending late does not make the new one forgotten', { skip: process.platform !== 'win32' }, () => {
  const made = [], real = cp.spawn;
  cp.spawn = () => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.killed = false; p.kill = () => { p.killed = true; }; made.push(p); return p; };
  const { box, done } = load('../js/focus.js');
  try {
    box.ACFOCUS.start(); box.ACFOCUS.stop();   // is bitti
    box.ACFOCUS.start();                       // hemen yeni is
    made[0].emit('exit', 0);                   // eski surec simdi kapandi
    assert.equal(box.ACFOCUS.running(), true);
    box.ACFOCUS.stop();
    assert.equal(made[1].killed, true);
  } finally { cp.spawn = real; done(); }
});

test('diag: user name never reaches the report, however the path is written', async () => {
  const home = os.homedir(), user = home.split(/[\\/]/).pop();
  const v = JSON.stringify({ a: home + '\\Videos', b: home.replace(/\\/g, '/') + '/x', c: 'C:\\Users\\ELIFYI~1\\AppData' });
  const log = el();
  log.textContent = 'file:///C:/Users/' + encodeURIComponent('Çağrı Ş') + '/a.mp4 ' + home + ' https://youtube.com/users/x';
  const { box, done } = load('../js/diag.js', {
    localStorage: { length: 1, key: () => 'ayar', getItem: () => v },
    ACF: { $: (id) => (id === 'log' ? log : null), T: (s) => s, log() {}, evalJSX: async () => '', detectEngine: async () => null, ffmpegPath: () => 'x', runProc: async () => ({ text: '' }) }
  });
  try {
    const text = await box.ACDIAG.build();
    assert.ok(!new RegExp('Users[\\\\/]+' + user, 'i').test(text), 'kullanici adi raporda');
    assert.ok(!/%C3%87a|ELIFYI/.test(text));
    assert.ok(text.includes('https://youtube.com/users/x'));
  } finally { done(); }
});

test('diag: channel is not written, and a stuck Premiere does not block the report', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { box, done } = load('../js/diag.js', {
    localStorage: { length: 1, key: () => 'coliez_channel_info', getItem: () => '{"ad":"GizliKanal"}' },
    ACF: { $: () => el(), T: (s) => s, log() {}, evalJSX: () => new Promise(() => {}), detectEngine: () => new Promise(() => {}), ffmpegPath: () => 'x', runProc: async () => ({ text: '' }) }
  });
  try {
    let text = null;
    box.ACDIAG.build().then((r) => { text = r; });
    for (let i = 0; i < 40 && !text; i++) { t.mock.timers.tick(20000); await new Promise((r) => setImmediate(r)); }
    assert.ok(text && !text.includes('GizliKanal'));
  } finally { done(); }
});

test('power: jobs started together share one helper process', { skip: process.platform !== 'win32' }, (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const real = cp.spawn, runs = [];
  cp.spawn = (exe, args) => { runs.push(args[args.length - 1]); return new EventEmitter(); };
  const { box, done } = load('../js/power.js');
  try {
    const kid = (pid, exitCode) => ({ pid, exitCode, killed: false });
    [kid(11, null), kid(12, null), kid(13, 0)].forEach(box.ACPOWER.track);
    t.mock.timers.tick(1500); t.mock.timers.tick(300);
    assert.equal(runs.length, 1);
    assert.ok(runs[0].includes('@(11,12)'));
    box.ACPOWER.track(kid(14, null)); t.mock.timers.tick(1500); t.mock.timers.tick(300);
    assert.ok(runs.length === 2 && runs[1].includes('@(14)'));
  } finally { cp.spawn = real; done(); }
});

test('power: full mode uses every core, gentle mode the upper half', { skip: process.platform !== 'win32' }, () => {
  const { box, done } = load('../js/power.js');
  done();
  const m = (n) => { const r = box.ACPOWER._masksFor(n); return [BigInt.asUintN(64, BigInt(r.allMask)), BigInt.asUintN(64, BigInt(r.gentleMask))]; };
  const bits = (x) => x.toString(2).replace(/0/g, '').length;
  for (const n of [1, 2, 4, 12, 16, 31, 32, 48, 64]) {
    const [all, gentle] = m(n);
    assert.equal(bits(all), n, n + ' cekirdek');
    assert.equal(bits(gentle), Math.max(1, Math.floor(n / 2)));
    assert.equal(gentle & all, gentle);
  }
});
