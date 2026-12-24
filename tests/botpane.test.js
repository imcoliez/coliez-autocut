// Sohbet ekrani ve is sirasi (js/bot.js, js/studio.js): sahte panelde calistirilir
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', 'js'), tick = (ms) => new Promise((r) => setTimeout(r, ms || 5));

class El {
  constructor(tag) { this.tagName = tag; this.kids = []; this.style = {}; this.dataset = {}; this.value = ''; this.own = ''; const c = new Set(); this.classList = { add: (...x) => x.forEach((y) => c.add(y)), remove: (...x) => x.forEach((y) => c.delete(y)), contains: (x) => c.has(x), toggle: (x, on) => { if (on === undefined ? !c.has(x) : on) c.add(x); else c.delete(x); } }; }
  set textContent(t) { this.kids.forEach((k) => { k.parent = null; }); this.kids = []; this.own = String(t); }
  get textContent() { return this.own + this.kids.map((k) => k.textContent).join(''); }
  get innerText() { return this.textContent; }
  appendChild(k) { k.parent = this; this.kids.push(k); return k; }
  append(...ks) { ks.forEach((k) => this.appendChild(k)); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  get isConnected() { let x = this; while (x.parent) x = x.parent; return !!x.root; }
  setAttribute() {} addEventListener() {} focus() {} select() {} replaceWith() {} closest() { return null; } querySelector() { return null; } querySelectorAll() { return []; }
}
function world() {
  const ids = {}, store = {}, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-test-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const $ = (id) => ids[id] || (ids[id] = Object.assign(new El('div'), { root: true }));
  const document = { getElementById: $, createElement: (t) => new El(t), createElementNS: (n, t) => new El(t), querySelector: () => new El('x'), querySelectorAll: () => [], documentElement: new El('html') };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const window = { document, localStorage, addEventListener() {}, matchMedia: () => ({ matches: true }), ACF: { $, T: (s) => s, log() {}, isBusy: () => false, outDir: () => dir, extDir: () => dir, setProgress() {} } };
  const load = (f, more) => vm.runInNewContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), Object.assign({ window, document, localStorage, require, process, console, setTimeout, clearTimeout, setInterval, clearInterval, navigator: { onLine: true }, performance, Image: class {} }, more));
  return { window, $, dir, store, load };
}
function chat() {
  const w = world(), talks = [], W = w.window;
  Object.assign(W, { ACBOTCORE: require('../js/bot-core.js'), ACBOTACTS: Object.assign({}, require('../js/bot-acts.js'), { collect: () => [], prepare: (j) => j.map((x) => ({ id: x.id, name: x.id, deger: '' })), runOne: () => new Promise((r) => { w.jobDone = () => r({ ok: true, text: '' }); }) }), ACQUICK: { reply: () => '' },
    ACTYPE: { make: () => ({ stop() {}, end: (t, f) => f(), to() {} }) }, ACCLEAN: { chats: () => { w.wiped = (w.wiped || 0) + 1; } }, ACPRE: { state: () => new Promise((r) => { w.seen = () => r(null); }), answer: () => '', text: () => '' },
    ACSTUDIO: { P: { mainPy: () => 'py', script: (n) => n, llama: () => 'l', llm: () => 'm' }, channelInfo: () => null, chatting() {}, isRunning: () => true, hasModel: () => true, run: (py, a) => new Promise((res) => talks.push({ a, res })) } });
  w.load('bot.js');
  return Object.assign(w, { talks, bot: W.ACBOT, saved: () => JSON.parse(w.store.coliez_bot_sohbetler || '[]') });
}

test('cevap yazılırken bütün sohbetler silinince silinen sohbet geri gelmez, dur işareti betik kapanınca temizlenir', async () => {
  const w = chat(); w.bot.show(true); w.bot.ask('bana uzun bir hikaye anlat'); w.seen(); await tick();
  assert.equal(w.talks.length, 1); assert.equal(w.saved().length, 1);
  w.$('bot_wipe').onclick();
  assert.deepEqual(w.saved(), []); assert.equal(w.wiped, undefined);
  w.talks[0].res(null); await tick();
  assert.deepEqual(w.saved(), []); assert.equal(w.wiped, 1);
});
test("Premiere'e bakılırken gelen ikinci mesaj ikinci cevabı başlatmaz; sohbet değişirse cevap yanlış sohbete yazılmaz", async () => {
  const w = chat(); w.bot.show(true); w.bot.ask('bana uzun bir hikaye anlat'); const first = w.seen; w.bot.ask('bir de fıkra anlat'); first(); await tick();
  assert.equal(w.talks.length, 1);
  const v = chat(); v.bot.show(true); v.bot.ask('bana uzun bir hikaye anlat'); v.$('bot_new').onclick(); v.seen(); await tick();
  assert.equal(v.talks.length, 0); assert.equal(v.bot.running(), false);
});
test('iş sürerken panel kapatılıp sohbet değiştirilse de sonuç kartı görünür', async () => {
  const w = chat(); w.bot.show(true); w.bot.ask('10 kapak yap'); await tick();
  w.$('bot_list').textContent = '';   // sohbetten cikilip donuldu
  w.jobDone(); await tick();
  assert.match(w.$('bot_list').textContent, /hallettim/);
});

test('kapak çizimi başlarken sırada soru varsa çizim hemen ara verir', async () => {
  const w = world(), W = w.window, EV = require('events'), procs = [];
  fs.mkdirSync(path.join(w.dir, 'work', 'k1'), { recursive: true });
  const spawn = (exe, args) => { const p = Object.assign(new EV(), { args, stdout: new EV(), stderr: new EV(), kill() {} }); if (!/taskkill/.test(exe)) procs.push(p); return p; };
  for (const f of ['python.txt', 'llama.txt', 'llm_model.txt']) { fs.mkdirSync(path.join(w.dir, 'ColiezAutoCut', 'runtime'), { recursive: true }); fs.writeFileSync(path.join(w.dir, 'ColiezAutoCut', 'runtime', f), __filename); }
  W.ACSTUDIOCORE = require('../js/studio-core.js');
  w.load('studio.js', { process: { env: { LOCALAPPDATA: w.dir }, pid: 1 }, setTimeout: () => 0, require: (m) => (m === 'child_process' ? { spawn } : require(m)) });
  const run = W.ACSTUDIO.run, end = (i) => { procs[i].emit('close', 0); return tick(); }, ara = path.join(w.dir, 'work', 'k1', 'ara');
  run('py', ['video_meta.py']); run('py', ['paint.py', '--root', w.dir, '--work', 'work/k1']); run('py', ['bot.py']); await tick();
  assert.equal(procs.length, 1); assert.ok(!fs.existsSync(ara));
  await end(0); assert.match(procs[1].args.join(' '), /paint\.py/); assert.ok(fs.existsSync(ara));
  await end(1); assert.match(procs[2].args.join(' '), /bot\.py/);
  await end(2); fs.unlinkSync(ara);
  run('py', ['paint.py', '--root', w.dir, '--work', 'work/k1']); await tick(); assert.ok(!fs.existsSync(ara), 'bekleyen soru yokken ara verilmez');
});
