'use strict';
// Kapak cizdirme (js/paint.js), yapay zekasiz: durdurma, ara verme, atilan resim, bakilamayan kare
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '../js/paint.js'), 'utf8');
const MODELS = ['bin/sd-cli.exe', 'models/flux2-klein-4b-Q4_K_M.gguf', 'models/qwen3-4b-Q4_K_M.gguf', 'models/flux2-vae.safetensors', 'models/yolox_s.onnx'];

// opt.draw(is, no) -> ['resim' | 'duz'...]: her cizim isinde biten resimler; opt.people(st) -> kisi tanimanin ciktisi
function lab(t, opt = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'çizim ş_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  MODELS.forEach((f) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), ''); });
  const st = { cancel: false, busy: true }, logs = [], jobs = [];
  const canvas = () => {
    const c = { width: 10, height: 10, src: null };
    c.toDataURL = () => 'data:,eA==';
    c.getContext = () => ({ drawImage(im) { c.src = im; }, getImageData: (x, y, w, h) => { const d = new Uint8ClampedArray(w * h * 4), im = c.src && c.src.src && c.src.src.from ? c.src.src : c.src, flat = /duz/.test((im && im.kind) || ''); for (let i = 0; i < d.length; i++) d[i] = flat ? 90 : (i >> 2) % 2 ? 220 : 20; return { data: d }; } });
    return c;
  };
  function Image() { this.width = this.naturalWidth = 100; this.height = this.naturalHeight = 56; Object.defineProperty(this, 'src', { set(v) { this.from = v; const f = v.split('?')[0]; setImmediate(() => { if (!fs.existsSync(f)) return this.onerror(); this.kind = fs.readFileSync(f, 'utf8'); this.onload(); }); } }); }
  const A = { T: (x) => x, log: (m) => logs.push(m), isBusy: () => st.busy, isCancelled: () => st.cancel, fileUrlOf: (f) => f, outDir: () => root,
    runProc: async () => { if (opt.people) return { code: 0, text: opt.people(st) }; return { code: 0, text: '' }; } };
  const studio = { P: { paint: () => root, mainPy: () => 'py', script: (n) => n, llama: () => 'l', llm: () => 'm' },
    run: async (py, args, a, b, onEvent) => {
      const file = args[args.indexOf('--input') + 1], job = JSON.parse(fs.readFileSync(file, 'utf8'));
      jobs.push(job);
      const out = opt.draw ? opt.draw(job, jobs.length) : job.items.map(() => 'resim');
      out.forEach((kind, i) => { if (kind === 'ara') return onEvent({ asama: 'ara' }); fs.writeFileSync(path.join(path.dirname(file), job.items[i].out), kind); onEvent({ asama: job.items[0].find ? 'karakter' : 'kapak_resmi', sira: i + 1, toplam: job.items.length }); });
    } };
  const win = { ACF: A, ACCOVERSTYLE: require('../js/coverstyle.js'), ACSCENETEXT: {}, ACSUBJECT: require('../js/subject.js'), ACSTUDIO: studio };
  vm.runInContext(SRC, vm.createContext({ window: win, document: { getElementById: () => null, createElement: canvas }, Image, require, process, Buffer, localStorage: { getItem: () => null }, console, setImmediate }));
  const img = () => ({ width: 100, height: 56 });
  const paint = async (n) => { const got = []; const count = await win.ACPAINT.paint(Array.from({ length: n }, () => ({ img: img(), look: 'aksiyon', seed: 1 })), { onDone: (i) => got.push(i) }); return { got, count }; };
  return { st, logs, jobs, paint, P: win.ACPAINT, root, img };
}

test('stop pressed while people are being looked for: no drawing starts', async (t) => {
  const p = lab(t, { people: (st) => { st.cancel = true; return ''; } });
  await assert.rejects(p.paint(2), (e) => e.cancelled === true);
  assert.strictEqual(p.jobs.length, 0);
});
test('a stop left over from a finished job does not block drawing one cover again', async (t) => {
  const p = lab(t);
  p.st.cancel = true; p.st.busy = false;
  assert.deepStrictEqual(await p.paint(1), { got: [0], count: 1 });
  const q = lab(t, { draw: () => { throw new Error('bellek'); } });
  q.st.cancel = true; q.st.busy = false;
  assert.strictEqual((await q.paint(1)).count, 0, 'an ordinary failure is not reported as a stop');
});
test('a single picture that comes out flat is tried once more with another seed', async (t) => {
  const p = lab(t, { draw: (job, no) => job.items.map(() => (no === 1 ? 'duz' : 'resim')) });
  assert.strictEqual((await p.paint(1)).count, 1);
  assert.strictEqual(p.jobs.length, 2);
  assert.notStrictEqual(p.jobs[1].items[0].seed, 1);
  const q = lab(t, { draw: () => [] });   // hic resim cikmadi: bosuna yeniden denenmez
  assert.strictEqual((await q.paint(1)).count, 0);
  assert.strictEqual(q.jobs.length, 1);
});
test('a pause for the chat during the second try does not lose the cover', async (t) => {
  const p = lab(t, { draw: (job, no) => (no === 1 ? ['resim', 'duz'] : no === 2 ? ['ara'] : ['resim']) });
  const r = await p.paint(2);
  assert.strictEqual(r.count, 2);
  assert.deepStrictEqual(r.got.sort(), [0, 1]);
});
test('the work folder cannot be used while looking for people: covers stay as they are, nothing is thrown', async (t) => {
  const p = lab(t);
  fs.writeFileSync(path.join(p.root, 'work'), 'klasor degil');
  assert.strictEqual((await p.paint(2)).count, 0);
  assert.ok(p.logs.length > 0);
});
test('a shot without people is never drawn with the prompt for people, and an added person is thrown away', async (t) => {
  let looks = 0;
  const p = lab(t, { people: () => (looks++ ? 'KISI {"i":0,"people":[{"x":0.3,"y":0.2,"w":0.2,"h":0.6,"p":0.9}]}\n' : 'KISI {"i":0,"people":[]}\n') });
  const r = await p.paint(1);
  assert.ok(p.jobs.length === 2 && p.jobs.every((j) => j.items[0].empty === true && !j.items[0].mask));
  assert.strictEqual(r.count, 0);
});
