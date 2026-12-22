// Kanal sekmesindeki YouTube baglantilari: yalnizca dogrulanmis kimlikten adres kurulur
const test = require('node:test');
const assert = require('node:assert/strict');
const { youtubeUrl } = require('../js/credits.js');
const CH = 'UC' + 'a'.repeat(22);

test('builds addresses from valid ids', () => {
  assert.equal(youtubeUrl('video', 'PIy2fML1j8o'), 'https://www.youtube.com/watch?v=PIy2fML1j8o');
  assert.equal(youtubeUrl('shorts', 'PIy2fML1j8o'), 'https://www.youtube.com/shorts/PIy2fML1j8o');
  assert.equal(youtubeUrl('channel', CH), 'https://www.youtube.com/channel/' + CH);
  assert.equal(youtubeUrl('videos', CH), 'https://www.youtube.com/channel/' + CH + '/videos');
});

test('refuses anything that is not an id', () => {
  ['', null, undefined, 'https://x.y', 'abc', 'PIy2fML1j8o&x=1', 'PIy2fML1j8o\n', '../../../abcd'].forEach((x) => {
    ['video', 'shorts', 'channel', 'videos'].forEach((k) => assert.equal(youtubeUrl(k, x), ''));
  });
  assert.equal(youtubeUrl('baska', CH), '');
});
