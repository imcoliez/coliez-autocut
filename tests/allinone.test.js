'use strict';
// "Hepsini yap" raporu dogru olmali: yapilmayan sansur / altyazi yapildi denmez, adimlar baska videoya islenmez
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '../js/allinone.js'), 'utf8');

function panel(on, opt = {}) {
  const els = {}, calls = [], logs = [];
  const mk = (id) => ({ id, type: /^(all_(cut|cens|tlsubs|srt|zoom|teaser|calls|fade|shorts|thumb|meta|review|submask|teasersub|teaserflash)|subs|cens|subedit|censreview|fillreview|submask|vr_mask|backup|vr_cover|all_shcover)$/.test(id) ? 'checkbox' : 'text',
    checked: false, value: '10', textContent: '', className: '', disabled: true, style: {}, kids: [], classList: { add() {}, remove() {}, toggle() {} }, closest: () => null, on: {}, addEventListener(n, f) { (this.on[n] = this.on[n] || []).push(f); }, dispatchEvent(e) { (this.on[e.type] || []).forEach((f) => f(e)); }, appendChild(c) { this.kids.push(c); } });
  const $ = (id) => els[id] || (els[id] = mk(id));
  $('src').value = 'a1'; $('backup').checked = true;
  for (const k of on) $('all_' + k).checked = true;
  const st = { busy: false, cancel: false, seq: 'S1', info: { cut: false, censor: 0, teaser: false, subs: false, captions: 0 }, len: { S1: 2146, S2: 5 } };
  const T = (x) => x;
  $('stop').onclick = () => { st.cancel = true; };
  $('censfind').onclick = async () => { calls.push('censfind'); $('censstat').className = 'jobstat ok'; $('censstat').textContent = '✔ 2 küfür bulundu · 3 sn'; $('censapply').disabled = false; };
  $('censapply').onclick = async () => { calls.push('censapply@' + st.seq); };
  $('subonly').onclick = async () => { calls.push('subonly'); $('substat').className = 'jobstat ok'; };
  $('ed_go').onclick = async () => { if (st.busy) return; calls.push('fade@' + st.seq); $('ed_stat').className = 'jobstat ok'; $('ed_stat').textContent = '✔ tamam'; };
  const A = { $, T, baseVideoName: (n) => n, log: (m) => logs.push(m), fmt: String, ytTime: String, S: {}, D: {}, isBusy: () => st.busy, isCancelled: () => st.cancel, resetCancel: () => { st.cancel = false; },
    preflight: async () => ({ ok: true }), aiSoon() {}, closeModal() {}, playDone() {}, setAutoStreams() {},
    backupOnce: async (id) => { calls.push('backup'); return 'OK'; },
    runOneClick: async () => { calls.push('cut'); return opt.cut ? opt.cut({ $, st }) : { type: 'ok', none: true, msg: 'Kesilecek yer yok' }; },
    ensureSeq: async (id) => { if (!id || st.seq === id) return; calls.push('open ' + id); if (opt.cannotOpen) throw new Error('acilamadi'); st.seq = id; },
    checkCutLength: async (want) => { if (Math.abs(st.len[st.seq] - want) > 3) throw new Error('kesilmis degil'); },
    sourceJob: async (fn) => { st.busy = true; try { await fn({ clips: [], info: { seqId: opt.fetchSeq || st.seq } }); } catch (e) { /* step raporlar */ } st.busy = false; },
    evalJSX: async (c) => {
      if (/^toolWorkInfo/.test(c)) return JSON.stringify(Object.assign({ name: 'v', seqId: st.seq }, st.info));
      if (/^getSeqFormat/.test(c)) return JSON.stringify({ name: st.name || 'v' });
      return '';
    } };
  const el = (tag, cls, text) => ({ cls, text, kids: [], appendChild(c) { this.kids.push(c); } });
  const U = Object.assign({ bindPrefs() {}, showVal() {}, el, punchZoom: async () => { calls.push('zoom@' + st.seq); if (opt.zoom) await opt.zoom({ $, st }); return { n: 1 }; } }, opt.U);
  const win = Object.assign({ ACF: A, ACTOOLS_UI: U }, opt.win);
  const sb = { window: win, document: { body: { classList: { add() {}, remove() {} } }, querySelectorAll: () => [], createTextNode: (t) => ({ text: t }) }, localStorage: { getItem: () => opt.caps || null }, require, console, setTimeout, Date };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const rows = () => { const n = []; const box = $('all_report'); for (const r of box.kids.filter((x) => /^arow/.test(x.cls)).slice(-20)) n.push([r.kids[1].kids[0].text, / ok/.test(r.cls), r.kids[1].kids[1].text]); return n; };
  Object.defineProperty($('all_report'), 'textContent', { set() { this.kids = []; }, get: () => '' });
  return { run: () => win.ACALL.runAll(), calls, rows, $, st, logs };
}
const find = (p, n) => p.rows().find((r) => r[0] === n);

