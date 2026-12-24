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
  // nazik: ust yari cekirdekler (oyunlar ve Windows ilk cekirdekleri yogun kullanir)
  function masksFor(total) {
    let n = Math.ceil(total / Math.ceil(total / 64));   // 64'ten cok cekirdekte Windows bir surece tek grubu verir
    if (n > 53 && n < 64) n = 53;                       // JS sayisi 53 bite kadar kesin; 64'un tamami -1 olarak yazilir
    const low = 2 ** (n - Math.max(1, Math.floor(n / 2)));
    return n === 64 ? { allMask: -1, gentleMask: -low } : { allMask: 2 ** n - 1, gentleMask: 2 ** n - low };
  }
  const { allMask, gentleMask } = masksFor(cores);

  function mode() {
    const m = (window.localStorage && localStorage.getItem(KEY)) || 'nazik';
    return MODES.indexOf(m) >= 0 ? m : 'nazik';
  }

  function settings(m) {
    return m === 'tam' ? { prio: 'AboveNormal', mask: allMask } : { prio: 'BelowNormal', mask: gentleMask };
  }

  // roots: surec numaralari; kendileri (rootSelf) ve butun torunlari ayarlanir
  function applyTree(roots, rootSelf) {
    const s = settings(mode());
    const ps = `$ErrorActionPreference='SilentlyContinue'
$all = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId
$kids = @{}; foreach ($p in $all) { $k=[int]$p.ParentProcessId; if (-not $kids.ContainsKey($k)) { $kids[$k] = @() }; $kids[$k] += [int]$p.ProcessId }
$todo = New-Object System.Collections.Queue; $roots = @(${roots.join(',')}); foreach ($r in $roots) { $todo.Enqueue($r) }; $seen=@{}
while ($todo.Count) { $id = $todo.Dequeue(); if ($seen[$id]) { continue }; $seen[$id]=1
  if ($kids.ContainsKey($id)) { foreach ($c in $kids[$id]) { if ($c -ne $PID) { $todo.Enqueue($c) } } }
  if ($roots -contains $id -and -not $${rootSelf ? 'true' : 'false'}) { continue }
  $g = Get-Process -Id $id; if ($g) { $g.PriorityClass = '${s.prio}'; $g.ProcessorAffinity = [IntPtr](${s.mask}) } }`;
    try {
      const p = spawn(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true });
      p.on('error', () => {});
    } catch (e) { /* oncelik ayari islevi bozmaz: sessizce gec */ }
  }

  // Ayni anda baslayan isler (kesimin paralel ffmpeg'leri) tek PowerShell'de ayarlanir: her biri ~0,7 sn islemci harciyor
  const GATHER_MS = 250;
  let waiting = [];
  function flush() {
    const pids = waiting.filter((c) => c.exitCode === null && !c.killed).map((c) => c.pid);
    waiting = [];
    if (pids.length) applyTree(pids, true);
  }

  // yeni baslatilan bir surec: kendisi ayarlanir, sonradan acacagi alt surecler mirasla ayni ayari alir
  function track(child) {
    // kisa surecler (saniyelik ffmpeg kesimleri) icin PowerShell acmak isi yavaslatir: yalnizca 1.5 sn sonra hala calisanlar ayarlanir
    if (!child || !child.pid) return;
    setTimeout(() => {
      if (child.exitCode !== null || child.killed) return;
      if (waiting.push(child) === 1) setTimeout(flush, GATHER_MS);
    }, 1500);
  }

  function set(m) {
    if (MODES.indexOf(m) < 0) return;
    try { localStorage.setItem(KEY, m); } catch (e) { /* kayit olmazsa da bu oturumda uygulanir */ }
    applyTree([process.pid], false);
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

  window.ACPOWER = { mode, set, track, _masksFor: masksFor, _masks: { allMask, gentleMask } };
})();
