// Coliez AutoCut - acilis korumasi (main.js'ten once yuklenir, bilerek kucuk ve bagimsiz tutulur).
// Her acilista sayac artar; main.js basariyla acilinca sayaci siler. Bir guncellemeden sonra panel
// ust uste 2 kez acilamazsa (3. acilista sayac hala duruyorsa) onceki surume otomatik geri donulur.
(function () {
  // hata kaydi (diag.js) icin: panel acilirken olan hatalar da toplanir
  var errs = window.__acErrors = [];
  window.addEventListener('error', function (e) { if (/ResizeObserver loop/.test(e.message || '')) return; if (errs.length < 60) errs.push(new Date().toISOString() + ' [error] ' + e.message + ' @ ' + (e.filename || '') + ':' + (e.lineno || '')); });
  var KEY = 'coliezautocut_boot';
  var FAILS_BEFORE_ROLLBACK = 2;
  try {
    var ls = window.localStorage;
    var last = null;
    try { last = JSON.parse(ls.getItem(KEY) || 'null'); } catch (e) { last = null; }
    var n = (last && last.n ? last.n : 0) + 1;
    ls.setItem(KEY, JSON.stringify({ n: n, t: Date.now() }));
    if (n <= FAILS_BEFORE_ROLLBACK || typeof require !== 'function') return;

    var path = require('path'), fs = require('fs'), os = require('os');
    var la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    if (!fs.existsSync(path.join(la, 'ColiezAutoCut', 'runtime', 'ext.prev.txt'))) return; // geri donulecek surum yok
    var ext = decodeURIComponent(window.__adobe_cep__.getSystemPath('extension')).replace(/^file:\/\//, '').replace(/^\/([A-Za-z]:)/, '$1');
    var r = require('child_process').spawnSync(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(ext, 'scripts', 'update-extension.ps1'), '-Rollback', '-Panel'], { windowsHide: true, encoding: 'utf8', timeout: 120000 });
    ls.setItem(KEY, JSON.stringify({ n: 0, t: Date.now() }));
    var m = String(r.stdout || '').match(/EXTROLLEDBACK\s+(\S+)/);
    if (m) {
      ls.setItem('coliezautocut_rolledback', m[1]);
      window.location.reload();
    }
  } catch (e) { /* koruma asla paneli engellememeli */ }
})();
