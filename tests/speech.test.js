// node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/speech.js');
const D = require('../js/dsp.js');

const rules = S.parseRules(S.DEFAULT_LIST);

test('kufurleri ekleriyle birlikte bulur', () => {
  const bad = ['siktir', 'Siktir,', 'sikeyim', 'siktiğimin', 'SİKTİR', 'amk', 'AMK.', 'amına', 'amınakoyim', 'amcık',
    'orospu', 'orospu-çocuğu', 'piç', 'piçler', 'yarrak', 'yarağı', 'göt', 'götveren', 'götün', 'kahpe', 'pezevenk',
    'ibne', 'yavşak', 'aq', 'oç', 'fuck', 'fucking', 'shit', 's***', 'amkk', 'taşşak', 'puşt'];
  for (const w of bad) assert.equal(S.isProfane(w, rules), true, w);
});

test('normal kelimeleri sansurlemez (yanlis pozitif yok)', () => {
  const ok = ['götür', 'götürdü', 'götürüyor', 'Götürecek', 'sıkıntı', 'sıkı', 'sıktı', 'sikke', 'siklon', 'ama', 'amin',
    'amca', 'ana', 'anan', 'yarar', 'yara', 'yarasa', 'pic', 'mal', 'lan', 'bok', 'boks', 'salak', 'kardeşim',
    'oğlum', 'tamam', 'gerizekalı', 'Ama', 'Amerika', 'amaç', 'kahve', 'ibadet', 'gavur', 'mkü'];
  for (const w of ok) assert.equal(S.isProfane(w, rules), false, w);
});

test('Whisper hayalet cumleleri (Altyazi M.K.) atilir, mk sansurlenmez', () => {
  const segs = [
    { s: 0, e: 2, t: 'Altyazı M.K.', words: [{ s: 0, e: 1, w: 'Altyazı', p: 0.5 }, { s: 1, e: 2, w: 'M.K.', p: 0.5 }] },
    { s: 3, e: 4, t: 'İzlediğiniz için teşekkürler.', words: [{ s: 3, e: 4, w: 'İzlediğiniz', p: 0.4 }] },
    { s: 5, e: 6, t: 'amk oğlum', words: [{ s: 5, e: 5.3, w: 'amk', p: 0.9 }, { s: 5.4, e: 6, w: 'oğlum', p: 0.9 }] }
  ];
  const w = S.flattenWords(segs, 10);
  assert.deepEqual(w.map((x) => x.text), ['amk', 'oğlum']);
  assert.equal(w[0].s, 15);
  assert.equal(w[0].ms, 15);
});

test('findProfane: "amına koyayım" kalibinda iki kelime de sansurlenir', () => {
  const w = (text, s) => ({ text, s, e: s + 0.3 });
  const words = [w('ananın', 0), w('amına', 0.35), w('koyayım', 0.7), w('koyacağım', 1.1), w('tamam', 3)];
  assert.deepEqual(S.findProfane(words, rules), [false, true, true, false, false]);
  // uzak ise devam kelimesi sansurlenmez
  assert.deepEqual(S.findProfane([w('amına', 0), w('koy', 2)], rules), [true, false]);
});

test('mergeRanges yakin araliklari birlestirir', () => {
  assert.deepEqual(S.mergeRanges([[5, 6], [1, 2], [2.1, 3]], 0.15), [[1, 3], [5, 6]]);
});

test('kullanici listesi: istisna ve kapali satirlar', () => {
  const r = S.parseRules('lan\n# mal\nbok\n!boks*');
  assert.equal(S.isProfane('lan', r), true);
  assert.equal(S.isProfane('mal', r), false);
  assert.equal(S.isProfane('bok', r), true);
  assert.equal(S.isProfane('boks', r), false);
});

test('maskWord noktalamayi korur', () => {
  assert.equal(S.maskWord('siktir,'), 's*****,');
  assert.equal(S.maskWord('"amk"'), '"a**"');
  assert.equal(S.maskWord('aq'), 'a*');
});

