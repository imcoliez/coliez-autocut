'use strict';
const test = require('node:test'), assert = require('node:assert');
const { split, nameFor, command, MAX_CHARS } = require('../js/tts.js');
const texts = (s) => split(s).map((x) => x.t);

test('tts: sentences are split, abbreviations and numbers are not', () => {
  assert.deepEqual(texts('Merhaba arkadaşlar, hoş geldiniz! Bugün Dr. Ali ile 3. bölümü oynuyoruz. Hazır mısınız acaba?'),
    ['Merhaba arkadaşlar, hoş geldiniz!', 'Bugün Dr. Ali ile 3. bölümü oynuyoruz.', 'Hazır mısınız acaba?']);
  assert.deepEqual(texts('Kılıç, kalkan vb. eşyalar 14.30 gibi 1.250 altına satılıyor.'), ['Kılıç, kalkan vb. eşyalar 14.30 gibi 1.250 altına satılıyor.']);
});
test('tts: very short sentences join their neighbour, a paragraph end pauses longer', () => {
  const l = split('Evet. Bugün kaleyi almaya gidiyoruz.\n\nSonra köye dönüyoruz hep birlikte.');
  assert.deepEqual(l.map((x) => x.t), ['Evet. Bugün kaleyi almaya gidiyoruz.', 'Sonra köye dönüyoruz hep birlikte.']);
  assert.ok(l[0].gap > 0.5);
});
test('tts: no word is lost and no piece is too long', () => {
  const long = Array.from({ length: 300 }, (_, i) => 'kelime' + i + (i % 17 === 0 ? ',' : '')).join(' ') + ' ' + 'a'.repeat(700) + '. Son.';
  const l = texts(long);
  assert.ok(l.every((t) => t.length <= 231));
  assert.equal(l.join('').replace(/\s/g, ''), long.replace(/\s/g, ''));
});
test('tts: empty and symbol-only text gives nothing, too long text is limited', () => {
  assert.deepEqual(split(' \n ... \n --- '), []);
  assert.deepEqual(split(null), []);
  assert.ok(texts('Bir cümle daha geldi. '.repeat(3000)).join(' ').length <= MAX_CHARS);
});
test('tts: file names are safe', () => {
  assert.equal(nameFor('Aga: "bugün" ne/oldu? <gel> bak şimdi buraya'), 'Aga bugün ne oldu gel bak');
  assert.equal(nameFor('?!'), 'Seslendirme');
});
test('tts: chat command keeps the text and the voice', () => {
  assert.deepEqual(command('bunu kadın sesiyle oku: Merhaba, 3. bölüm!'), { voice: 'kadin', text: 'Merhaba, 3. bölüm!' });
  assert.deepEqual(command('Şu metni erkek sesiyle seslendir:\nBir.\nİki.'), { voice: 'erkek', text: 'Bir.\nİki.' });
  assert.deepEqual(command('sese çevir: selam'), { voice: '', text: 'selam' });
  for (const s of ['videomu oku', 'oku', 'bunu oku', 'okuma yazma nedir', 'ses neden kısık', 'kapak yap']) assert.equal(command(s), null, s);
});
