// Chat Coliez'in isleri: acik komutlar, ayar bulma, deger uydurma
const test = require('node:test'), assert = require('node:assert');
const X = require('../js/bot-acts.js'), B = require('../js/bot-core.js');
const P = (s) => { const r = X.parse(s); return r && r.map((j) => j.id + (j.deger ? ' ' + j.deger : '')).join(', '); };

test('acik komutlar modele sorulmadan anlasilir', () => {
  const ok = { '10 kapak yap': 'kapak_yap 10', 'aga bana 10 tane kapak başlat': 'kapak_yap 10', 'kapak yapımlarını başlat': 'kapak_yap', 'beş tane shorts çıkar': 'shorts_yap 5', 'Shortsları başlat': 'shorts_yap', 'sessizlikleri kes': 'kes',
    'Hepsini yap': 'hepsini_yap', 'küfürleri sansürle': 'sansur', 'altyazı ekle': 'altyazi', '10 kapak yap, sonra 5 shorts çıkar': 'kapak_yap 10, shorts_yap 5', 'en iyi anları bul': 'shorts_bul', dur: 'durdur', 'durdur aga': 'durdur', 'iptal et': 'durdur', duraklat: 'duraklat', 'ayarlar sekmesini aç': 'sekme_ac ayarlar', 'Yayın sekmesine git': 'sekme_ac yayin', 'make 10 covers': 'kapak_yap 10' };
  for (const [k, v] of Object.entries(ok)) assert.equal(P(k), v, k);
});
test('soru, olumsuz ve ayrintili istek modele kalir', () => {
  for (const s of ['kapak nasıl yapılır', 'kapak yapma', 'kapak yapayım mı', '10 kapak yap ama gece olsun', 'kapaklar güzel mi?', 'shorts süresini 45 saniye yap', 'selam', 'neden durdu', 'bir kapak fikri ver', '', 'kapakta patlama olsun, 3 tane yap', 'durma devam et ve anlat'])
    assert.equal(X.parse(s), null, s);
});
const items = [{ id: 'vr_len', name: 'Klip uzunluğu', where: 'Shorts · Kapak', kind: 'pick', options: ['15 sn', '45 sn', '60 sn'], values: ['15', '45', '60'] }, { id: 'vr_flash', name: 'En sesli anda flaş', where: 'Shorts · Kapak', kind: 'check' },
  { id: 'subsize', name: 'Yazı boyutu', where: 'Altyazı', kind: 'pick', options: ['Küçük', 'Orta', 'Büyük'], values: ['s', 'm', 'l'] }, { id: 'pad', name: 'Kenar payı (sn)', where: 'Kes', kind: 'num', min: '0', max: '2' }];
