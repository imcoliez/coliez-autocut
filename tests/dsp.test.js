// node --test tests/dsp.test.js
const test = require('node:test');
const assert = require('node:assert');
const D = require('../js/dsp.js');

// 8 kHz'de f Hz'lik sinus (Int16)
function tone(f, sec, amp) {
  const n = Math.round(8000 * sec), x = new Int16Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.round(amp * Math.sin((2 * Math.PI * f * i) / 8000));
  return x;
}

test('perde: 200 Hz ses ~40 ornek gecikme ve yuksek seslilik verir', () => {
  const F = D.computeFeatures(tone(200, 1, 8000));
  assert.ok(F.n > 40);
  const mid = Math.floor(F.n / 2);
  assert.ok(Math.abs(F.lag[mid] / 32 - 40) < 1, `lag ${F.lag[mid] / 32}`);
  assert.ok(F.v[mid] > 240, `v ${F.v[mid]}`);
});

test('sessiz karelerde perde aranmaz', () => {
  const F = D.computeFeatures(new Int16Array(8000));
  for (let i = 0; i < F.n; i++) { assert.strictEqual(F.lag[i], 0); assert.strictEqual(F.v[i], 0); }
});

test('akisli cikarici toplu hesapla ayni sonucu verir (parca boyutundan bagimsiz)', () => {
  const x8 = tone(150, 2, 6000);
  // 16 kHz'e cikar (her ornek iki kez): akisli cikarici ikiye indirir
  const x16 = new Int16Array(x8.length * 2);
  for (let i = 0; i < x8.length; i++) { x16[2 * i] = x8[i]; x16[2 * i + 1] = x8[i]; }
  const ref = D.computeFeatures(x8);
  for (const chunk of [1001, 4096, 65536]) {
    const fl = D.makeFeatureStreamer();
    for (let o = 0; o < x16.length; o += chunk) fl.push(x16.subarray(o, o + chunk));
    const F = fl.result();
    assert.strictEqual(F.n, ref.n);
    assert.deepStrictEqual(Array.from(F.lag), Array.from(ref.lag));
    assert.deepStrictEqual(Array.from(F.B), Array.from(ref.B));
  }
});

test('enerji olcer 10 ms basina dB verir', () => {
  const m = D.makeEnergyMeter();
  const a = new Int16Array(16000).fill(16384); // -6 dBFS sabit
  m.push(a);
  const db = m.result();
  assert.strictEqual(db.length, 100);
  assert.ok(Math.abs(db[50] + 6.02) < 0.05, `db ${db[50]}`);
});

test('buildXmeml: farkli dosyalarin parcalari tek video track\'inde, yalnizca ust uste binenler ikinci track\'te', () => {
  const m = (name, pieces) => ({ path: 'C:/v/' + name, name, duration: 100, hasVideo: true, channels: 2, rate: 48000, pieces });
  const tracks = (xml) => (xml.match(/<video>[\s\S]*<\/video>/)[0].match(/<track>/g) || []).length;
  // art arda iki dosya: tek video track, 2 ses kanali track'i
  let xml = D.buildXmeml({ name: 's', fps: 30, width: 1920, height: 1080, media: [
    m('a.mp4', [{ mStart: 0, mEnd: 10, tStart: 0 }]), m('b.mp4', [{ mStart: 5, mEnd: 15, tStart: 10 }])] });
  assert.strictEqual(tracks(xml), 1);
  assert.strictEqual((xml.match(/premiereTrackType="Mono"/g) || []).length, 2);
  assert.match(xml, /<start>300<\/start><end>600<\/end><in>150<\/in>/);
  // ust uste binen parca ikinci track'e gider
  xml = D.buildXmeml({ name: 's', fps: 30, width: 1920, height: 1080, media: [
    m('a.mp4', [{ mStart: 0, mEnd: 10, tStart: 0 }]), m('b.mp4', [{ mStart: 0, mEnd: 4, tStart: 3 }])] });
  assert.strictEqual(tracks(xml), 2);
  // her klibin baglantilari kendi track / sira numarasini gosterir
  const links = xml.match(/<link><linkclipref>clipitem-\d+<\/linkclipref><mediatype>video<\/mediatype><trackindex>2<\/trackindex><clipindex>1<\/clipindex>/g) || [];
  assert.ok(links.length >= 1);
});
