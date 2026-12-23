// Coliez Bot: bilgi metni, gecmis, temizlik, sekme dugmeleri, kaynak adresi
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const B = require('../js/bot-core.js'), { sourceUrl } = require('../js/credits.js');
const words = (n) => Array.from({ length: n }, (_, i) => ({ text: 'kelime' + i, start: i * 0.4, end: i * 0.4 + 0.3 }));

test('bilgi yokken uydurmaz: kanal ve video bagli degil der', () => {
  const s = B.system({});
  assert.match(s, /Bağlı kanal yok/); assert.match(s, /Açık video bilgisi yok/); assert.match(s, /Henüz okunmadı/);
  assert.doesNotMatch(s, /undefined|null|NaN|\[object/);
});
test('kanal, anlar, kapaklar ve kisi bilgisi metne girer', () => {
  const s = B.facts({ me: ['Adı Ali'], channel: { name: 'Kanal', subs: 0 }, stats: { total: 5, recent: [{ title: 'V1', views: null }], top: [], games: [], growth: { days: 7, subs: 3 } },
    moments: [{ s: 65, e: 90, score: 88, title: 'Düştü' }], covers: [{ text: 'TEK BAŞIMA', look: 'Aksiyon', t: 12, light: 60, picked: true }] });
  for (const x of ['Adı Ali', 'Abone: 0', 'V1: ? izlenme', '1:05-1:30, puan 88', 'TEK BAŞIMA', 'kullanıcı seçti']) assert.ok(s.includes(x), x);
});
test('uzun konusma siniri asmaz, sonu da kalir', () => {
  const t = B.talk(words(30000), 5000);
  assert.ok(t.length <= 5020); assert.match(t, /\[3:1\d:\d\d\]/);
  assert.ok(B.system({ words: words(60000) }).length < 22000);
  assert.equal(B.talk([]), '');
});
test('cevap duz yaziya cevrilir', () => {
  assert.equal(B.clean('## Başlık\n**Kalın** ve `kod` 😀\n* madde\n\n\n\nson'), 'Başlık\n**Kalın** ve kod\n- madde\n\nson');
  assert.equal(B.plain('**Kalın** ve düz'), 'Kalın ve düz');
  assert.equal(B.clean('yarım **kal'), 'yarım kal');
  assert.deepEqual(B.rich('Giriş **önemli** söz\n\n- madde\n2. iki'), [{ t: 'p', no: '', parts: [{ b: false, s: 'Giriş ' }, { b: true, s: 'önemli' }, { b: false, s: ' söz' }] }, { t: 'li', no: '', parts: [{ b: false, s: 'madde' }] }, { t: 'no', no: '2', parts: [{ b: false, s: 'iki' }] }]);
  assert.equal(B.clean('3 * 4 = 12'), '3 * 4 = 12');
});
test('adi gecen sekmeye dugme cikar', () => {
  assert.deepEqual(B.tabsIn('Yayın sekmesinde bas.'), ['pub']);
  assert.deepEqual(B.tabsIn('Bugün hava güzel, kes şunu.'), []);
  assert.ok(B.tabsIn('Ana sekmede Hepsini yap, Kanal sekmesi, Yayın sekmesi').length <= 2);
});
test('gecmis kisa tutulur, yabanci roller atilir', () => {
  const h = Array.from({ length: 80 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i }));
  assert.equal(B.keep(h).length, 60); assert.ok(B.recent(h).length >= 12 && B.recent(h).length < 18);
  assert.deepEqual(B.recent([{ role: 'system', content: 'x' }, null]), []);
});
test('rehberdeki sekme adlari paneldekilerle ayni', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const tabs = [...html.matchAll(/class="tab[^"]*" data-tab="\w+">([^<]+)</g)].map((m) => m[1]);
  assert.ok(tabs.length >= 8); assert.ok(B.GUIDE.includes('Sekmeler: ' + tabs.join(', ') + '.'));
  for (const b of ['Hepsini yap', 'Analiz et', 'Küfürleri bul', 'Seçilenleri sansürle', 'Sadece anları bul', 'Seçtiklerimi kaydet']) assert.ok(html.includes(b), b);
});
test('kaynak adresi: yalnizca duz https', () => {
  assert.equal(sourceUrl('https://tr.wikipedia.org/wiki/A'), 'https://tr.wikipedia.org/wiki/A');
  for (const x of ['http://a.com', 'javascript:alert(1)', 'file:///c:/x', 'https://a:b@c.com', 'https://localhost/', 'https://a.com:8080/', '', null]) assert.equal(sourceUrl(x), '', String(x));
});
test('sik degisen bilgi ustteki metni degistirmez (cevap hizli baslasin)', () => {
  const a = B.parts({ tab: 'Kes', log: ['⚠ x'] }), b = B.parts({ tab: 'Ana', busy: true });
  assert.equal(a.facts, b.facts); assert.match(a.now, /Kes.*⚠ x/); assert.match(b.now, /iş sürüyor/);
  const h = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i }));
  assert.equal(B.recent(h.slice(0, 13))[0].content, B.recent(h.slice(0, 17))[0].content);
});

