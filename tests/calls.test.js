// node --test tests/calls.test.js - "abone olun / begenin / yorum yapin" isteklerini duyma ve panelleri yerlestirme
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/studio-core.js'), P = require('../js/subpanel.js');
const said = (line, s0) => line.split(' ').map((text, i) => ({ text, s: (s0 || 0) + i * 0.4, e: (s0 || 0) + i * 0.4 + 0.3 }));
const kinds = (t) => Array.from(new Set(C.findCalls(said(t)).map((c) => c.kind))).sort().join(' ');
const ASKED = {
  sub: ['abone olun', 'Abone ol!', 'kanala abone olmayı unutmayın', 'abone olmayı da unutma', 'abone olursanız çok sevinirim', 'abone olur musunuz', 'abone olabilirsiniz arkadaşlar', 'abone olmadıysanız olun artık',
    'a bone olun', 'abo ne olun', 'aboneyi olun', "abone'yi olun", 'habone olun', 'abona olun', 'aboneolun', 'abone olum lütfen', 'abone olsanıza ya', 'hadi abone olalım', 'abone olmanızı rica ediyorum',
    'abone butonuna basın', 'abone tuşuna basmayı unutmayın', 'abone kalın', 'abone olmak ister misiniz', 'olun abone', 'bir abone olun ya', 'hâlâ abone değilseniz abone olun', 'kanala abone oldunuz mu',
    'zile basın', 'zile basmayı unutmayın', 'zili açın', 'bildirimleri açın', 'bildirimleri açmayı unutmayın', 'kanalı takip edin', 'takip etmeyi unutmayın', 'arkadaşlar takip edin', 'takipte kalın', 'takibe alın',
    'kanalı destekleyin', 'kanala katılın', 'kanala destek olun', 'abone olmayanlar abone olsun', 'abone olun diye söylüyorum hep', 'abone bekliyorum sizden', 'kanala yeni gelenler abone olursa sevinirim', 'eğer abone değilsen abone ol',
    'subscribe to the channel', 'consider subscribing', 'dont forget to subscribe', 'hit the bell', 'turn on notifications', 'follow for more', 'make sure you are subscribed'],
  like: ['beğenin', 'videoyu beğenin', 'videoyu beğenmeyi unutmayın', 'beğenmeyi unutmayın', 'beyenmeyi unutmayın', 'videoyu beğenirseniz sevinirim', 'videoyu beğenir misiniz', 'beğenseniz ne güzel olur', 'be ğenin videoyu', 'like atın', 'layk atın', 'bir like atın',
    'like at kanka', 'like atar mısınız', 'like atmayı unutmayın', "like'layın", 'layklayın', "like'ı patlatın", 'like tuşuna basın', 'beğeni atın', 'beğeni bırakın', "beğeninizi esirgemeyin", 'like bekliyorum', 'like gelsin', 'videoyu beğendiyseniz like atın',
    'videoyu hâlâ beğenmediyseniz ne bekliyorsunuz', 'atın like', 'like atıyoruz hemen', 'like this video', 'smash the like button', 'drop a like', 'give it a thumbs up'],
  comment: ['yorum yapın', 'yorum yapmayı unutmayın', 'yorum yazın', 'yorum atın', 'yorumlara yazın', 'yorumlarda buluşalım', 'yorumlarda görüşürüz', 'yorumlarda belirtin', 'yorumlarda görüşelim', 'yorumlarınızı bekliyorum', 'yorumlarınızı bırakın', 'yorum yaparsanız okurum',
    'yorum lara yazın', 'yazın yorumlara', 'yorum yapar mısınız', 'düşüncelerinizi yazın', 'fikirlerinizi yorumlarda paylaşın', 'aşağıya yazın', 'yorumlara alalım sizi', 'yorumları doldurun', 'yorum yapabilirsiniz',
    'comment down below', 'leave a comment', 'let me know in the comments', 'tell me in the comments what you think'],
  'like sub': ['beğenin abone', 'beğenin abone demiş ama', 'like ve abone unutmayın', 'abone olun beğenin', 'like atıp abone olun', 'abone like gelsin', 'beğenmeyi ve abone olmayı unutmayın', 'like and subscribe', 'videoyu beğenip kanala abone olmayı unutmayın'],
  'comment like sub': ['beğenin abone olun yorum yapın', 'like abone yorum unutmayın', 'abone olmayı beğenmeyi ve yorum yapmayı unutmayın', 'like abone ve yorum atın', 'like comment and subscribe'],
  'comment like': ['like atın yorum yapın', 'beğeni ve yorum bekliyorum', 'videoyu beğenin ve yorum yazın'],
  'comment sub': ['abone olun yorumlarda buluşalım']
};
const TOLD = ['bin abone olduk', 'yorumları okudum', 'yüz bin abone olduk arkadaşlar', '10 bin abone olalım dedik oldu', 'abone sayısı arttı', 'abone olan herkese teşekkürler', 'yeni abone olanlar hoş geldi', 'abone olmayı unutmuşum', 'abone olmayın sakın',
  'abone olun dedi adam', 'abone olup gitmiş adam', 'abone geldi', 'abonelerim çok iyi', 'aboneliğim bitmiş', 'abone olmanıza gerek yok', 'spora abone oldum', 'bone taktı kafasına', 'kanalı takip ediyorum abi', 'beni takip et', 'beni takip edin çabuk',
  'adamı takip edin', 'kapının ziline basın', 'zile bas', 'bana destek olun arkamdan', 'ben bunu beğendim', 'bu kılıcı beğenin', 'onu beğenmedi', 'çok beğeniyorum bu oyunu', 'bu silahı beğenen var mı', 'videoyu beğenmişler', 'videoyu beğenmediyseniz de canınız sağ olsun',
  'like atmış biri', 'like geldi', 'bin like gelmiş', 'like atmayın', 'laik bir ülkede yaşıyoruz', 'yorum yapmışlar', 'yorum yapan arkadaş haklı', 'yorumlarda yazmışsınız', 'yorumları gidene kadar cevaplarım', 'yorumlara bakıyorum', 'yorum yapmayın', 'yorumları okuyorum at geliyor',
  'bildirim geldi telefona', 'kapıyı açın', 'aşağıya inin', 'aşağıda düşman var ateş at', 'ok atın', 'şunu yapın', 'köyü yağmala at bas', 'buraya yazın adını', 'yerine geçin', 'videoyu çekiyorum artık', 'kanal boş kaldı', 'kapıyı açın zil çalıyor', 'yorum yapıyorsunuz sağ olun', 'yorumlarda yazdığınız gibi yapıyorum', 'bu adamın kanalına abone olmuştum',
  'I like the way', 'I like this video game', 'it looks like the channel is dead', 'people subscribe to him', 'he left a mark in the comments', 'follow me quick', 'I read the comments', 'the bell is ringing', 'they like and subscribe', ''];