test('buildLines: uzunluk, bosluk ve cumle sonu ile boler, maskeler', () => {
  const words = [
    { s: 0, e: 0.3, text: 'Ben', seg: 0 }, { s: 0.35, e: 0.8, text: 'pavyondayım', seg: 0 },
    { s: 0.85, e: 1.2, text: 'kardeşim,', seg: 0 }, { s: 1.25, e: 1.5, text: 'siktir', seg: 0 },
    { s: 1.55, e: 1.9, text: 'git.', seg: 0 }, { s: 3.5, e: 3.9, text: 'Tamam', seg: 1 }
  ];
  const lines = S.buildLines(words, { maxChars: 38, mask: (w) => S.isProfane(w.text, rules) });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, 'Ben pavyondayım kardeşim, s***** git');
  assert.equal(lines[1].text, 'Tamam');
  assert.ok(lines[0].e <= lines[1].s);
  const short = S.buildLines(words, { maxChars: 12 });
  assert.ok(short.every((l) => l.text.length <= 12 || !l.text.includes(' ')));
});

test('speechProtect: kelimeleri pay ile birlestirir, dolgulari istege bagli atlar', () => {
  const w = [{ s: 1, e: 1.5, text: 'merhaba' }, { s: 1.6, e: 2, text: 'eee' }, { s: 5, e: 5.4, text: 'evet' }];
  assert.deepEqual(S.speechProtect(w, 0.1, false), [[0.9, 2.1], [4.9, 5.5]]);
  assert.deepEqual(S.speechProtect(w, 0.1, true), [[0.9, 1.6], [4.9, 5.5]]);
});

test('konusma korumasi sessizlik kesiminden kelimeyi cikarir', () => {
  // kisik sesli kelime 2.0-2.6 sessizlik sanilmis
  const cuts = [[1.5, 3.5]];
  const protect = S.speechProtect([{ s: 2.0, e: 2.6, text: 'evet' }], 0.1, false);
  assert.deepEqual(D.sub(cuts, protect).map((x) => x.map((v) => +v.toFixed(3))), [[1.5, 1.9], [2.7, 3.5]]);
});

test('mapSubtitles kelimeleri kesim sonrasi zamana tasir ve alanlari korur', () => {
  const clips = [{ key: 'k', media: 'm', stream: 1, start: 0, end: 10, inPoint: 0, outPoint: 10 }];
  const pieces = D.postCutPieces(clips, [[2, 4]], true);
  const out = D.mapSubtitles([{ s: 5, e: 5.1, text: 'amk', p: 0.9, seg: 3 }], pieces, 0.02);
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].s - 3) < 1e-9 && Math.abs(out[0].e - 3.1) < 1e-9);
  assert.equal(out[0].seg, 3);
  // eski cagrilar (minDur yok) degismedi
  assert.equal(D.mapSubtitles([{ s: 5, e: 5.1, text: 'x' }], pieces).length, 0);
});

test('censorRange uzun kelimeyi kirpar ve pay ekler', () => {
  assert.deepEqual(S.censorRange({ s: 1, e: 1.4 }, 0.05).map((v) => +v.toFixed(3)), [0.95, 1.45]);
  assert.deepEqual(S.censorRange({ s: 0, e: 4 }, 0).map((v) => +v.toFixed(3)), [2.6, 4]);
});

test('applyProtect: sesli kelime parcasi korunur, ses tabanindaki kayik kelime zamani kesilir', () => {
  const cuts = [[0, 2], [5, 7]];
  const prot = [[1, 1.5], [6, 6.5]];
  // 1-1.5 sesli (-30 dB), 6-6.5 sessiz (-60 dB)
  const peak = (a, b) => (a < 2 ? -30 : -60);
  const r = S.applyProtect(cuts, prot, peak, -50, 0.12);
  assert.deepEqual(r.cuts, [[0, 1], [1.5, 2], [5, 7]]);
  assert.ok(Math.abs(r.rescued - 0.5) < 1e-9);
  assert.ok(Math.abs(r.dropped - 0.5) < 1e-9);
});

test('uzatilmis yazim yakalanir, istisnalar korunur', () => {
  for (const w of ['Ammına...', 'siktirrr', 'fuuuck', 'yarrrak', 'orrospu']) assert.equal(S.isProfane(w, rules), true, w);
  for (const w of ['sikke', 'Sikkeler', 'götürrr', 'yara', 'amma', 'Ammonyak', 'saat', 'sıkkın']) assert.equal(S.isProfane(w, rules), false, w);
});

