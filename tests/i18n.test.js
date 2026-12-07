// node --test tests/i18n.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
global.localStorage = { v: {}, getItem(k) { return this.v[k] || null; }, setItem(k, x) { this.v[k] = String(x); } };
global.localStorage.setItem('coliezautocut_lang', 'en');
global.__adobe_cep__ = { getHostEnvironment: () => JSON.stringify({ appUILocale: 'en_US' }) };
const I = require('../js/i18n.js');

test('dil secimi: tr_* -> tr, digerleri -> en, elle secim oncelikli', () => {
  assert.equal(I.pickLang('auto', 'tr_TR'), 'tr');
  assert.equal(I.pickLang('auto', 'en_US'), 'en');
  assert.equal(I.pickLang('auto', 'de_DE'), 'en');
  assert.equal(I.pickLang('tr', 'en_US'), 'tr');
  assert.equal(I.lang, 'en');
});

test('index.html icindeki her Turkce metnin Ingilizcesi var', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
    .replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const texts = [];
  html.replace(/>([^<>]+)</g, (_, t) => { if (t.trim()) texts.push(t.trim()); });
  html.replace(/title="([^"]+)"/g, (_, t) => { texts.push(t); });
  const missing = texts.filter((t) => /[çğıöşüÇĞİÖŞÜ]|\b(sn|ve|Kes)\b/.test(t) && I.tx(t) === t);
  assert.deepEqual(missing, []);
});

test('degiskenli mesajlar cevrilir, Ingilizce metin bozulmaz', () => {
  assert.equal(I.tx('12 klip analiz edildi.'), '12 clips analyzed.');
  assert.equal(I.tx('10/10 kesim yapıldı, ~11.4 sn kısaldı.'), '10/10 cuts done, ~11.4 s shorter.');
  assert.equal(I.tx('ERR|Aktif sequence degisti.'), 'ERR|The active sequence changed.');
  assert.equal(I.tx('1 küfür bulundu: 0:22.1 a****'), '1 profanities found: 0:22.1 a****');
  assert.equal(I.tx('✔ Sansür bitti: 1 aralıkta ses kısıldı, 1 ördek sesi (A2), 1 marker'),
    '✔ Censor done: audio muted in 1 ranges, 1 duck sounds (A2), 1 markers');
  assert.equal(I.tx('Already English text.'), 'Already English text.');
  assert.equal(I.t('Kes'), 'Cut');
});

test('main.js icindeki sabit Turkce log mesajlari cevriliyor', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.js'), 'utf8');
  const msgs = [];
  const re = /log\('((?:[^'\\]|\\.)*)'\)/g;
  let m;
  while ((m = re.exec(src))) msgs.push(m[1].replace(/\\'/g, "'"));
  const left = msgs.filter((x) => /[çğıöşüÇĞİÖŞÜ]/.test(I.tx(x)));
  assert.deepEqual(left, []);
});