for (const want of Object.keys(ASKED)) test(`heard as ${want}`, () => { for (const t of ASKED[want]) assert.strictEqual(kinds(t), want, t); });
test('things merely told, reported or refused are not calls', () => { for (const t of TOLD) assert.deepStrictEqual(C.findCalls(said(t)), [], t); });

test('odd recogniser output: one long text, joined marks, missing end', () => {
  assert.deepStrictEqual(C.findCalls([{ text: 'Videoyu beğenin, abone olun!', s: 10, e: 14 }]).map((c) => [c.kind, c.s]), [['like', 11], ['sub', 12]]);
  assert.deepStrictEqual(C.findCalls([{ text: 'abone', s: 1 }, { text: 'olun.', s: 1.4 }]), [{ s: 1, kind: 'sub' }]);
  assert.strictEqual(C.findCalls([{ text: 'Beg\u0306enin', s: 0, e: 1 }]).length, 1);
  assert.deepStrictEqual(C.findCalls([]), []);
});
test('the word itself sets the moment, not "video" said long before it', () => {
  assert.deepStrictEqual(C.findCalls(said('bu videonun sonuna geldik şimdi videoyu beğenmeyi unutmayın', 100)), [{ s: 102.4, kind: 'like' }]);
});

// Gercek kayit: videonun son saniyeleri, iki tur istek
const REAL = [[1880.13, 'videonun'], [1880.6, 'sonuna'], [1880.9, 'gelelim'], [1881.3, 'şimdi'], [1881.55, 'videoyu'], [1881.85, 'beğenmeyi'], [1882.25, 've'], [1882.35, 'kanala'], [1882.74, 'abone'], [1883.1, 'olmayı'], [1883.4, 'unutmayın'], [1884, 'görüşmek'],
  [1884.53, 'üzere'], [1884.8, 'serinin'], [1885, 'devamını'], [1885.3, 'istiyorsanız'], [1885.85, 'da'], [1885.95, 'beğenin'], [1886.22, 'abone'], [1886.43, 'demiş'], [1886.7, 'ama'], [1887, 'başka']].map(([s, text]) => ({ s, e: s + 0.25, text }));