test('snapToSpeech: kelimeyi VAD konusma parcasina oturtur', () => {
  const speech = [[20.9, 24.96], [26.82, 27.58], [29.51, 32.8]];
  const r = S.snapToSpeech({ s: 26.66, e: 27.36 }, speech);
  assert.equal(r.snapped, true);
  assert.equal(r.s, 26.82);
  assert.equal(r.e, 27.58); // uzatilan son hece dahil
  assert.equal(S.snapToSpeech({ s: 28.0, e: 28.5 }, speech).snapped, false);
});

test('matchRefined: kaymis ilk gecisi pencere sonucuyla duzeltir, dogrulanamayani isaretler', () => {
  const cands = [{ s: 29.0, e: 29.64, ms: 29.0, me: 29.64, text: 'Amına...', p: 0.48 }, { s: 50, e: 50.3, text: 'siktir', p: 0.6 }];
  const wins = [
    { words: [{ s: 24.2, e: 24.34, w: 'lan', p: 0.9 }, { s: 26.66, e: 27.36, w: 'amına', p: 0.7 }, { s: 28.42, e: 29.82, w: 'ya', p: 0.5 }] },
    { words: [{ s: 49.5, e: 50.2, w: 'sıkıntı', p: 0.9 }] }
  ];
  const r = S.matchRefined(cands, wins, rules);
  assert.equal(r.length, 2);
  assert.equal(r[0].confirmed, true);
  assert.equal(r[0].s, 26.66);
  assert.equal(r[1].confirmed, false);
  assert.equal(r[1].s, 50);
});

test('matchRefined: ayni penceredeki yakin kufurler karismaz, duyulmayan aday kendi yerinde kalir', () => {
  const cands = [{ key: 'm', s: 10, e: 10.4, text: 'siktir', p: 0.7 }, { key: 'm', s: 13, e: 13.4, text: 'amk', p: 0.7 }];
  const first = { s: 10.1, e: 10.5, w: 'siktir', p: 0.9 }, second = { s: 13.6, e: 13.9, w: 'amk', p: 0.9 };
  const both = { words: [first, second] }, one = { words: [second] };
  const show = (r) => r.map((x) => [x.s, x.confirmed]);
  assert.deepEqual(show(S.matchRefined(cands, [both, both], rules)), [[10.1, true], [13.6, true]]);
  assert.deepEqual(show(S.matchRefined(cands, [one, one], rules)), [[10, false], [13.6, true]]);
  // pencerede ilk geciste kacan kufur yine eklenir
  assert.deepEqual(show(S.matchRefined([cands[0]], [both], rules)), [[10.1, true], [13.6, true]]);
});

test('flattenWords kesme isaretli parcalari yapistirir, buildLines cumle basini buyutur', () => {
  const segs = [{ s: 0, e: 3, t: 'x', words: [
    { s: 0, e: 0.3, w: 'polisler', p: 0.9 }, { s: 0.3, e: 0.5, w: 'NPC', p: 0.9 }, { s: 0.5, e: 0.7, w: "'ler", p: 0.8 },
    { s: 0.8, e: 1, w: 'hiç.', p: 0.9 }, { s: 1.1, e: 1.3, w: 'ileri', p: 0.9 }, { s: 1.3, e: 1.4, w: ',', p: 0.9 }, { s: 1.5, e: 1.8, w: 'ısırdı', p: 0.9 }] }];
  const w = S.flattenWords(segs, 0);
  assert.deepEqual(w.map((x) => x.text), ['polisler', "NPC'ler", 'hiç.', 'ileri,', 'ısırdı']);
  assert.equal(w[1].e, 0.7);
  assert.equal(w[1].p, 0.8);
  assert.deepEqual(S.buildLines(w, { maxChars: 60 }).map((l) => l.text), ["Polisler NPC'ler hiç. İleri, ısırdı"]);
});