test('nothing to cut: censor and subtitles still run, after one backup', async () => {
  const p = panel(['cut', 'cens', 'tlsubs']);
  await p.run();
  assert.deepStrictEqual(p.calls, ['cut', 'backup', 'censfind', 'censapply@S1', 'subonly']);
  assert.ok(find(p, 'Kesim')[1]);
  assert.ok(find(p, 'Sansür'));
});
const doneCut = (f) => ({ $, st }) => { st.seq = 'S2'; f({ $, st }); return { type: 'ok', seqId: 'S2', end: 5, stats: { before: 9, after: 5, nS: 1, nF: 0, nB: 0 } }; };
test('after a cut: failed censor and missing subtitles are reported', async () => {
  const p = panel(['cut', 'cens', 'tlsubs'], { cut: doneCut(({ $ }) => { $('censinfo').textContent = '2'; $('censapply').disabled = false; }) });
  await p.run();
  assert.deepStrictEqual(p.rows().map((r) => [r[0], r[1]]), [['Kesim', true], ['Sansür', false], ['Altyazı (timeline)', false]]);
});
test('after a cut: speech that could not be heard is not reported as censored', async () => {
  const p = panel(['cut', 'cens'], { cut: doneCut(() => {}) });
  p.$('censinfo').textContent = 'eski liste';
  await p.run();
  assert.strictEqual(find(p, 'Sansür')[1], false);
});
test('after a cut: everything done gives one ok row', async () => {
  const p = panel(['cut', 'cens', 'tlsubs'], { cut: doneCut(({ $, st }) => { $('censinfo').textContent = 'Küfür bulunamadı.'; st.info.subs = true; }) });
  await p.run();
  assert.deepStrictEqual(p.rows().map((r) => [r[0], r[1]]), [['Kesim + sansür + altyazı', true]]);
});
test('another sequence opened meanwhile: the next step goes back to the right video', async () => {
  const p = panel(['zoom', 'fade'], { zoom: ({ st }) => { st.seq = 'OTHER'; } });
  await p.run();
  assert.deepStrictEqual(p.calls, ['backup', 'zoom@S1', 'open S1', 'fade@S1']);
});
test('the sequence cannot be opened again: remaining steps do not touch the other video', async () => {
  const p = panel(['zoom', 'fade'], { cannotOpen: true, zoom: ({ st }) => { st.seq = 'OTHER'; } });
  await p.run();
  assert.ok(!p.calls.some((c) => /^fade/.test(c)));
  assert.strictEqual(find(p, 'Durdu')[1], false);
});
test('a job the user started during the pause is waited for, not reported as done', async () => {
  const p = panel(['zoom', 'fade'], { zoom: ({ $ }) => { $('ed_stat').className = 'jobstat ok'; $('ed_stat').textContent = '✔ eski'; $('all_pause').onclick(); } });
  const r = p.run();
  await new Promise((x) => setTimeout(x, 60));
  p.st.busy = true;
  p.$('all_pause').onclick();
  setTimeout(() => { p.st.busy = false; p.st.cancel = true; }, 100);   // kullanici kendi isini durdurdu
  await r;
  assert.ok(p.calls.includes('fade@S1'));
  assert.ok(find(p, 'Karartma')[1]);
});
test('stop: the title writer is settled before a new run can start', async () => {
  let settled = false;
  const p = panel(['shorts', 'meta'], { U: { findVr: async () => [{ on: true }], exportList: async (i, r, h) => { h.ready(); p.$('all_stop').onclick(); throw new Error('x'); } },
    win: { ACSTUDIO: { P: { llama: () => 'gpu' } }, ACMETA: { make: () => new Promise((res) => setTimeout(() => { settled = true; res('ok'); }, 80)) } } });
  await p.run();
  assert.ok(settled);
});

