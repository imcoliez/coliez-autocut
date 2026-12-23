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
