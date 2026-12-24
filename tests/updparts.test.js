'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const U = require('../js/updparts.js');
const core = { faster_whisper: { version: '1.2.1' }, ffmpeg: { version: '9.1' } };

function sandbox(fw, ff) {
  const rt = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  const put = (f, s) => { const p = path.join(rt, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
  put('python.txt', '\uFEFF' + put('env-1/Scripts/python.exe', 'x'));
  put('env-1/pyvenv.cfg', 'home = C:/x\nuv = 0.13.13\nversion_info = 3.14\n'); put('env-1/fw_version.txt', fw);
  put('ffmpeg.txt', put(`ffmpeg-${ff}/ffmpeg.exe`, 'x'));
  return rt;
}
const run = (rt, ai, models) => U.check({ fs, path, rt, core, status: { models }, ai });
const ALL = { chat: true, paint: true, people: true, ytdlp: true, tts: true };

test('everything at the pinned version needs nothing', () => {
  const parts = run(sandbox('1.2.1', '9.1'), ALL, true);
  assert.ok(parts.every((p) => p.ok));
  assert.strictEqual(parts[0].surum, '3.14');
  assert.ok(!U.needsSetup(parts) && !U.needsExe(parts));
});
test('old faster-whisper or ffmpeg asks for an update', () => {
  assert.ok(U.needsSetup(run(sandbox('1.1.0', '9.1'), ALL, true)));
  assert.ok(U.needsSetup(run(sandbox('1.2.1', '8.0'), ALL, true)));
  assert.ok(U.needsSetup(run(sandbox('1.2.1', '9.1'), ALL, false)));
});
test('nothing installed: setup and the installer are both needed, cover AI alone is optional', () => {
  const empty = run(fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')), {}, undefined);
  assert.ok(empty.every((p) => !p.ok) && U.needsSetup(empty) && U.needsExe(empty));
  assert.ok(!U.needsExe(run(sandbox('1.2.1', '9.1'), { chat: true, ytdlp: true }, true)));
});
test('old install that paints but cannot see people asks for the installer', () => {
  assert.ok(U.needsExe(run(sandbox('1.2.1', '9.1'), Object.assign({}, ALL, { people: false }), true)));
});
test('every download tries the official site first and our own archive second', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../scripts/ai', f), 'utf8').replace(/^\uFEFF/, ''));
  const c = read('core.json'), files = read('manifest.json').files.concat(Object.values(c).filter((v) => v && v.urls));
  assert.ok(files.length >= 16);
  for (const f of files) assert.ok(!f.urls[0].startsWith(c.mirror) && f.urls[1].startsWith(c.mirror), f.urls[0]);
});