test('genis liste: kufurler ve ifadeler yakalanir', () => {
  const r = S.parseRules(S.DEFAULT_LIST);
  for (const w of ['hassiktir', 'siktirgit', 'sikik', 'amcığı', 'amınakoyim', 'taşağı', 'götveren', 'orospuçocuğu', 'kevaşe',
    'dürzü', 'yarrağı', 'kaltağa', 'pezevengin', 'yavşağı', 'kancığı', 'bullshit', 'motherfucker', 'cocksucker', 'pussy', 'piçlik', 'ibnelik', 'kancıklık', 'amkk', 'aq'])
    assert.equal(S.isProfane(w, r), true, w);
  const W = (t, s) => ({ text: t, s, e: s + 0.3 });
  assert.deepEqual(S.findProfane([W('ananı', 0), W('sikeyim', 0.4), W('dedi', 2)], r), [true, true, false]);
  assert.deepEqual(S.findProfane([W('amına', 0), W('koyduğumun', 0.35)], r), [true, true]);
  assert.deepEqual(S.findProfane([W('ana', 0), W('sikti', 1.5)], r), [false, true]); // uzak: ifade degil
});

test('genis liste: normal kelimeler karismaz', () => {
  const r = S.parseRules(S.DEFAULT_LIST + '\n' + S.INSULT_LIST);
  const ok = ['götür', 'götürdük', 'Göteborg', 'gotik', 'sikke', 'siklet', 'siklamen', 'siklon', 'sikinti', 'sıkıntı', 'sıkıcı',
    'yaramaz', 'yaram', 'yarar', 'yarasa', 'yarattı', 'malzeme', 'mallar', 'mali', 'malum', 'amin', 'amca', 'amaç', 'amir',
    'amiral', 'amatör', 'ambulans', 'aminoasit', 'amonyak', 'ama', 'boks', 'bokser', 'salata', 'salça', 'cocktail', 'cockpit',
    'Dickens', 'aqua', 'taşa', 'taşıdı', 'ibni', 'enayiler'.slice(0, 3), 'yalaka', 'yalakalık', 'kahve', 'pickup', 'analiz',
    'oğlum', 'kardeşim', 'lan', 'ulan', 'git', 'koy', 'koydum', 'tamam'];
  for (const w of ok) assert.equal(S.isProfane(w, r), false, w);
  const W = (t, s) => ({ text: t, s, e: s + 0.3 });
  assert.deepEqual(S.findProfane([W('mal', 0), W('sahibi', 0.35), W('geldi', 0.7)], r), [false, false, false]);
  assert.deepEqual(S.findProfane([W('tam', 0), W('bir', 0.35), W('mal', 0.7)], r), [false, false, true]);
  assert.deepEqual(S.findProfane([W('geri', 0), W('zekalı', 0.35), W('geri', 3), W('döndü', 3.35)], r), [true, true, false, false]);
});

test('hakaret listesi kapaliyken hakaretler sansurlenmez', () => {
  const r = S.parseRules(S.DEFAULT_LIST);
  for (const w of ['salak', 'aptal', 'gerizekalı', 'mal', 'şerefsiz', 'bok']) assert.equal(S.isProfane(w, r), false, w);
});

test('buildAss presets: tek kelime, kutu, sade, konum', () => {
  const words = [{ s: 0, e: 0.4, text: 'merhaba' }, { s: 0.5, e: 0.9, text: 'ilk' }, { s: 1, e: 1.5, text: 'video' }];
  const lines = [{ s: 0, e: 1.6, text: 'merhaba ilk video', words }];
  const dlg = (a) => a.split('\r\n').filter((l) => l.startsWith('Dialogue:'));
  const tek = S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek' });
  assert.strictEqual(dlg(tek).length, 3);
  assert.ok(dlg(tek)[1].includes('}İLK{'), dlg(tek)[1]);
  assert.match(tek, /Style: Coliez,Arial Black,[^\r]*,1,\d+,\d+,5,/);
  const kutu = S.buildAss(lines, { w: 1920, h: 1080, preset: 'kutu', pos: 'ust' });
  assert.match(kutu, /,3,\d+,0,8,/);
  const sade = S.buildAss(lines, { w: 1920, h: 1080, preset: 'sade' });
  assert.strictEqual(dlg(sade).length, 1);
  const klasik = S.buildAss(lines, { w: 1920, h: 1080, color: '#ff0000' });
  assert.strictEqual(dlg(klasik).length, 3);
  assert.ok(dlg(klasik)[0].toUpperCase().includes('&H000000FF&'));
});

