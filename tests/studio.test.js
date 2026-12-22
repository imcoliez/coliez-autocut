const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/studio-core.js');

test('parseProgress handles split chunks and noise', () => {
  let r = C.parseProgress('', 'log satiri\nPROGRESS {"asama":"okunuyor","satir":0,"toplam":2}\nPROGRESS {"asa');
  assert.deepStrictEqual(r.events, [{ asama: 'okunuyor', satir: 0, toplam: 2 }]);
  r = C.parseProgress(r.rest, 'ma":"tamam"}\r\n');
  assert.deepStrictEqual(r.events, [{ asama: 'tamam' }]);
  assert.strictEqual(r.rest, '');
  assert.deepStrictEqual(C.parseProgress('', 'PROGRESS {bozuk\n').events, []);
});

test('describe maps events to user text', () => {
  assert.strictEqual(C.describe({ asama: 'adim', adim: 'egitim', sira: 5, toplam: 6 }).text, 'Ses modeli eğitiliyor');
  assert.strictEqual(C.describe({ asama: 'bitti_satir', satir: 1, toplam: 4 }).pct, 50);
  assert.ok(C.describe({ asama: 'hata', mesaj: 'x' }).error);
  assert.strictEqual(C.describe({ asama: 'bilinmeyen' }), null);
});

test('splitScript keeps paragraphs and short lines', () => {
  const t = 'Bu birinci cümle ve yeterince uzun bir cümle oluyor aslında. Kısa.\n\nİkinci paragraf burada başlıyor!';
  const l = C.splitScript(t);
  assert.strictEqual(l.length, 3);
  assert.deepStrictEqual(l.map((x) => x.para), [0, 0, 1]);
  const long = ('kelime '.repeat(60) + '.').trim();
  assert.ok(C.splitScript(long + ' ' + long).every((x) => x.text.length <= C.MAX_LINE + 1 || !x.text.includes('. ')));
  assert.deepStrictEqual(C.splitScript('  \n\n  '), []);
});

test('normalizeChannel accepts handles and youtube links only', () => {
  assert.strictEqual(C.normalizeChannel('imcoliez'), '@imcoliez');
  assert.strictEqual(C.normalizeChannel('@imcoliez'), '@imcoliez');
  assert.strictEqual(C.normalizeChannel('https://www.youtube.com/@imcoliez'), 'https://www.youtube.com/@imcoliez');
  assert.strictEqual(C.normalizeChannel('https://example.com/x'), '');
  assert.strictEqual(C.normalizeChannel('https://youtube.com.evil.site/@x'), '');
  assert.strictEqual(C.normalizeChannel('https://evil.site/?q=youtube.com'), '');
  assert.strictEqual(C.normalizeChannel('http://www.youtube.com/@x'), '');
  assert.strictEqual(C.normalizeChannel('https://user@www.youtube.com/@x'), '');
  assert.strictEqual(C.normalizeChannel('javascript:alert(1)//youtube.com'), '');
  assert.strictEqual(C.normalizeChannel('https://WWW.YouTube.com/channel/UCabc?x=1#frag'), 'https://www.youtube.com/channel/UCabc?x=1');
  assert.strictEqual(C.normalizeChannel('https://youtu.be/dQw4w9WgXcQ'), 'https://youtu.be/dQw4w9WgXcQ');
  assert.strictEqual(C.normalizeChannel('a b'), '');
});

test('placeFull puts sentences in their block, skips moments and drops overflow', () => {
  const blocks = [
    { tip: 'anlatim', t0: 0, t1: 10, cumleler: [{ metin: 'a', cagri: false }, { metin: 'b', cagri: true }] },
    { tip: 'an', t0: 10, t1: 18 },
    { tip: 'anlatim', t0: 18, t1: 25, cumleler: [{ metin: 'c' }, { metin: 'd' }] },
    { tip: 'an', t0: 25, t1: 30 }
  ];
  const lines = [{ wav: 'a.wav', sure: 4 }, { wav: 'b.wav', sure: 4 }, { wav: 'c.wav', sure: 5 }, { wav: 'd.wav', sure: 5 }];
  const r = C.placeFull(blocks, lines);
  assert.deepStrictEqual(r.place.map((p) => [p.wav, p.at]), [['a.wav', 0.3], ['b.wav', 4.55], ['c.wav', 18.3]]);
  assert.deepStrictEqual(r.ranges, [[0.3, 8.55], [18.3, 23.3]]);
  assert.deepStrictEqual(r.ctas, [4.55]);
  assert.deepStrictEqual(r.dropped, ['d']);
});

