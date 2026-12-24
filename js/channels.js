// Birden fazla YouTube kanali: her kanalin sohbetleri, aciklama sablonu, tarzi ve ayarlari ayri durur.
// Etkin kanalin kayitlari localStorage'dadir (butun panel oradan okur); otekiler <kanal>/profiller/<kimlik>.json icinde bekler.
// Gecis panel yeniden acilirken, hicbir modul ayarlarini okumadan once yapilir: iki kanalin bilgisi bellekte karismaz.
(function (root) {
  'use strict';
  const ACTIVE = 'coliez_profile', PENDING = 'coliez_profile_next', FIRST = 'ana', ID = /^[a-z0-9]{1,24}$/;
  // Yeni kanalda bos baslar
  const OWN = ['coliez_channel', 'coliez_channel_info', 'coliez_sub', 'coliez_meta_tpl', 'coliez_meta_epvideo', 'coliezautocut_epvideo', 'coliez_bot_sohbetler', 'coliez_bot_kisi', 'coliez_bot_daralt', 'coliez_coverstyle', 'coliez_figur_gun'];
  // Yeni kanal o anki ayarlarla baslar, sonra kendi yolunda degisir: kesim/altyazi/sansur, Hepsini yap adimlari, Shorts, kapak, kayit yeri, sansur sesi
  const COPIED = ['coliezautocut', 'coliezautocut_all', 'coliezautocut_viral', 'coliezautocut_thumb', 'coliezautocut_exportdir', 'coliezautocut_duck'];
  const KEYS = OWN.concat(COPIED);
  // Kopyalanan ayarlarin icinde kanala ait olanlar (kanal yazisi, bolum numarasi) yenisine gecmez
  const PERSONAL = { coliezautocut_viral: ['vr_wm'], coliezautocut_thumb: ['th_epno'] };
  const json = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
  const handle = (c) => String((c && c.kulp) || '').trim().toLowerCase();
  const same = (a, b) => !!a && !!b && ((!!a.id && a.id === b.id) || (!!handle(a) && handle(a) === handle(b)));

  // ls: localStorage, base: kanal klasoru
  function make(ls, fs, path, base) {
    const store = path.join(base, 'profiller'), fileOf = (id) => path.join(store, id + '.json');
    const active = () => { const id = ls.getItem(ACTIVE); return id && ID.test(id) ? id : FIRST; };
    // Resim, istatistik ve baslik listesi kanalin kendi klasorunde (ilk kanal eski yerinde kalir)
    const dirOf = (id) => (id === FIRST ? base : path.join(base, 'k_' + id));
    const read = (id) => { try { const d = json(fs.readFileSync(fileOf(id), 'utf8')); return d && d.ayar && typeof d.ayar === 'object' ? d.ayar : null; } catch (e) { return null; } };
    function write(id, ayar) {
      fs.mkdirSync(store, { recursive: true });
      const tmp = fileOf(id) + '.yeni';
      fs.writeFileSync(tmp, JSON.stringify({ ayar }), 'utf8');
      fs.renameSync(tmp, fileOf(id));   // yarim yazilmis kayit eskisinin yerine gecmez
    }
    const snapshot = () => KEYS.reduce((o, k) => { const v = ls.getItem(k); return v == null ? o : Object.assign(o, { [k]: v }); }, {});
    function load(ayar) { KEYS.forEach((k) => ls.removeItem(k)); KEYS.forEach((k) => { if (typeof ayar[k] === 'string') ls.setItem(k, ayar[k]); }); }
    const parked = () => { try { return fs.readdirSync(store).filter((n) => /\.json$/.test(n)).map((n) => n.slice(0, -5)).filter((id) => ID.test(id) && id !== active()); } catch (e) { return []; } };
    const infoOf = (ayar) => json((ayar && ayar.coliez_channel_info) || 'null');
    // Donus: [{id, info, on}] eklenme sirasiyla; kanali olmayan bos profil listelenmez
    function list() {
      const on = { id: active(), info: json(ls.getItem('coliez_channel_info') || 'null'), on: true };
      return [on].concat(parked().map((id) => ({ id, info: infoOf(read(id)), on: false }))).filter((x) => x.info)
        .sort((a, b) => (a.id === FIRST ? -1 : b.id === FIRST ? 1 : a.id < b.id ? -1 : 1));
    }
    const find = (c) => list().find((x) => same(x.info, c)) || null;
    // Yeni kanali kaydeder, kimligini doner. put(klasor): resmi kanalin klasorune koyar, bilgisini doner
    function add(c, ch, put) {
      let n = Date.now();
      while (fs.existsSync(fileOf('k' + n.toString(36))) || active() === 'k' + n.toString(36)) n++;
      const id = 'k' + n.toString(36), dir = dirOf(id), ayar = {};
      fs.mkdirSync(dir, { recursive: true });
      const info = put ? put(dir) : c;
      COPIED.forEach((k) => {
        const v = ls.getItem(k), o = PERSONAL[k] && json(v);
        if (o) PERSONAL[k].forEach((f) => { delete o[f]; });
        if (v != null) ayar[k] = o ? JSON.stringify(o) : v;
      });
      write(id, Object.assign(ayar, { coliez_channel: ch, coliez_channel_info: JSON.stringify(info), coliez_sub: JSON.stringify({ name: info.ad || '', avatar: info.resim || '' }) }));
      return id;
    }
    // Panel yenilenince gecilecek kanal. drop: o anki kanal silinir
    const plan = (id, drop) => ls.setItem(PENDING, JSON.stringify({ to: id || '', drop: !!drop }));
    function wipe(id) {
      try { fs.unlinkSync(fileOf(id)); } catch (e) { /* yok */ }
      const dir = dirOf(id);
      let names = [];
      try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((x) => x.isFile()).map((x) => x.name); } catch (e) { /* klasor yok */ }
      names.forEach((n) => { try { fs.unlinkSync(path.join(dir, n)); } catch (e) { /* kullanimda */ } });
      if (id !== FIRST) try { fs.rmdirSync(dir); } catch (e) { /* bos degil / yok */ }
    }
    // Panel acilirken bir kez. Donus: {ok, moved, error}
    function boot() {
      const p = json(ls.getItem(PENDING) || 'null'), from = active();
      if (!p) { try { fs.unlinkSync(fileOf(from)); } catch (e) { /* bekleyen eski kopya yok */ } return { ok: true }; }
      ls.removeItem(PENDING);
      const next = p.to && ID.test(p.to) ? read(p.to) : p.drop ? {} : null;
      if (!next || p.to === from) return { ok: false, error: 'kayit okunamadi' };
      const old = snapshot();
      try { if (!p.drop) write(from, old); } catch (e) { return { ok: false, error: e.message }; }   // saklanamadiysa gecilmez
      try { load(next); ls.setItem(ACTIVE, p.to || FIRST); }
      catch (e) { load(old); ls.setItem(ACTIVE, from); return { ok: false, error: e.message }; }
      if (p.drop) wipe(from);
      return { ok: true, moved: true };
    }
    return { active, dir: () => dirOf(active()), list, find, add, plan, remove: (id) => { if (id !== active()) wipe(id); }, boot };
  }

  const api = { make, KEYS, OWN, COPIED, same };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || typeof require !== 'function') return;
  const path = require('path'), os = require('os');
  const la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const me = make(root.localStorage, require('fs'), path, path.join(la, 'ColiezAutoCut', 'kanal'));
  let state = { ok: false };
  try { state = me.boot(); } catch (e) { state = { ok: false, error: e.message }; }   // panel her durumda acilir
  root.ACCHANNELS = Object.assign(me, { state });
})(typeof window !== 'undefined' ? window : globalThis);