test('flattenWords joins split numbers and suffixes', () => {
  const S = require('../js/speech.js');
  const ws = [{ s: 0, e: 0.3, w: '10', p: 0.9 }, { s: 0.3, e: 0.6, w: '.000', p: 0.9 }, { s: 0.7, e: 1, w: 'Lester', p: 0.9 }, { s: 1, e: 1.1, w: "'i", p: 0.9 }, { s: 1.2, e: 1.4, w: 'arayıp', p: 0.9 }];
  const out = S.flattenWords([{ t: 'x', words: ws }], 0).map((w) => w.text);
  assert.deepStrictEqual(out, ['10.000', "Lester'i", 'arayıp']);
});

test('correction dictionary replaces words, keeps suffix and punctuation, merges phrases', () => {
  const S = require('../js/speech.js');
  const d = S.parseDict("# not\nZannet = Samet\nliste ri => Lester'i\nbozuk satir");
  assert.strictEqual(d.length, 2);
  const W = (t, i) => ({ s: i, e: i + 0.5, text: t, p: 0.3 });
  const out = S.applyDict(["Zannet'e!", 'liste', 'ri', 'arayıp', 'ZANNET'].map(W), d);
  assert.deepStrictEqual(out.map((w) => w.text), ["Samet'e!", "Lester'i", 'arayıp', 'Samet']);
  assert.deepStrictEqual([out[1].s, out[1].e], [1, 2.5]);
  assert.strictEqual(out[0].fixed, true);
});

test('learnPairs learns single-word fixes only when word count matches', () => {
  const S = require('../js/speech.js');
  const W = (t) => ({ s: 0, e: 1, text: t });
  assert.deepStrictEqual(S.learnPairs([W("Zannet'e"), W('bak'), W('listeri')], "Samet'e bak Lester'i"), ['zannet = Samet', "listeri = Lester'i"]);
  assert.deepStrictEqual(S.learnPairs([W('a'), W('b')], 'tek'), []);
  // cumleye ozel kucuk harfli degisiklikler ve sansurlu kelimeler ogrenilmez
  assert.deepStrictEqual(S.learnPairs([W('o'), W('oluyor')], 'o duruyor'), []);
  assert.deepStrictEqual(S.learnPairs([W('ve'), W('bu')], 'Ama bu'), []);
  assert.deepStrictEqual(S.learnPairs([W('**k')], 'Sik'), []);
  assert.deepStrictEqual(S.learnPairs([W('ben'), W('Koreyiz')], 'ben Coliez'), ['koreyiz = Coliez']);
  assert.strictEqual(S.addToDict('Zannet = Samet\n', ['zannet = Samet', 'x = y']), 'Zannet = Samet\nx = y\n');
});

test('subtitles: title-case segments are lowered, names kept, lone dots dropped, orphans balanced', () => {
  const S = require('../js/speech.js');
  const seg = (t, s) => ({ t, words: t.split(' ').map((w, i) => ({ s: s + i * 0.3, e: s + i * 0.3 + 0.25, w })) });
  const words = S.flattenWords([
    seg('Merhaba Arkadaşlar Ben Koreyiz Arkadaşlar', 0),
    { t: '...', words: [{ s: 1.8, e: 2.5, w: '...' }] },
    seg('GTA 5 Online Samet Mehmet Ben Falan Öyle', 5),
    seg('dün Samet ile gittik', 10)
  ], 0);
  assert.ok(!words.some((w) => w.text === '...'), 'tek basina noktalar satir olmaz');
  const lines = S.buildLines(words, {}).map((l) => l.text);
  assert.deepStrictEqual(lines.slice(0, 2), ['Merhaba arkadaşlar ben', 'koreyiz arkadaşlar']);
  assert.match(lines[2], /^GTA 5 online Samet mehmet/);
});

test('subtitles: a sentence ending is not pushed to the start of the next line', () => {
  const W = (t, s, seg) => ({ text: t, s, e: s + 0.3, seg });
  const ws = [W('Ben', 0, 1), W('sana', 0.35, 1), W('arkadan', 0.7, 1), W('gelirken', 1.05, 1), W('vurmamışım', 1.4, 1),
    W('bilerek', 1.75, 1), W('Sen', 2.1, 2), W('beni', 2.45, 2), W('niye', 2.8, 2), W('patlatıyorsun', 3.15, 2)];
  const lines = S.buildLines(ws, { maxChars: 36, maxDur: 5, gap: 0.7 }).map((l) => l.text);
  assert.deepEqual(lines, ['Ben sana arkadan gelirken', 'vurmamışım bilerek', 'Sen beni niye patlatıyorsun']);
});