test('kaynak yalnizca istenince verilir', () => {
  for (const s of ['kaynak ver', 'kaynağın ne', 'peki nereden buldun', 'nerden öğrendin bunu', 'link at', 'sources?', 'kaynakları göster aga']) assert.ok(B.asksSource(s), s);
  for (const s of ['su kaynakları neden azalıyor', 'bunu nereden alırım', 'açık kaynak nedir', 'linkedin nedir', 'minecraftta su kaynağı nasıl yapılır']) assert.ok(!B.asksSource(s), s);
  const w = { ad: 'Vikipedi', url: 'https://x' };
  assert.deepEqual(B.sourcesOf([{ role: 'assistant', src: [w, w] }, { role: 'user' }]), [w]);
  assert.deepEqual(B.sourcesOf([{ role: 'assistant', src: [w] }, { role: 'user' }, { role: 'assistant', src: [] }]), []);
});

test('sohbetler once gruplara, sonra gune gore dizilir', () => {
  const now = new Date(2026, 5, 15, 13).getTime(), h = 36e5, S = B.sections([{ id: 1, at: now - 26 * h }, { id: 2, at: now }, { id: 3, at: now - 24 * h * 30, grup: 'Oyunlar' }, { id: 4, at: now - h }], now);
  assert.deepEqual(S.map((x) => [x.key, x.chats.map((c) => c.id)]), [['g:Oyunlar', [3]], ['d:Bugün', [2, 4]], ['d:Dün', [1]]]);
  assert.deepEqual(B.sections([], now), []);
});

test('bildirim ozeti kisa ve kelime bolmeden', () => {
  assert.equal(B.brief('Kısa cevap.'), 'Kısa cevap.');
  const long = 'Bu ilk cümle epey uzun ve kendi başına anlamlı duruyor olmalı burada. ' + 'devam '.repeat(60);
  assert.equal(B.brief(long), 'Bu ilk cümle epey uzun ve kendi başına anlamlı duruyor olmalı burada.');
  assert.ok(B.brief('kelime '.repeat(90)).length <= 153);
});

test('baslik ve kapak fikri istegi, is komutlarindan ayrilir', () => {
  const f = B.asksIdea;
  for (const s of ['bu videoya başlık öner', '5 başlık yaz', 'başlık ne koysam', 'suggest a title']) assert.equal(f(s), 'baslik', s);
  for (const s of ['bu videoya kapak öner', 'kapağa ne yazsam', 'kapak fikri ver']) assert.equal(f(s), 'kapak', s);
  const r = B.refines;
  assert.equal(r('bu osmanlı serisi', 'baslik'), 'baslik'); assert.equal(r('bu osmanlı serisi', ''), ''); assert.equal(r('10 kapak yap', 'baslik'), ''); assert.equal(r('selam', 'baslik'), '');
  for (const s of ['10 kapak yap', 'başlık ve açıklama yaz', 'kapağı gece yap', 'selam', 'altyazı ekle']) assert.equal(f(s), '', s);
});
