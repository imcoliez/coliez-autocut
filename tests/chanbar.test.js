// Gercek panelde (benzetim): ikinci kanal listede gorunur, basinca gecis hazirlanir; is surerken gecilmez
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { panel } = require('./flow-kit.test.js');
test('kanal listesi, ustteki resim ve gecis', async (t) => {
  const k = await panel(t, { channel: 'Bir', mains: [{ dur: 20 }] }), { win, $, store } = k, C = win.ACCHANNELS;
  for (const f of ['bot-acts', 'chanbar']) new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8')).runInContext(win);   // kit yalnizca is akisini yukler
  let reloads = 0; win.location.reload = () => { reloads++; };
  assert.notEqual($('chan_now').style.display, 'none');
  const id = C.add({ id: 'UC2', ad: 'İkinci', kulp: '@iki' }, '@iki');
  win.ACCHANBAR.draw();
  const rows = $('ch2_all').children;
  assert.equal(rows.length, 2);
  let menu = null; win.ACCTX = { open: (x, y, l) => { menu = l; } };   // menude tik yerine kanalin resmi, adi ve abonesi
  $('chan_now').onclick({ currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } });
  assert.deepEqual(Array.from(menu, (m) => [m.t, !!m.pic, !!m.on]), [['Bir', true, true], ['İkinci', true, false], ['Kanal ekle', true, false]]);
  assert.match(menu[1].sub, /@iki/);
  win.document.body.classList.add('allrun');
  assert.throws(() => win.ACCHANBAR.go(id), /iş bitince/);
  win.document.body.classList.remove('allrun');
  assert.throws(() => win.ACCHANBAR.byName('yok boyle'), /İkinci/);
  win.ACCHANBAR.byName('ikinci');
  assert.equal(JSON.parse(store.get('coliez_profile_next')).to, id);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(reloads, 1);
});