test('panel kaydi: CEP gibi module tanimliyken de global ACSTUDIOCORE yazilir', () => {
  // CEP panelinde Node acik oldugu icin module de vardir; yalnizca module.exports'a yazmak paneli bozuyordu
  assert.ok(globalThis.ACSTUDIOCORE && typeof globalThis.ACSTUDIOCORE.parseProgress === 'function');
});

test('errorText: tqdm ilerleme cubuklari ve PROGRESS satirlari hata metnine girmez', () => {
  const tail = '\r  0%|          | 0/226 [00:00<?, ?it/s]\r  1%|  | 2/226 [00:04<08:21,  2.24s/it]\nPROGRESS {"asama":"aday"}\n';
  assert.strictEqual(C.errorText(tail, 1), 'İşlem yarıda kesildi (kod 1).');
  assert.strictEqual(C.errorText(tail + 'RuntimeError: HIP out of memory\n', 1), 'RuntimeError: HIP out of memory');
});

test('creatorName: kanal adindan hikayedeki isim, kulp/link isim sayilmaz', () => {
  assert.strictEqual(C.creatorName('Ben Coliez!'), 'Coliez');
  assert.strictEqual(C.creatorName('  ben  Coliez ! '), 'Coliez');
  assert.strictEqual(C.creatorName('Ahmet Oyunda'), 'Ahmet Oyunda');
  assert.strictEqual(C.creatorName('@imcoliez'), '');
  assert.strictEqual(C.creatorName('https://www.youtube.com/@x'), '');
  assert.strictEqual(C.creatorName(null), '');
});

test('creatorName: emoji, tirnak, ayrac temizlenir; Python creator_name ile ayni', () => {
  assert.strictEqual(C.creatorName('Coliez \u{1F3AE}\u{1F525}'), 'Coliez');
  assert.strictEqual(C.creatorName('"Coliez" (Oyun)'), 'Coliez Oyun');
  assert.strictEqual(C.creatorName('[TR] Coliez {resmi}'), 'TR Coliez resmi');
  assert.strictEqual(C.creatorName('Coliez | Oyun Kanalı'), 'Coliez');
  assert.strictEqual(C.creatorName('Ben Coliez! \u{1F3AE} "resmi"'), 'Coliez');
  assert.strictEqual(C.creatorName('Ben 10 Oyunda'), 'Ben 10 Oyunda');
  assert.strictEqual(C.creatorName('Ben Ben Coliez'), 'Coliez');
  assert.strictEqual(C.creatorName('Ben !'), '');
  assert.strictEqual(C.creatorName('kanal www.site.com'), '');
  assert.strictEqual(C.creatorName('Çok Uzun Bir Kanal Adı Burada Devam Ediyor'), 'Çok Uzun Bir Kanal Adı');
  assert.strictEqual(C.creatorName('A'.repeat(40)).length, 24);
});

test('isModelMissing: Hugging Face internetsiz/onbellekte yok hatalari taninir', () => {
  assert.ok(C.isModelMissing('huggingface_hub.errors.LocalEntryNotFoundError: Cannot find an appropriate cached snapshot folder'));
  assert.ok(C.isModelMissing("We couldn't connect to 'https://huggingface.co' to load this file"));
  assert.ok(!C.isModelMissing('RuntimeError: HIP out of memory'));
});

test('voiceGate decides whether Do-it-all must learn the voice first', () => {
  assert.strictEqual(C.voiceGate({ storyOn: false, hasProfile: false, hasChannel: false }), 'go');
  assert.strictEqual(C.voiceGate({ storyOn: true, hasProfile: true, hasChannel: false }), 'go');
  assert.strictEqual(C.voiceGate({ storyOn: true, hasProfile: false, hasChannel: true }), 'learn');
  assert.strictEqual(C.voiceGate({ storyOn: true, hasProfile: false, hasChannel: false }), 'connect');
  assert.strictEqual(C.voiceGate(), 'go');
});
