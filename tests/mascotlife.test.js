const test = require('node:test'), assert = require('node:assert');
const L = require('../js/mascotlife.js');
test('the mascot sleeps only when nobody touches the panel and no job runs', () => {
  assert.equal(L.mode(L.SLEEP_MS, 0, 0, false), 'uykuda');
  assert.equal(L.mode(L.SLEEP_MS * 5, 0, 0, true), '');
  assert.equal(L.mode(1000, 0, 0, false), '');
});
test('breaks alternate between tea and stretching and end by themselves', () => {
  assert.equal(L.mode(0, L.BREAK_EVERY + 1000, 0, false), 'molada');
  assert.equal(L.mode(0, L.BREAK_EVERY + 1000, 1, false), 'gerinme');
  assert.ok(L.over(L.BREAK_EVERY + 10000, 0) && !L.over(L.BREAK_EVERY + 9000, 0));
});