test('altyazi dili: Turkce buyuk harf kurali yalnizca Turkcede', () => {
  const words = [{ s: 0, e: 0.4, text: 'this' }, { s: 0.5, e: 0.9, text: 'is' }, { s: 1, e: 1.5, text: 'it' }];
  const lines = [{ s: 0, e: 1.6, text: 'this is it', words }];
  const dlg = (a) => a.split('\r\n').filter((l) => l.startsWith('Dialogue:'));
  const en = S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek', lang: 'en' });
  assert.ok(dlg(en)[1].includes('}IS{'), dlg(en)[1]);
  const tr = S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek', lang: 'tr' });
  assert.ok(dlg(tr)[1].includes('}İS{'), dlg(tr)[1]);
  // dil verilmezse eski davranis (Turkce)
  assert.ok(dlg(S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek' }))[1].includes('}İS{'));
  // otomatik: Turkceye ozgu harf yoksa duz buyuk harf
  assert.ok(dlg(S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek', lang: 'auto' }))[1].includes('}IS{'));
  assert.strictEqual(S.isTurkish('auto', 'geliyoruz şimdi'), true);
  assert.strictEqual(S.isTurkish('auto', 'I am here'), false);
  assert.strictEqual(S.upperFor('istanbul', false), 'ISTANBUL');
  assert.strictEqual(S.upperFor('istanbul', true), 'İSTANBUL');
});

test('auto dil: once Whisper in buldugu dil, yoksa harf + sik Turkce kelime yedegi', () => {
  assert.strictEqual(S.resolveLang('auto', 'en'), 'en');
  assert.strictEqual(S.resolveLang('auto', ''), 'auto');
  assert.strictEqual(S.resolveLang('tr', 'en'), 'tr');   // elle secilen dil ezilmez
  assert.strictEqual(S.isTurkish('auto', 'geliyoruz şimdi', 'en'), false);
  assert.strictEqual(S.isTurkish('auto', 'it works', 'tr'), true);
  // harf yok ama sik Turkce kelimeler var
  assert.strictEqual(S.isTurkish('auto', 'bu araba cok hizli ve bir de kirmizi'), true);
  assert.strictEqual(S.looksTurkish('ne pas oublier le vin'), false);
  const lines = [{ s: 0, e: 1, text: 'is', parts: [{ text: 'is', s: 0, e: 1 }] }];
  const dlg = (ass) => ass.split('\n').filter((l) => l.startsWith('Dialogue'));
  assert.ok(dlg(S.buildAss(lines, { w: 1080, h: 1920, preset: 'tek', lang: 'auto', detected: 'tr' }))[0].includes('İS'));
  const fw = S.flattenWords([{ s: 0, e: 1, t: 'Bu Bir Test Cümlesi', words: [] }], 0, 'auto', 'en');
  assert.ok(fw.length > 0);
});

test('buildLines: cumle basi buyuk harf dile gore (i -> I / İ)', () => {
  const ws = [{ s: 0, e: 0.3, text: 'it', seg: 0 }, { s: 0.4, e: 0.8, text: 'works.', seg: 0 }];
  assert.strictEqual(S.buildLines(ws, { lang: 'en' })[0].text.charAt(0), 'I');
  assert.strictEqual(S.buildLines(ws, { lang: 'tr' })[0].text.charAt(0), 'İ');
});

test('flattenWords: Ingilizce baslik-harfli segmentte I -> i (ı degil)', () => {
  const segs = [{ s: 0, e: 2, t: 'x', words: [{ s: 0, e: 0.3, w: 'Hello' }, { s: 0.4, e: 0.6, w: 'In' }, { s: 0.7, e: 0.9, w: 'There' }, { s: 1, e: 1.2, w: 'Indeed' }] },
    { s: 3, e: 4, t: 'y', words: [{ s: 3, e: 3.3, w: 'normal' }, { s: 3.4, e: 3.6, w: 'text' }] }];
  const en = S.flattenWords(segs, 0, 'en').map((w) => w.text);
  assert.ok(en.includes('in') && en.includes('indeed'), en.join(' '));
  const tr = S.flattenWords(segs, 0, 'tr').map((w) => w.text);
  assert.ok(tr.includes('ın'), tr.join(' '));
});
