// Coliez Studio - edit sonrasi temizlik: eklentinin KENDI gecici dosyalari silinir (yalnizca asagidaki adlar).
// Timeline'a konan dosyalara (abone paneli, eski surumun ses dosyalari) ve kullanicinin
// dosyalarina dokunulmaz. Genel disk temizligi degildir.
(function () {
  'use strict';
  const HOUR = 3600 * 1000;
  // [ad kalibi, en az bu kadar eski olmali]: sure, o sirada calisan baska bir is ya da kurulum bozulmasin diye
  const TEMP_RULES = [
    [/^coliez-(r-|l-|s-)?[A-Za-z0-9]{6}$/, 6 * HOUR],
    [/^coliez_(dinle|onizleme|sonuc)_\d+\.wav$/, 6 * HOUR],
    [/^cs_oyunsesi_[A-Za-z0-9_]+$/, 6 * HOUR],
    [/^cs_ornek_[A-Za-z0-9_]+\.wav$/, 6 * HOUR],
    [/^ColiezStudioSetup-([0-9a-f]{32}|\d+)$/, 24 * HOUR]
  ];

  const tempMatch = (name, ageMs) => TEMP_RULES.some((r) => r[0].test(name) && ageMs >= r[1]);

  function sizeOf(fs, path, p) {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return 0;
    if (!st.isDirectory()) return st.size;
    return fs.readdirSync(p).reduce((n, f) => n + sizeOf(fs, path, path.join(p, f)), 0);
  }

  // Baglanti (symlink/junction) izlenmez: yalnizca gercek dosya ve klasorler silinir. Donus: acilan bayt
  function remove(fs, path, p) {
    try {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) return 0;
      const size = sizeOf(fs, path, p);
      if (!st.isDirectory()) fs.unlinkSync(p);
      else if (fs.rmSync) fs.rmSync(p, { recursive: true, force: true });
      else fs.rmdirSync(p, { recursive: true });
      return fs.existsSync(p) ? 0 : size;
    } catch (e) { return 0; } // kullanimda ya da kilitli: sonraki temizlikte silinir
  }

  const list = (fs, d) => { try { return fs.readdirSync(d); } catch (e) { return []; } };

  function cleanTemp(fs, path, tmp, now) {
    return list(fs, tmp).reduce((n, f) => {
      const p = path.join(tmp, f);
      let age = 0;
      try { age = now - fs.lstatSync(p).mtimeMs; } catch (e) { return n; }
      return tempMatch(f, age) ? n + remove(fs, path, p) : n;
    }, 0);
  }

  // Eski surumun kaldirilan ses ogrenme isinin calisma klasoru (indirilen sesler, ara kayitlar) ve anlatim ara satirlari.
  // Timeline'da kullanilmis olabilecek dosyalar (birlesik ses, panel) durur.
  function cleanVoice(fs, path, voice) {
    const root = path.join(voice, 'giris');
    return ['calisma', 'kanal_ara', 'hikaye'].reduce((n, d) => n + remove(fs, path, path.join(voice, d)), 0)
      + list(fs, root).filter((d) => /^\d{8}_\d{6}$/.test(d)).reduce((n, d) => (fs.existsSync(path.join(root, d, 'seslendirme.wav')) ? n + remove(fs, path, path.join(root, d, 'satir')) : n), 0);
  }

  // Shorts'a gomulen paneller MP4'un icindedir; hazir duran kopyalari bir hafta sonra silinir (timeline'dakiler bir ust klasorde)
  const PANEL_AGE = 7 * 24 * HOUR;
  function cleanPanels(fs, path, dir, now) {
    return list(fs, dir).filter((f) => /^abone_paneli_[0-9a-f]{12}\.mov/.test(f)).reduce((n, f) => {
      const p = path.join(dir, f);
      let age = 0;
      try { age = now - fs.lstatSync(p).mtimeMs; } catch (e) { return n; }
      return age >= PANEL_AGE ? n + remove(fs, path, p) : n;
    }, 0);
  }

  function cleanAll(fs, path, o) {
    return cleanTemp(fs, path, o.tmp, o.now) + cleanVoice(fs, path, o.voice) + (o.panels ? cleanPanels(fs, path, o.panels, o.now) : 0);
  }

  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
    module.exports = { tempMatch, cleanTemp, cleanVoice, cleanPanels, cleanAll };
    return;
  }

  const A = window.ACF;
  if (!A || typeof require !== 'function') return;
  const fs = require('fs'), os = require('os'), path = require('path');
  function run() {
    const la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    try {
      const freed = cleanAll(fs, path, { tmp: os.tmpdir(), voice: path.join(la, 'ColiezAutoCut', 'voice'), panels: path.join(la, 'ColiezAutoCut', 'panel', 'shorts'), now: Date.now() });
      const mb = Math.round(freed / 1048576);
      if (mb >= 1) A.log(`✔ ${A.T('Geçici dosyalar silindi')}: ${mb} MB`);
      return freed;
    } catch (e) { A.log('ℹ ' + A.T('Geçici dosyalar silinemedi') + ': ' + e.message); return 0; }
  }
  window.ACCLEAN = { run };
  const studioBusy = () => !!(window.ACSTUDIO && window.ACSTUDIO.isRunning && window.ACSTUDIO.isRunning());
  setTimeout(() => { if (!A.isBusy() && !studioBusy()) run(); }, 20000); // yarim kalan islerin artiklari acilista gider
})();
