// Chat Coliez'in Premiere'e bakan gozu: zaman okuma, durum metni, acik komutlar
const test = require('node:test'), assert = require('node:assert');
const P = require('../js/botpremiere.js'), X = require('../js/bot-acts.js');

test('yazilan zaman saniyeye cevrilir', () => {
  const ok = { '12:30': 750, '1:02:05': 3725, 90: 90, '12 dakika 30 saniye': 750, '2 saat': 7200, 'en başa': 0 };
  for (const [k, v] of Object.entries(ok)) assert.equal(P.seconds(k), v, k);
  for (const k of ['', 'abc', null, 'burası güzel']) assert.equal(P.seconds(k), null, String(k));
});
test('proje durumu modelin okuyacagi satirlara doner', () => {
  const t = P.text({ project: 'a.prproj', seqCount: 2, seqs: ['Ana', 'Kopya'], seq: { name: 'Ana', w: 1920, h: 1080, fps: 30, end: 1892, playhead: 6.5, video: [{ n: 158 }, { n: 0 }], audio: [{ n: 3, muted: true, locked: true }], under: ['oyun.mp4'], selCount: 1, sel: [{ name: 'oyun.mp4', s: 0, e: 10 }], markCount: 1, marks: [{ t: 65, name: 'Not' }] } });
  for (const x of ['Ana, 1920x1080, 30 fps, süre 31:32, imleç 0:07', 'V1: 158 klip', 'A1: 3 klip, kapalı, kilitli', 'Seçili klip: 1 (oyun.mp4 0:00-0:10)', '1:05 Not']) assert.ok(t.includes(x), x + '\n' + t);
  assert.ok(!t.includes('V2'));
  assert.equal(P.text(null), '');
  assert.equal(P.text({ error: 'x' }), '');
  assert.match(P.text({ project: 'a', seqs: [], seqCount: 0 }), /Açık sequence yok/);
});
test('Premiere komutlari modele sorulmadan anlasilir', () => {
  const one = (s) => { const r = X.parse(s); return r && r[0].id + ' ' + r[0].deger; };
  assert.equal(one("12:30'a git"), 'zamana_git 12:30');
  assert.equal(one('1:02:05 e git'), 'zamana_git 1:02:05');
  assert.equal(one('5:10 işaret koy'), 'isaret_koy 5:10');
  assert.equal(one('projeyi kaydet'), 'proje_kaydet ');
  assert.equal(one('12:30 da ne oldu'), null);
});