test('istekle ilgili ayarlar bulunur', () => {
  assert.equal(X.related('shorts klip uzunluğunu 45 yap', items)[0].id, 'vr_len');
  assert.equal(X.related('altyazı yazısı büyük olsun', items)[0].id, 'subsize');
  assert.deepEqual(X.related('zzz', items), []);
});
test('deger ayara uydurulur, uymayan reddedilir', () => {
  assert.equal(X.fit(items[0], '45').value, '45'); assert.equal(X.fit(items[0], '45 saniye').value, '45'); assert.equal(X.fit(items[0], '33').ok, false);
  assert.equal(X.fit(items[1], 'kapat').value, false); assert.equal(X.fit(items[1], 'aç').value, true); assert.equal(X.fit(items[1], 'belki').ok, false);
  assert.equal(X.fit(items[2], 'büyük').value, 'l'); assert.equal(X.fit(items[3], '9').value, '2'); assert.equal(X.fit(items[3], '0,5').value, '0.5'); assert.equal(X.fit(items[3], 'çok').ok, false);
});
test('kapak istegi ve kanal baglama aninda anlasilir', () => {
  assert.equal(P('kapağa patlama ekle gece olsun'), 'kapak_degistir kapağa patlama ekle gece olsun');
  assert.equal(P('kapakta arkada kale olsun'), 'kapak_degistir kapakta arkada kale olsun');
  assert.equal(P('kanalımı bağla adı Ben Coliez'), 'kanal_bagla Ben Coliez'); assert.equal(P('Ben Coliez kanalını bağla'), 'kanal_bagla Ben Coliez');
  for (const s of ['kapaktaki yazıyı büyük yap', 'kapak yap', 'kapak nasıl olsun', 'kapağa logo ekle']) assert.ok(!/degistir/.test(P(s) || ''), s);
});
test('ayar degisirken istenmeyen buyuk is baslamaz', () => {
  const j = [{ id: 'vr_len', deger: '45' }, { id: 'shorts_yap', deger: '' }], ids = (q) => X.trim(j, q).map((x) => x.id).join();
  assert.equal(ids('shorts klip süresini 45 saniye yap'), 'vr_len'); assert.equal(ids('süreyi 45 yap, 3 shorts çıkar'), 'vr_len,shorts_yap');
  assert.equal(X.trim([{ id: 'subcolor' }, { id: 'altyazi' }], 'altyazı stili tiktok olsun ve rengi sarı yap').length, 1);
  assert.equal(X.trim([{ id: 'altyazi' }], 'altyazı koysana').length, 1);
});
test('emir cumlesi panelden soz ediyorsa dogrudan ise gecilir', () => {
  for (const s of ['klip uzunluğunu 45 yap', 'kenar payını 0.5 yap aga', 'flaşı kapat', 'yazı boyutu büyük olsun', 'flaşı açar mısın']) assert.ok(X.wants(s, items), s);
  for (const s of ['bugün moralim bozuk', 'bana haftalık plan yap', 'klip uzunluğu ne', 'flaş nasıl aç', 'bana fıkra anlat', 'yazı boyutu büyük olsun istiyordum ama olmadı']) assert.ok(!X.wants(s, items), s);
});
test('renk adiyla degisir', () => {
  const c = { id: 'subcolor', name: 'Vurgu rengi', where: 'Altyazı', kind: 'color' };
  assert.equal(X.fit(c, 'sarı').value, '#ffd600'); assert.equal(X.fit(c, 'kırmızı renk').value, '#ff3b30'); assert.equal(X.fit(c, '#12AB34').value, '#12ab34'); assert.equal(X.fit(c, 'acayip').ok, false);
});
test('geri alinamayan isler sorulur', () => {
  for (const x of ['clearcache', 'th_tastereset', 'cursereset', 'updateall']) assert.ok(X.RISKY.test(x), x);
  for (const x of ['th_go', 'vr_open', 'kapak_yap']) assert.ok(!X.RISKY.test(x), x);
});
test('karsilama saate gore; ad yoksa bosluk kalmaz', () => {
  for (let h = 0; h < 24; h++) for (let k = 0; k < 4; k++) { const g = B.greet(h, k % 2 ? 'Ali' : '', k); assert.ok(g.text && g.sub); if (!(k % 2)) assert.ok(!/\{AD\}|\s,/.test(g.text), g.text); }
  assert.match(B.greet(8, 'Ali', 0).text, /Günaydın/); assert.match(B.greet(2, 'Ali', 0).text, /gece kuşu/); assert.match(B.greet(20, '', 0).text, /akşamlar/);
  assert.equal(B.title('a'.repeat(10)), 'a'.repeat(10)); assert.ok(B.title('kelime '.repeat(30)).length <= 46);
});
test('oyun adı yalnızca gerçekten ad söylenince kaydedilir', () => {
  const P = require('../js/bot-acts.js').parse, name = (s) => { const r = P(s); return r && r[0].id === 'oyun_adi' ? r[0].deger : null; };
  const ok = { 'oyunun adı minecraft': 'minecraft', 'Oyunun adı Moon Sweepers': 'Moon Sweepers', 'oynadığım oyun: peak': 'peak', 'oynadığım oyun Minecraft': 'Minecraft', "game's name is Peak": 'Peak' };
  for (const k of Object.keys(ok)) assert.strictEqual(name(k), ok[k], k);
  for (const k of ['oynadığım oyun çok sıkıcı', 'oynadığım oyun donuyor', 'the game is too dark', 'oyunun adı yanlış yazılmış', 'oyunun adı bilinmiyor', 'oyunun adı kapakta çıkmıyor', 'oyunun adı Minecraft değil', 'oyun adı yok']) assert.strictEqual(name(k), null, k);
});
test('Shorts kapağı anahtarı düz Türkçeyle açılıp kapanır, uzun videonun kapağıyla karışmaz', () => {
  const ok = { 'shortslara kapak yapma': 'vr_cover kapat', 'shorts kapağını kapat': 'vr_cover kapat', 'shorts kapaklarını aç': 'vr_cover aç', "Shorts'lara kapak yapma aga": 'vr_cover kapat', 'Shorts kapağı yapmayı kapat': 'vr_cover kapat',
    'shortslar için kapak istemiyorum': 'vr_cover kapat', 'shortslara kapak yap': 'vr_cover aç', 'shortslarda kapak olmasın': 'vr_cover kapat', 'turn off shorts covers': 'vr_cover kapat', 'no thumbnails for shorts': 'vr_cover kapat',
    '5 shorts çıkar, kapak yapma': 'vr_cover kapat, shorts_yap 5', '5 shorts çıkar kapak yapma': 'vr_cover kapat, shorts_yap 5', 'kapaksız 5 shorts yap': 'vr_cover kapat, shorts_yap 5',
    '10 kapak yap': 'kapak_yap 10', 'kapak yap': 'kapak_yap', '5 shorts çıkar': 'shorts_yap 5', '10 kapak yap, sonra 5 shorts çıkar': 'kapak_yap 10, shorts_yap 5', '5 shorts çıkar ve kapak yap': 'shorts_yap 5, kapak_yap' };
  for (const [k, v] of Object.entries(ok)) assert.equal(P(k), v, k);
  for (const s of ['shorts kapağı nasıl yapılır', 'shorts kapağını kapatayım mı?', 'kapak yapma', 'shorts kapağındaki logoyu kaldır', 'shorts kapağının yazısını kapat', 'shorts kapağını büyüt']) assert.equal(X.parse(s), null, s);
  const jobs = X.parse('kapaksız 5 shorts yap'); assert.equal(X.trim(jobs, 'kapaksız 5 shorts yap').length, 2);
  assert.ok(X.SKIP.test('all_shcover') && !X.SKIP.test('vr_cover'));
});
