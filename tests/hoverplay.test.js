'use strict';
// Ayni adla yeniden cikarilan Shorts'un onizlemesi eski videoyu gostermez; dosya istenince birakilir
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
function make(src) {
  const vids = [];
  const mk = (tag) => { const o = { tag, src: '', classList: { add() {}, remove() {} }, append() {}, pause() {}, load() {}, removeAttribute(a) { this[a] = ''; }, play: async () => {} }; if (tag === 'video') vids.push(o); return o; };
  const win = { ACF: { T: (x) => x, fileUrlOf: (f) => 'file:///' + f, isBusy: () => false, outDir: () => '' } };
  const sb = { window: win, document: { createElement: mk }, require, setTimeout, clearTimeout, console };
  vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/hoverplay.js'), 'utf8'), sb);
  return { b: win.ACHOVER.box(src, () => {}), v: vids[0] };
}
test('a Short exported again to the same file is loaded again', async () => {
  const o = { file: 'a.mp4', v: 1 }, { b, v } = make(() => ({ ...o }));
  await b.load(); const first = v.src;
  o.v = 2; await b.load();
  assert.notStrictEqual(v.src, first);
});
test('release lets go of the file and the next look opens it again', async () => {
  const { b, v } = make(() => ({ file: 'a.mp4', v: 1 }));
  await b.load(); b.release();
  assert.strictEqual(v.src, '');
  await b.load();
  assert.match(v.src, /a\.mp4/);
});