const place = (calls, end, taken) => { const miss = []; return Object.assign(C.panelSpots(C.groupCalls(calls), { taken: taken || [], end, plan: P.plan, onMiss: (c) => miss.push(c) }), { miss }); };
const clicksOf = (spots) => [].concat(...spots.map((s) => s.clicks.map((c) => ({ kind: c.kind, t: s.at + c.at }))));
function sound(calls, spots, end, late) {
  const cl = clicksOf(spots);
  assert.strictEqual(cl.length + spots.miss.length, calls.length);
  spots.forEach((s, i) => {
    assert.ok(s.at >= 0 && s.at + s.dur <= end + 0.001, 'inside the video');
    if (i) assert.ok(s.at >= spots[i - 1].at + spots[i - 1].dur, 'no overlap');
    assert.deepStrictEqual(P.plan(s.clicks), { clicks: s.clicks, out: P.plan(s.clicks).out, dur: s.dur }, 'the drawn panel is the planned panel');
  });
  if (late !== undefined) cl.forEach((c, i) => assert.ok(c.kind === calls[i].kind && c.t - calls[i].s >= 0 && c.t - calls[i].s <= late, `${c.kind} ${c.t - calls[i].s}`));
}
test('real case: both rounds are answered by one panel, each click as the word is said', () => {
  const calls = C.findCalls(REAL), spots = place(calls, 1891.367);
  assert.deepStrictEqual(calls.map((c) => c.kind), ['like', 'sub', 'like', 'sub']);
  assert.strictEqual(spots.length, 1);
  sound(calls, spots, 1891.367, 0.65);
});
test('at the very end the panel gets shorter, clicks stay on time and the video does not grow', () => {
  for (const end of [1888.6, 1887.6, 1887.4]) { const calls = C.findCalls(REAL), s = place(calls, end); sound(calls, s, end, 0.65); assert.strictEqual(s.miss.length, 0); }
  const s = place([{ s: 599.7, kind: 'sub' }], 600); sound([{ s: 599.7, kind: 'sub' }], s, 600); assert.strictEqual(s.length, 1);
  assert.strictEqual(place([{ s: 0.2, kind: 'sub' }], 1).miss.length, 1);
});
test('repeated and scattered calls: nobody is dropped, nothing overlaps', () => {
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 300; n++) {
    let t = rnd() * 5; const calls = [];
    for (let i = 0; i < 12; i++) { t += 0.3 + rnd() * rnd() * 20; calls.push({ s: +t.toFixed(3), kind: P.ORDER[Math.floor(rnd() * 3)] }); }
    const s = place(calls, t + 4); sound(calls, s, t + 4); assert.strictEqual(s.miss.length, 0);
  }
});
test('running it again adds nothing; an older panel leaves room for the calls it did not answer', () => {
  const calls = C.findCalls(REAL), first = place(calls, 1891.367), again = first.map((x) => ({ s: x.at, e: x.at + x.dur }));
  assert.strictEqual(place(calls, 1891.367, again).length, 0);
  const s = place(calls, 1891.367, [{ s: 1879.677, e: 1884.477 }]);
  assert.deepStrictEqual(clicksOf(s).map((c) => c.kind), ['like', 'sub']);
  assert.ok(s[0].at >= 1884.477);
});
test('a button asked twice stays on and is pressed again', () => {
  const p = P.plan([{ kind: 'like', at: 1 }, { kind: 'sub', at: 2 }, { kind: 'like', at: 5 }]);
  assert.deepStrictEqual(P.pressed(p, 'like', 0.5), { on: false, dt: -1 });
  assert.deepStrictEqual(P.pressed(p, 'like', 4), { on: true, dt: 3 });
  assert.deepStrictEqual(P.pressed(p, 'like', 5), { on: true, dt: 0 });
  assert.ok(!P.pressed(p, 'comment', 6).on);
});
test('Shorts: a call after the closing text still gets the usual panel', () => {
  const o = { dur: 30, after: 3, before: 27.5, plan: P.plan };
  assert.strictEqual(C.shortPanelSpot(said('abone olun', 28.5), o).at, 12);
  const s = C.shortPanelSpot(said('videoyu beğenin abone olun', 25.5), o);
  assert.ok(s.at + s.dur <= 27.5 && s.clicks.length === 2);
});

test('a quiet call inside the talk is kept, the same words alone in silence are dropped', () => {
  const S = require('../js/speech.js'), seg = (s, e, t, p) => ({ s, e, t, words: t.split(' ').map((w, i) => ({ s: s + i * 0.3, e: s + i * 0.3 + 0.25, w, p })) });
  const quiet = seg(10, 13, 'abone olmayı unutmayın', 0.4);
  assert.ok(S.flattenWords([seg(6, 9, 'görüşmek üzere arkadaşlar', 0.9), quiet], 0, 'tr').some((w) => /abone/.test(w.text)));
  assert.equal(S.flattenWords([seg(1, 3, 'bir şey söyledim', 0.9), quiet], 0, 'tr').filter((w) => /abone/.test(w.text)).length, 0);
});
