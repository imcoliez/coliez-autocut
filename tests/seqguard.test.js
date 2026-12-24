'use strict';
// Isler her zaman kendi sequence'ine islenir: yeni sequence listenin sonunda olmayabilir, acilmayabilir, is surerken baskasi acilabilir
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const MAIN = read('js/main.js');

// ---------- Premiere tarafi ----------
function host(opt = {}) {
  const names = opt.names || ['A', 'Uzun'], seqs = names.map((n, i) => ({ name: n, sequenceID: 'id' + i })), opened = [];
  const list = () => new Proxy(seqs, { get: (t, k) => (k === 'numSequences' ? t.length : t[k]) });
  let active = seqs[seqs.length - 1];
  const project = {
    rootItem: {}, get sequences() { return list(); },
    get activeSequence() { return active; }, set activeSequence(s) { if (opt.setter) active = s; },
    openSequence(id) { opened.push(id); if (opt.stuck) return; const s = seqs.find((x) => x.sequenceID === id); if (s) active = s; },
    importFiles() { if (opt.make) opt.make(seqs); if (opt.boom) throw new Error('import'); }
  };
  const sb = { app: { project }, $: { sleep() {} }, File: function () { this.exists = true; }, Time: function () {} };
  vm.createContext(sb); vm.runInContext(read('jsx/host.jsx'), sb);
  return { sb, project, opened, seqs, active: () => active, imp: (name) => String(sb.importXml({ path: 'x.xml', name })) };
}
const NEW = { name: 'Uzun (Coliez)', sequenceID: 'yeni' };

test('importXml: the new sequence is found by its id when it is not the last one', () => {
  for (const at of [0, 1, 2]) {
    const h = host({ make: (s) => s.splice(at, 0, NEW) });
    assert.strictEqual(h.imp(NEW.name), 'OK|yeni|Uzun (Coliez)');
    assert.strictEqual(h.active(), NEW);
  }
});
test('importXml: an older sequence with the same name is not taken for the new one', () => {
  const h = host({ names: ['Uzun (Coliez)', 'Uzun'], make: (s) => s.unshift(NEW) });
  assert.strictEqual(h.imp(NEW.name), 'OK|yeni|Uzun (Coliez)');
});
test('importXml: created but not opened is told apart from not created', () => {
  assert.match(host({ stuck: true, make: (s) => s.unshift(NEW) }).imp(NEW.name), /^NOACT\|yeni\|/);
  assert.match(host({ stuck: true, setter: true, make: (s) => s.unshift(NEW) }).imp(NEW.name), /^OK\|yeni\|/);
  assert.match(host({ stuck: true, boom: true, make: (s) => s.unshift(NEW) }).imp(NEW.name), /^NOACT\|yeni\|/);
  assert.match(host().imp(NEW.name), /^ERR\|/);
  assert.match(host({ boom: true }).imp(NEW.name), /^ERR\|/);
});
test('importXml: a | in the video name does not break the answer', () => {
  const h = host({ make: (s) => s.unshift({ name: 'Oyun | 3 (Coliez)', sequenceID: 'yeni' }) });
  assert.strictEqual(h.imp('Oyun | 3 (Coliez)').split('|')[1], 'yeni');
});
test('openSeq: says whether it had to reopen, fails for a deleted or stuck sequence', () => {
  const h = host();
  assert.strictEqual(h.sb.openSeq('id1'), 'OK|0');
  assert.strictEqual(h.sb.openSeq('id0'), 'OK|1');
  assert.match(h.sb.openSeq('yok'), /^ERR/);
  assert.match(host({ stuck: true }).sb.openSeq('id0'), /^ERR/);
});

// ---------- panel tarafi ----------
const pick = (re) => { const m = MAIN.match(re); assert.ok(m, String(re)); return m[0]; };
const FN = (n) => pick(new RegExp(`\\n {2}(async )?function ${n}\\([\\s\\S]*?\\n {2}\\}\\n`));
const PARTS = [pick(/\n {2}const CUT_TAG[^\n]*\n/), FN('cutName'), pick(/\n {2}const OPEN_TRIES[^\n]*\n/), FN('ensureSeq'), pick(/\n {2}const LEN_TOL_SEC[^\n]*\n/), FN('checkCutLength'), FN('buildAndImportXml'), FN('dropSkipped'), pick(/\n {2}const REOPEN_MAX[^\n]*\n/), FN('runCutJob'), FN('postSteps')].join('');
const APPLY = pick(/\n {2}\$\('apply'\)\.onclick = async \(\) => \{[\s\S]*?\n {2}\};\n/);

