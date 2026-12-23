'use strict';
const test = require('node:test'), assert = require('node:assert');
const P = require('../js/coverparts.js'), C = require('../js/shortcover.js');

test('parts: saved values are clamped, unknown keys and bad colours are dropped', () => {
  const p = P.read({ 0: { s: 99, tilt: -500, col: 'red', fx: 'altin', x: '5' }, evil: { s: 1 }, no: 'x', logo: { s: 0 } });
  assert.deepStrictEqual(Object.keys(p), ['0', 'logo']);
  assert.deepStrictEqual([p[0].s, p[0].tilt, p[0].col, p[0].fx, p[0].x], [2.5, -30, '', 'altin', 5]);
  assert.strictEqual(p.logo.s, 0.4);
  assert.deepStrictEqual(P.read(null), {});
});
test('parts: changing one text leaves the others and the old object alone', () => {
  const d = { parts: { 1: { s: 2 } } }, before = d.parts;
  P.set(d, '0', { col: '#ff0000' });
  assert.deepStrictEqual(before, { 1: { s: 2 } });
  assert.strictEqual(P.get(d, '0').col, '#ff0000');
  assert.strictEqual(P.get(d, '1').s, 2);
  P.set(d, '0', { x: 40, y: 9 }); P.unmove(d);
  assert.deepStrictEqual([P.get(d, '0').x, P.get(d, '0').y, P.get(d, '0').col], [0, 0, '#ff0000']);
  P.clear(d, '0');
  assert.strictEqual(P.get(d, '0').col, '');
});
test('parts: the row under the mouse is found', () => {
  const rows = [{ slot: 0, x: 0, y: 0, w: 100, h: 50 }, { slot: 1, x: 0, y: 40, w: 100, h: 50 }];
  assert.deepStrictEqual([P.rowAt(rows, 5, 5), P.rowAt(rows, 5, 45), P.rowAt(rows, 500, 5), P.rowAt(null, 1, 1)], ['0', '1', '', '']);
});
test('parts: Shorts cover info keeps the edits', () => {
  const m = C.readMeta({ frame: 'a.jpg', parts: { 1: { s: 1.5, fx: 'buz' } } });
  assert.deepStrictEqual([m.parts[1].s, m.parts[1].fx], [1.5, 'buz']);
  assert.deepStrictEqual(C.readMeta({ frame: 'a.jpg' }).parts, {});
});