// Gercek olay: 35:46'lik video kesildi, yeni sequence olustu ama eski uzun sequence acik kaldi ve her adim ona islendi
test('after a cut every step works on the sequence the cut reported, not on the one that is open', async () => {
  const p = panel(['cut', 'zoom', 'fade'], { cut: (o) => { const r = doneCut(() => {})(o); o.st.seq = 'S1'; return r; }, zoom: ({ st }) => { st.seq = 'S1'; } });
  await p.run();
  assert.deepStrictEqual(p.calls, ['cut', 'open S2', 'zoom@S2', 'open S2', 'fade@S2']);
});
test('the reported sequence is as long as the uncut one: nothing more is done and the cut is not called ok', async () => {
  const p = panel(['cut', 'cens', 'zoom', 'fade'], { cut: (o) => { const r = doneCut(() => {})(o); o.st.len.S2 = 2146; return r; } });
  await p.run();
  assert.deepStrictEqual(p.calls, ['cut']);
  assert.deepStrictEqual(p.rows().map((r) => r[1]), [false, false]);
});
test('the cut sequence cannot be opened, or the cut does not say which one it made: the original is left alone', async () => {
  for (const o of [{ cannotOpen: true, cut: ({ $, st }) => { const r = doneCut(() => {})({ $, st }); st.seq = 'S1'; return r; } }, { cut: () => ({ type: 'ok', stats: null }) }, { cut: () => null }]) {
    const p = panel(['cut', 'zoom', 'fade'], o);
    await p.run();
    assert.ok(!p.calls.some((c) => /^(zoom|fade)/.test(c)), String(p.calls));
    assert.ok(p.rows().every((r) => !r[1]));
  }
});
test('clips read from another sequence are never used by a step', async () => {
  const p = panel(['zoom'], { fetchSeq: 'OTHER' });
  await p.run();
  assert.ok(!p.calls.some((c) => /^zoom/.test(c)));
  assert.strictEqual(find(p, 'Zoom')[1], false);
});
test('a censor that reported a failure itself is shown as failed even when its list looks finished', async () => {
  const p = panel(['cut', 'cens'], { cut: (o) => Object.assign(doneCut(({ $ }) => { $('censinfo').textContent = '3 küfür'; })(o), { missed: ['cens'] }) });
  await p.run();
  assert.strictEqual(find(p, 'Sansür')[1], false);
});
test('the title is written for the cut video even if another one is opened while the Shorts are made', async () => {
  const names = [];
  const p = panel(['shorts', 'meta'], { U: { findVr: async () => [{ on: true }], exportList: async (i, r, h) => { p.st.name = 'BAŞKA'; h.ready(); return 'ok'; } },
    win: { ACSTUDIO: { P: { llama: () => 'gpu' } }, ACMETA: { make: async (f, o) => { names.push(o.name); return 'ok'; } } } });
  await p.run();
  assert.deepStrictEqual(names, ['v']);
});
