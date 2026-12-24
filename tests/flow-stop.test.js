'use strict';
// "Hepsini yap" durdurma, duraklatma ve hata: her adimda denenir (flow-kit.test.js).
const test = require('node:test'), assert = require('node:assert');
const { panel } = require('./flow-kit.test.js');
const SAY = { 10: 'ya siktir git buradan hemen şimdi çabuk', 20: 'kanala abone olmayı unutmayın lütfen teşekkürler arkadaşlar' };
const same = (k, qs, at) => qs.forEach((q) => assert.strictEqual(k.W.photo(q), k.before.get(q), `${at}: ${q.name} değişmiş`));
const FAST = { all_thumb: false, all_shcover: false };   // kapak cizimi yavas; o adim flow.test.js'te
const SET = ['src', 'subs', 'cens', 'backup', 'method', 'all_cut', 'subedit', 'censreview'];
const values = (k) => SET.map((id) => { const e = k.$(id); return e.type === 'checkbox' ? e.checked : e.value; });
// Adimin basladigi an: Premiere cagrisi ya da surec
const STEPS = { 'dinleme': { run: 'fw_transcribe.py' }, 'yeni sequence': { call: /^importXml/ }, 'sansür': { call: /^censorChunk/ }, 'fragman': { call: /^toolTeaser/ }, 'abone paneli': { call: /^toolPlace/ }, 'karartma': { call: /^toolEdgeFades/ }, 'an seçimi': { run: 'moments.py' }, 'açıklama': { run: 'video_meta.py' } };
function hook(o, step, act) {
  let done = false;
  const go = (k) => { if (!done) { done = true; act(k); } };
  return { opts: Object.assign({}, o, { onSpawn: (r, k) => { if (step.run === r.kind) go(k); } }), arm: (k) => { k.W.onCall = (c) => { if (step.call && step.call.test(c)) go(k); }; }, hit: () => done };
}

for (const [name, step] of Object.entries(STEPS)) {
  test(`stop at "${name}": honest report, settings back, original untouched, next run works`, async (t) => {
    const h = hook({ channel: 'Deniz', say: SAY, set: FAST }, step, (k) => k.$('all_stop').onclick()), k = await panel(t, h.opts), was = values(k);
    h.arm(k);
    await k.run(); k.W.onCall = null;
    assert.ok(h.hit(), 'adıma gelindi');
    same(k, [k.main, ...k.others], name);
    assert.doesNotMatch(k.sum(), /Hepsi bitti/);
    assert.deepStrictEqual(values(k), was, 'ayarlar geri geldi');
    assert.deepStrictEqual(k.W.problems, []);
    assert.strictEqual(k.$('all_go').disabled, false);
    const n = k.runs.length;
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(k.runs.length, n, 'durduktan sonra arkada iş başlamaz');
    k.W.active = k.main;
    await k.run();
    assert.match(k.sum(), /Hepsi bitti/, k.log().slice(-900));
    same(k, k.others, name);
  });
  test(`pause at "${name}", open another sequence, resume: finishes on the right video`, async (t) => {
    const h = hook({ channel: 'Deniz', say: SAY, set: FAST }, step, (k) => { k.$('all_pause').onclick(); setTimeout(() => { k.W.active = k.others[0]; k.$('all_pause').onclick(); }, 150); }), k = await panel(t, h.opts);
    h.arm(k);
    await k.run(); k.W.onCall = null;
    assert.ok(h.hit());
    assert.match(k.sum(), /Hepsi bitti/, k.log().slice(-900));
    same(k, [k.main, ...k.others], name);
    assert.deepStrictEqual(k.W.problems, []);
  });
}

const FAILS = { 'Sansür': /^censorChunk/, 'Başa fragman': /^toolTeaser/, 'Abone paneli': /^toolPlace/, 'Karartma': /^toolEdgeFades/ };
for (const [name, rx] of Object.entries(FAILS)) {
  test(`"${name}" fails: it says so and the later steps still run`, async (t) => {
    const k = await panel(t, { channel: 'Deniz', say: SAY, set: FAST, failCall: (c) => rx.test(c) && 'ERR|deneme hatası' });
    await k.run();
    const rows = k.report(), bad = rows.filter((r) => !r.ok);
    assert.ok(bad.length >= 1 && bad.some((r) => new RegExp(name, 'i').test(r.name + r.msg)), JSON.stringify(rows));
    assert.doesNotMatch(k.sum(), /✔ Hepsi bitti/);
    for (const later of ['Shorts', 'Tam altyazı', 'Başlık ve açıklama']) assert.ok(rows.some((r) => r.name === later && r.ok), later + ' ' + JSON.stringify(rows));
    same(k, [k.main, ...k.others], name);
  });
}
for (const [name, kind] of [['Shorts', 'moments.py'], ['Başlık', 'video_meta.py']]) {
  test(`${kind} crashes: the rest is finished, no false success`, async (t) => {
    const k = await panel(t, { channel: 'Deniz', say: SAY, onSpawn: (r) => r.kind === kind && 'deneme hatası' });
    await k.run();
    const rows = k.report();
    assert.ok(rows.some((r) => r.name === 'Kapak' && r.ok) && rows.some((r) => r.name === 'Tam altyazı' && r.ok), JSON.stringify(rows));
    if (kind === 'video_meta.py') assert.ok(rows.some((r) => /Başlık/.test(r.name) && !r.ok), JSON.stringify(rows));
  });
}