function panel(opt = {}) {
  const els = {}, calls = [], logs = [];
  const $ = (id) => els[id] || (els[id] = { value: 'auto', checked: false, style: {}, textContent: '' });
  $('ripple').checked = true;
  const st = { seq: 'UZUN', len: { UZUN: 2146, KISA: 1694 } }, clip = { key: 'k', media: 'v.mp4', stream: 1, start: 0, end: 2146, inPoint: 0, outPoint: 2146 };
  const cuts = [[100, 552]];
  const jsx = async (c) => {
    const fn = c.match(/^(\w+)/)[1];
    if (fn === 'openSeq') { const id = c.match(/"([^"]+)"/)[1]; if (st.seq === id) return 'OK|0'; if (opt.stuck) return 'ERR|x'; st.seq = id; return 'OK|1'; }
    if (fn === 'getSeqFormat') return JSON.stringify({ name: st.seq, w: 1, h: 1, fps: 30 });
    if (fn === 'getSeqEnd') return String(st.len[st.seq]);
    calls.push(fn + '@' + st.seq);
    if (fn === 'importXml') return opt.imp({ st });
    if (fn === 'applyChunk') { if (opt.chunk) { const r = opt.chunk({ st, calls }); if (r) return r; } st.len[st.seq] -= 452; return 'OK|2|0|0|30|0||'; }
    return 'OK|1|0|0';
  };
  const sb = {
    $, I18N: { lang: opt.lang || 'tr' }, T: (x) => x, log: (m) => logs.push(m), fmt: String, fmtT: String, evalJSX: jsx, evalJSXTimeout: jsx, sleep: async () => {}, tick: async () => {}, stamp: () => 's', outDir: () => '.', path, setTimeout, Date, JSON,
    fs: { writeFileSync() {} }, D: Object.assign({}, require('../js/dsp.js'), { buildXmeml: () => '' }), probeMedia: async () => ({ duration: 2146, video: {}, audio: [{ channels: 2, rate: 48000 }] }),
    num: () => 4, busy: false, cancel: false, resume: null, lastOutcome: null, censorState: null, M: { steps: ['Hazırlık', 'Yeni sequence'] }, MAX_CUT_SHARE: 0.9, FAST_AUTO: 0,
    state: { seqId: 'UZUN', fps: 30, clips: [clip], endAt: 2146, tracks: [0] }, plan: { cuts, allCuts: cuts, kinds: [0], confs: [1], total: 2146 }, excluded: new Set(), decided: new Map(),
    complexReasons: async () => ({ list: [], lockedClips: 0 }), leavesOut: async () => false, backupOnce: async () => 'OK', writeReport: () => null, timelineWords: async () => ({ words: [], pieces: [] }),
    generateSubtitles: async () => true, censorFlow: async (id) => { calls.push('cens:' + id + '@' + st.seq); return !opt.censFail; }
  };
  for (const n of ['recordLearning', 'setStage', 'setProgress', 'setButtons', 'renderCensorList', 'modalOpen', 'modalFinish', 'mStepTo', 'renderModal', 'saveSpeed', 'renderCutList', 'clearCards', 'addHistoryEffort', 'killAll']) sb[n] = () => {};
  vm.createContext(sb); vm.runInContext(PARTS + APPLY, sb);
  return { $, st, calls, logs, sb, cut: async () => { await $('apply').onclick(); return sb.lastOutcome; } };
}
const made = ({ st }) => { st.seq = 'KISA'; return 'OK|KISA|v (Coliez)'; };

