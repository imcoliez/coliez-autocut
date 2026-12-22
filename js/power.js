// Coliez Studio - guc modu (kullanici ELLE secer, kendiliginden duraklatma yok):
//   nazik: panelin baslattigi butun alt surecler dusuk oncelik + cekirdeklerin yarisi (PC rahat kalir)
//   tam:   normalin ustu oncelik + butun cekirdekler (is en hizli biter)
// Windows'ta oncelik ve cekirdek maskesi alt sureclere miras gecer; mod degisince calisan agacin tamami guncellenir.
(function () {
  'use strict';
  const KEY = 'coliez_power';
  const MODES = ['nazik', 'tam'];
  const noop = { mode: () => 'tam', set() {}, track() {} };
  if (typeof require !== 'function' || process.platform !== 'win32') { window.ACPOWER = noop; return; }
  const { spawn } = require('child_process');
  const os = require('os');

  const cores = Math.max(1, os.cpus().length);
  const allMask = cores >= 31 ? 0x7fffffff : (2 ** cores) - 1;
  // nazik: ust yari cekirdekler (oyunlar ve Windows ilk cekirdekleri yogun kullanir)
  const half = Math.max(1, Math.floor(cores / 2));
  const gentleMask = cores >= 31 ? 0x7fff0000 : allMask - ((2 ** (cores - half)) - 1);

  function mode() {
    const m = (window.localStorage && localStorage.getItem(KEY)) || 'nazik';
    return MODES.indexOf(m) >= 0 ? m : 'nazik';
  }

  function settings(m) {
    return m === 'tam' ? { prio: 'AboveNormal', mask: allMask } : { prio: 'BelowNormal', mask: gentleMask };
  }

  // rootPid'in kendisini (rootSelf) ve butun torunlarini ayarlar
  function applyTree(rootPid, rootSelf) {
    const s = settings(mode());
    const ps = `$ErrorActionPreference='SilentlyContinue'
$all = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId
$kids = @{}; foreach ($p in $all) { $k=[int]$p.ParentProcessId; if (-not $kids.ContainsKey($k)) { $kids[$k] = @() }; $kids[$k] += [int]$p.ProcessId }
$todo = New-Object System.Collections.Queue; $todo.Enqueue(${rootPid}); $seen=@{}
while ($todo.Count) { $id = $todo.Dequeue(); if ($seen[$id]) { continue }; $seen[$id]=1
  if ($kids.ContainsKey($id)) { foreach ($c in $kids[$id]) { if ($c -ne $PID) { $todo.Enqueue($c) } } }
  if ($id -eq ${rootPid} -and -not $${rootSelf ? 'true' : 'false'}) { continue }
  $g = Get-Process -Id $id; if ($g) { $g.PriorityClass = '${s.prio}'; $g.ProcessorAffinity = [IntPtr]${s.mask} } }`;
    try {
      const p = spawn(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true });
      p.on('error', () => {});
    } catch (e) { /* oncelik ayari islevi bozmaz: sessizce gec */ }
  }

  // yeni baslatilan bir surec: kendisi ayarlanir, sonradan acacagi alt surecler mirasla ayni ayari alir
  function track(child) {
    // kisa surecler (saniyelik ffmpeg kesimleri) icin PowerShell acmak isi yavaslatir: yalnizca 1.5 sn sonra hala calisanlar ayarlanir
    if (!child || !child.pid) return;
    setTimeout(() => { if (child.exitCode === null && !child.killed) applyTree(child.pid, true); }, 1500);
  }

  function set(m) {
    if (MODES.indexOf(m) < 0) return;
    try { localStorage.setItem(KEY, m); } catch (e) { /* kayit olmazsa da bu oturumda uygulanir */ }
    applyTree(process.pid, false);
    paint();
  }

  function paint() {
    const el = document.getElementById('powermode');
    if (el) el.value = mode();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('powermode');
    if (!el) return;
    paint();
    el.addEventListener('change', () => set(el.value));
  });

  window.ACPOWER = { mode, set, track, _masks: { allMask, gentleMask } };
})();
