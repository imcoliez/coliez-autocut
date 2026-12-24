// node --test tests/hosttext.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../js/hosttext.js');

const jsx = ['host.jsx', 'tools.jsx'].map((f) => fs.readFileSync(path.join(__dirname, '../jsx', f), 'utf8')).join('\n');

test('every error sentence of the Premiere side has a proper Turkish and English text', () => {
  const found = [];
  for (const line of jsx.split('\n')) {
    const m = /return "ERR\|(.*);/.exec(line) || /return '\{"error":"(.*)"\}';/.exec(line);
    if (!m || /toString\(\)/.test(m[1])) continue;
    found.push(m[1].replace(/["'] \+ .+? \+ ["']/g, '1').replace(/" \+ [^"]+$/, 'X').replace(/"( \}| )*$/, '').trim());
  }
  assert.ok(found.length > 30, String(found.length));
  for (const s of found) {
    assert.ok(H.TABLE.some((r) => H.sentence(s, 'en') !== s), 'eksik: ' + s);
    assert.doesNotMatch(H.sentence(s, 'tr'), /degisti|bulunamadi|olusturul|dosyasi|islem|\bbos\b|\bicin\b/, s);
  }
});

test('reply: only error answers change', () => {
  assert.equal(H.reply('OK|Track yok.', 'tr'), 'OK|Track yok.');
  assert.equal(H.reply('ERR|Kilitli track var (V2): kilidi acip tekrar dene.', 'tr'), 'ERR|Kilitli track var (V2): kilidi açıp tekrar dene.');
  assert.match(JSON.parse(H.reply('{"error":"A3 track bos."}', 'tr')).error, /^A3 ses track'i boş/);
  assert.equal(H.reply('{"clips":[]}', 'tr'), '{"clips":[]}');
  assert.equal(H.reply('ERR|Error: tuhaf', 'en'), 'ERR|Error: tuhaf');
});
test('a thrown host error is shown as a plain sentence, without "Error:"', () => {
  const r = JSON.parse(require('../js/hosttext.js').reply('{"error":"Error: Aktif sequence yok."}', 'tr')).error;
  assert.ok(/^Açık bir sequence yok/.test(r));
});