test('fast cut: the outcome names the new sequence and censoring runs on it', async () => {
  const p = panel({ imp: made });
  p.$('cens').checked = true;
  const o = await p.cut();
  assert.deepStrictEqual([o.type, o.seqId, o.end], ['ok', 'KISA', 1694]);
  assert.deepStrictEqual(p.calls, ['importXml@UZUN', 'cens:KISA@KISA']);
});
test('fast cut: created but it cannot be opened, or no answer: stops, the original is never cut in place', async () => {
  for (const imp of [() => 'NOACT|KISA|v (Coliez)', () => { throw new Error('zaman aşımı'); }, () => 'EvalScript error.']) {
    const p = panel({ imp, stuck: true }), o = await p.cut();
    assert.strictEqual(o.type, 'fail');
    assert.ok(/Orijinal videona dokunulmadı/.test(o.msg), o.msg);
    assert.deepStrictEqual(p.calls, ['importXml@UZUN']);
    assert.strictEqual(p.sb.resume, null);
  }
});
test('fast cut: opened a moment later by the panel is fine', async () => {
  const o = await panel({ imp: () => 'NOACT|KISA|v (Coliez)' }).cut();
  assert.deepStrictEqual([o.type, o.seqId], ['ok', 'KISA']);
});
test('fast cut: a sequence with the length of the uncut video is refused before anything is applied', async () => {
  const p = panel({ imp: ({ st }) => { st.seq = 'KISA'; st.len.KISA = 2146; return 'OK|KISA|v'; } });
  p.$('cens').checked = true;
  assert.strictEqual((await p.cut()).type, 'fail');
  assert.deepStrictEqual(p.calls, ['importXml@UZUN']);
});
test('fast cut: nothing was created: cutting in place is still used, outcome names the original', async () => {
  const p = panel({ imp: () => 'ERR|x' }), o = await p.cut();
  assert.deepStrictEqual([o.type, o.seqId, o.end], ['ok', 'UZUN', 1694]);
});
test('cut in place: another sequence opened meanwhile is left alone, the right one is reopened', async () => {
  let n = 0;
  const p = panel({ imp: () => 'ERR|x', chunk: ({ st }) => { if (n++) return ''; st.seq = 'BASKA'; return 'ERR|Aktif sequence degisti, islem durduruldu.'; } });
  assert.strictEqual((await p.cut()).type, 'ok');
  assert.deepStrictEqual(p.calls.slice(1), ['applyChunk@UZUN', 'applyChunk@UZUN']);
});
test('analysed one video, another one is open: the analysed one is opened before the cut', async () => {
  const p = panel({ imp: made });
  p.st.seq = 'BASKA'; p.st.len.BASKA = 2146;
  await p.cut();
  assert.strictEqual(p.calls[0], 'importXml@UZUN');
  const q = panel({ imp: made, stuck: true });
  q.st.seq = 'BASKA'; q.st.len.BASKA = 2146;
  assert.strictEqual((await q.cut()).type, 'fail');
  assert.deepStrictEqual(q.calls, []);
});
test('a failed censor is part of the outcome', async () => {
  const p = panel({ imp: made, censFail: true });
  p.$('cens').checked = true;
  assert.deepStrictEqual(Array.from((await p.cut()).missed), ['cens']);
});

