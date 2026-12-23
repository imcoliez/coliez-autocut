// Coliez AutoCut - arka plan modu: is surerken Premiere kendiliginden one gelirse (openSequence, importFiles vb.
// Premiere API'leri Windows'ta pencereyi one alir) kullanicinin onceki penceresini geri one getirir.
// Kullanici son 0.8 sn icinde klavye/fare kullandiysa (Premiere'e kendisi tikladiysa) hic dokunmaz.
(function () {
  'use strict';
  if (typeof require !== 'function' || process.platform !== 'win32') { window.ACFOCUS = { start() {}, stop() {} }; return; }
  const { spawn } = require('child_process');

  const PS = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System; using System.Runtime.InteropServices;
public class CAF {
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII i);
  public static uint Idle() { LII i = new LII(); i.cbSize = 8; GetLastInputInfo(ref i); return (uint)Environment.TickCount - i.dwTime; }
}
"@
$owner = [int]$args[0]
$mine = @('Adobe Premiere Pro', 'CEPHtmlEngine')
$names = @{}
function NameOf([uint32]$p) {
  if (-not $names.ContainsKey($p)) { $n = ''; try { $n = (Get-Process -Id $p).ProcessName } catch {}; $names[$p] = $n }
  return $names[$p]
}
$user = [IntPtr]::Zero; $wasMine = $true; $tick = 0
while ($true) {
  Start-Sleep -Milliseconds 150
  $tick++
  if ($tick % 40 -eq 0 -and -not (Get-Process -Id $owner)) { break }
  $fg = [CAF]::GetForegroundWindow()
  if ($fg -eq [IntPtr]::Zero) { continue }
  $p = [uint32]0; $th = [CAF]::GetWindowThreadProcessId($fg, [ref]$p)
  $isMine = $mine -contains (NameOf $p)
  if (-not $isMine) { $user = $fg; $wasMine = $false; continue }
  if (-not $wasMine -and $user -ne [IntPtr]::Zero -and [CAF]::IsWindow($user) -and [CAF]::IsWindowVisible($user) -and [CAF]::Idle() -ge 800) {
    $me = [CAF]::GetCurrentThreadId()
    [void][CAF]::AttachThreadInput($th, $me, $true)
    [void][CAF]::SetForegroundWindow($user); [void][CAF]::BringWindowToTop($user)
    [void][CAF]::AttachThreadInput($th, $me, $false)
    Write-Output 'geri'
    continue
  }
  $wasMine = $true
}
`;
  let proc = null, refs = 0, restored = 0;

  function start() {
    refs++;
    if (proc) return;
    try {
      const enc = Buffer.from(PS, 'utf16le').toString('base64');
      // -EncodedCommand argumanlari almaz: betik once degiskene alinir, sonra sahip PID'i ile cagrilir
      const wrap = `$s=[ScriptBlock]::Create([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${enc}'))); & $s ${process.pid}`;
      const me = proc = spawn(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrap], { windowsHide: true });
      proc.stdout.on('data', (d) => { restored += (String(d).match(/geri/g) || []).length; });
      // yalnizca kendisi hala gecerliyse: eskisi gec kapanirsa yenisi unutulup acik kalirdi
      const gone = () => { if (proc === me) proc = null; };
      me.on('exit', gone);
      me.on('error', gone);
    } catch (e) { proc = null; }
  }

  function stop() {
    refs = Math.max(0, refs - 1);
    if (refs || !proc) return;
    try { proc.kill(); } catch (e) {}
    proc = null;
  }

  window.addEventListener('beforeunload', () => { refs = 0; if (proc) try { proc.kill(); } catch (e) {} });
  window.ACFOCUS = { start, stop, count: () => restored, running: () => !!proc };
})();
