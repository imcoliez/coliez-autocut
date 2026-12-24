// Birden fazla kanal: birinin sohbeti, sablonu, tarzi otekine karismaz; gecis hicbir sey kaybettirmez
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const C = require('../js/channels.js'), X = require('../js/bot-acts.js');
function setup(t, start) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanal-')), m = new Map(Object.entries(start || {}));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  return { dir, m, ls, c: C.make(ls, fs, path, dir) };
}
const info = (ad) => ({ id: 'UC' + ad, ad, kulp: '@' + ad.toLowerCase() });
const first = () => ({ coliez_channel: '@bir', coliez_channel_info: JSON.stringify(info('Bir')), coliez_meta_tpl: 'BIR SABLON', coliez_bot_sohbetler: '[{"id":"a"}]', coliez_coverstyle: '[1]',
  coliezautocut_viral: JSON.stringify({ vr_wm: '@bir', vr_len: '30' }), coliezautocut_dict: 'ortak' });

test('yeni kanal bos sohbet ve sablonla, ayni ayarlarla baslar; geri donunce her sey yerinde', (t) => {
  const { m, c, dir } = setup(t, first());
  assert.equal(c.boot().ok, true);
  assert.equal(c.dir(), dir);                      // var olan kullanicinin dosyalari yerinde kalir
  const id = c.add(info('Iki'), '@iki');
  c.plan(id); assert.equal(c.boot().moved, true);
  assert.equal(m.get('coliez_channel'), '@iki');
  for (const k of ['coliez_meta_tpl', 'coliez_bot_sohbetler', 'coliez_coverstyle']) assert.equal(m.has(k), false, k);
  assert.deepEqual(JSON.parse(m.get('coliezautocut_viral')), { vr_len: '30' });   // kanal yazisi gecmez
  assert.equal(m.get('coliezautocut_dict'), 'ortak');
  assert.notEqual(c.dir(), dir);
  m.set('coliez_meta_tpl', 'IKI SABLON');
  c.plan('ana'); c.boot(); c.boot();
  assert.equal(m.get('coliez_meta_tpl'), 'BIR SABLON');
  assert.equal(m.get('coliez_bot_sohbetler'), '[{"id":"a"}]');
  assert.deepEqual(c.list().map((x) => [x.info.ad, x.on]), [['Bir', true], ['Iki', false]]);
  c.plan(id); c.boot();
  assert.equal(m.get('coliez_meta_tpl'), 'IKI SABLON');
});
test('kaydi bozuk ya da olmayan kanala gecilmez, eldeki bilgi durur', (t) => {
  const { m, c, dir } = setup(t, first()), id = c.add(info('Iki'), '@iki');
  fs.writeFileSync(path.join(dir, 'profiller', id + '.json'), '{yarim');
  for (const to of [id, 'yok', '../x']) { c.plan(to); assert.equal(c.boot().ok, false); assert.equal(m.get('coliez_meta_tpl'), 'BIR SABLON'); assert.equal(c.active(), 'ana'); }
  assert.equal(m.has('coliez_profile_next'), false);
});
test('yer yetmezse eski kanala geri donulur', (t) => {
  const { m, ls, c } = setup(t, first()), id = c.add(info('Iki'), '@iki'), set = ls.setItem;
  c.plan(id);
  ls.setItem = (k, v) => { if (v === '@iki') throw new Error('dolu'); set(k, v); };
  assert.equal(c.boot().ok, false);
  assert.ok(c.active() === 'ana' && m.get('coliez_bot_sohbetler') === '[{"id":"a"}]');
});
test('kaldirilan kanalin sohbeti ve dosyalari gider, oteki kalir', (t) => {
  const { m, c, dir } = setup(t, first()), id = c.add(info('Iki'), '@iki', (d) => { fs.writeFileSync(path.join(d, 'avatar.jpg'), 'x'); return info('Iki'); });
  c.plan(id, true); c.boot();
  assert.deepEqual(c.list().map((x) => x.info.ad), ['Iki']);
  assert.ok(![...m.values()].includes('BIR SABLON') && fs.existsSync(path.join(c.dir(), 'avatar.jpg')));
  c.plan('', true); c.boot();
  assert.equal(c.list().length, 0);
  assert.equal(fs.existsSync(path.join(dir, 'k_' + id)), false);
});
test('ayni kanal iki kez eklenmez', (t) => { const { c } = setup(t, first()); assert.ok(c.find({ kulp: '@BIR' }).on && c.find({ id: 'UCBir' }) && !c.find(info('Uc')) && !c.find({ id: '', kulp: '' })); });
test('sohbetten kanal degistirme anlasilir', () => {
  const p = (s) => { const r = X.parse(s); return r && r[0].id === 'kanal_gec' ? r[0].deger : null; };
  assert.equal(p('diğer kanala geç'), 'diğer');
  assert.equal(p('Ben Coliez kanalına geç'), 'Ben Coliez');
  assert.equal(p('switch to Ben Coliez channel'), 'Ben Coliez');
  assert.equal(X.parse('kanal sekmesine geç')[0].id, 'sekme_ac');
  assert.equal(p('kanala nasıl geçerim?'), null);
});
test('kanala ait her kayit listede: yeni eklenen kanal ayari unutulmaz', () => {
  const src = ['bot', 'meta', 'studio', 'botnudge', 'paint'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8')).join('\n');
  const used = new Set(src.match(/'coliez_(?:bot|meta|channel|sub|cover|figur)\w*'/g).map((x) => x.slice(1, -1)));
  used.delete('coliez_bot_kenar');   // yalnizca pencere duzeni
  assert.deepEqual([...used].filter((k) => !C.KEYS.includes(k)), []);
});