// ---------- abone paneli ----------
test('subscribe panels go to the video that was listened to, not to the one opened meanwhile', async () => {
  let seq = 'V'; const placed = [];
  const A = { $: () => ({}), T: (x) => x, log() {}, fmt: String, isCancelled: () => false, holdSeq: async () => { seq = 'V'; }, timelineWords: async () => { seq = 'BASKA'; return { words: [] }; },
    evalJSX: async (c) => (/^toolPanelTimes/.test(c) ? JSON.stringify({ seqId: seq, end: 100, at: [] }) : '[]'), evalJSXTimeout: async (c) => { placed.push(JSON.parse(c.slice(10, -1)).seqId + '@' + seq); return 'OK|V2'; } };
  const win = { ACF: A, ACSUBPANEL: {}, ACSTUDIO: { subSettings: () => ({ name: 'k' }), makePanel: async () => { seq = 'BASKA'; return { path: 'p', dur: 1 }; } },
    ACSTUDIOCORE: { findCalls: () => [1], groupCalls: () => [1], panelSpots: () => [{ at: 1, clicks: [] }, { at: 9, clicks: [] }] } };
  const sb = { window: win, JSON }; vm.createContext(sb); vm.runInContext(read('js/calls.js'), sb);
  await win.ACCALLS.addCallPanels({ clips: [] });
  assert.deepStrictEqual(placed, ['V@V', 'V@V']);
});
test('every tool reads the sequence only after its own one is open again', () => {
  const src = read('js/tools.js');
  assert.match(src, /async function seqInfo\(\) \{\n\s+await A\.holdSeq\(\);/);
});

// ---------- denetim: duzeltmelerin kendi aciklari ----------
test('importXml: the list cannot be read after the import: it may exist, so cutting in place is not allowed', async () => {
  const h = host({ make: (s) => { s.unshift(NEW); Object.defineProperty(h.project, 'sequences', { get() { throw new Error('liste'); } }); } });
  const r = h.imp(NEW.name);
  assert.doesNotMatch(r, /^(ERR|OK|NOACT)\|/);
  const p = panel({ imp: () => r }), o = await p.cut();
  assert.strictEqual(o.type, 'fail');
  assert.deepStrictEqual(p.calls, ['importXml@UZUN']);
});
test('names with | and quotes come through the whole fast cut', async () => {
  const name = 'Oyun | "3" \'x\' (Coliez)', h = host({ make: (s) => s.unshift({ name, sequenceID: 'KISA' }) }), r = h.imp(name);
  const p = panel({ imp: ({ st }) => { st.seq = 'KISA'; return r; } }), o = await p.cut();
  assert.deepStrictEqual([o.type, o.seqId], ['ok', 'KISA']);
  assert.ok(p.logs.some((l) => l.includes(name)));
});
const paused = async (opt = {}) => {   // ilk parcadan sonra durdurulan yerinde kesim
  let n = 0, away = false;
  const p = panel({ imp: () => 'ERR|x', chunk: ({ st }) => { if (n++) return ''; st.len.UZUN -= 8; p.sb.cancel = true; if (opt.away) { st.seq = 'BASKA'; p.sb.evalJSX = lost; } return 'OK|2|0|0|30|0||'; } });
  const real = p.sb.evalJSX, lost = async (c) => (/^openSeq/.test(c) ? 'ERR|x' : real(c));
  p.sb.num = () => 4; p.$('method').value = 'place';
  p.sb.plan.cuts = p.sb.plan.allCuts = Array.from({ length: 10 }, (_, i) => [100 + i * 50, 101 + i * 50]);
  p.sb.plan.kinds = Array(10).fill(0); p.sb.plan.confs = Array(10).fill(1);
  const first = await p.cut();
  p.sb.evalJSX = real; p.st.seq = 'UZUN';
  return { p, first };
};
test('resume: goes on from the remaining cuts on the same video', async () => {
  const { p, first } = await paused();
  assert.strictEqual(first.type, 'paused');
  assert.ok(p.sb.resume && p.sb.resume.remaining.length === 2);
  assert.strictEqual((await p.cut()).type, 'ok');
  assert.ok(p.calls.every((c) => c === 'applyChunk@UZUN'));
});
test('resume: the video was changed by hand meanwhile: old times are not cut into it, also when it could not be measured at the pause', async () => {
  for (const away of [false, true]) {
    const { p, first } = await paused({ away });
    assert.strictEqual(first.type, 'paused', String(away));
    const n = p.calls.length;
    p.st.len.UZUN -= 60;   // kullanici elle bir dakika kesti
    assert.strictEqual((await p.cut()).type, 'fail', String(away));
    assert.strictEqual(p.calls.length, n, 'nothing cut');
  }
});
test('resume: not measured at the pause but untouched: still resumes', async () => {
  const { p } = await paused({ away: true });
  assert.strictEqual((await p.cut()).type, 'ok');
});

// ---------- fragman: alt sequence acik kalsa da yalnizca kendi videosuna konur ----------
function teaserHost(opt = {}) {
  const T = (s) => ({ seconds: s }), log = [];
  const mkSeq = (id) => {
    const clips = [], q = { name: id, sequenceID: id, projectItem: { id }, setInPoint(v) { log.push(['in', id, v]); }, setOutPoint() {}, getInPointAsTime: () => T(0), getOutPointAsTime: () => T(9) };
    Object.defineProperty(clips, 'numItems', { get() { return this.length; } });
    clips.push({ name: 'v.mp4', start: T(0), end: T(100), projectItem: { getMediaPath: () => 'v.mp4' }, move() {} });
    const tr = { name: 'V1', clips, isLocked: () => false, insertClip(item) { log.push(['insert', id, item.id]); clips.splice(clips.filter((c) => c.sub).length, 0, { sub: 1, start: T(0), end: T(5 * (clips.filter((c) => c.sub).length + 1)) }); } };
    const v = [tr], a = []; v.numTracks = 1; a.numTracks = 0;
    q.videoTracks = v; q.audioTracks = a;
    q.createSubsequence = () => { if (opt.fail) { active = seqs[1]; throw new Error('alt'); } const s = mkSeq('sub' + seqs.length); seqs.push(s); active = s; return s; };
    return q;
  };
  const seqs = []; Object.defineProperty(seqs, 'numSequences', { get() { return this.length; } });
  seqs.push(mkSeq('KISA'), mkSeq('UZUN'));
  let active = seqs[0];
  const project = { sequences: seqs, get activeSequence() { return active; }, openSequence(id) { if (!opt.stuck) active = seqs.find((s) => s.sequenceID === id); } };
  const sb = { app: { project, enableQE() {} }, $: { sleep() {} }, Time: function () { this.ticks = '0'; } };
  vm.createContext(sb); vm.runInContext(read('jsx/host.jsx') + '\n' + read('jsx/tools.jsx'), sb);
  return { log, active: () => active.sequenceID, go: () => String(sb.toolTeaser({ seqId: 'KISA', ranges: [[1, 6], [20, 25]], name: 'Fragman', fps: 30 })) };
}
test('teaser: subsequences that stay open do not take the next one or the insert away from the cut video', () => {
  const h = teaserHost();
  assert.match(h.go(), /^OK\|10\|/);
  assert.ok(h.log.every((x) => x[1] === 'KISA'), JSON.stringify(h.log));
  assert.strictEqual(h.log.filter((x) => x[0] === 'insert').length, 2);
  assert.strictEqual(h.active(), 'KISA');
});
test('teaser: a failure leaves the cut video open; one that cannot be reopened stops before anything is inserted', () => {
  const h = teaserHost({ fail: true });
  assert.match(h.go(), /^ERR\|/);
  assert.strictEqual(h.active(), 'KISA');
  const s = teaserHost({ stuck: true });
  assert.match(s.go(), /^ERR\|/);
  assert.ok(!s.log.some((x) => x[0] === 'insert'));
});
test('cut sequences carry no maker name: "(kesilmiş)" / "(cut)", never twice, old "(Coliez)" still recognised everywhere', () => {
  const src = read('js/main.js'), tag = src.match(/\n {2}const CUT_TAG[^\n]*\n/)[0], fn = src.match(/\n {2}function cutName\([\s\S]*?\n {2}\}\n/)[0], base = src.match(/\n {2}const NAME_TAIL[^\n]*\n {2}const baseVideoName[^\n]*\n/)[0];
  const load = (lang) => vm.runInNewContext(tag + fn + base + '({ cutName, baseVideoName })', { I18N: { lang } }), tr = load('tr'), en = load('en');
  assert.strictEqual(tr.cutName('Video'), 'Video (kesilmiş)');
  assert.strictEqual(en.cutName('Video'), 'Video (cut)');
  for (const old of ['Video (Coliez)', 'Video (kesilmiş)', 'Video (cut)', 'Video (Coliez) (kesilmiş)']) {
    assert.strictEqual(tr.cutName(old), 'Video (kesilmiş)');
    for (const more of ['', ' Kopya', ' Copy', ' - Fragman 2']) assert.strictEqual(tr.baseVideoName(old + more), 'Video', old + more);
  }
  assert.strictEqual(tr.baseVideoName('Kesilmiş ağaç (son)'), 'Kesilmiş ağaç (son)');
  // ES3 tarafinda da taninir: ikinci kez kesilmez
  const re = vm.runInNewContext(read('jsx/tools.jsx').match(/"cut":' \+ \((\/.+?\/)\.test/)[1]);
  for (const n of ['A (Coliez)', 'A (kesilmiş)', 'A (cut)']) assert.ok(re.test(n), n);
  assert.ok(!re.test('A cut'));
  for (const f of ['js/main.js', 'js/allinone.js', 'js/viral.js', 'js/tools.js']) assert.doesNotMatch(read(f), /\} \(Coliez\)/, f);
});
