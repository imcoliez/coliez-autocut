# Coliez Studio kurulum programini derler: dist\ColiezStudioKurulum.exe
# res\ : gomulu kucultulmus simgeler (asillari logo.png ve icons\; yeniden uretmek icin 128/64 px'e kucult)
# Once: python -I tools\release.py (dist\ColiezAutoCut.zip uretir). Windows'un kendi csc.exe'si kullanilir, ek kurulum gerekmez.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$zip = Join-Path $root 'dist\ColiezAutoCut.zip'
if (-not (Test-Path $zip)) { throw 'dist\ColiezAutoCut.zip yok: once python -I tools\release.py calistir.' }
# imzali version.json da gomulur: kurulum, gomulu paketin SHA256'sini imzayla dogrulamadan hicbir sey acmaz
$vj = Join-Path $root 'dist\version.json'
if (-not (Test-Path $vj) -or -not ((Get-Content $vj -Raw) -match '"sig"')) { throw 'dist\version.json imzasiz: once python -I tools\release.py (imza anahtariyla) calistir.' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
$out = Join-Path $root 'dist\ColiezStudioKurulum.exe'
$fw = Split-Path $csc
& $csc /nologo /target:winexe /optimize+ /codepage:65001 "/out:$out" "/win32icon:$PSScriptRoot\logo.ico" `
  "/win32manifest:$PSScriptRoot\app.manifest" `
  "/resource:$PSScriptRoot\res\logo.png,logo.png" "/resource:$PSScriptRoot\res\logo_anim.png,logo_anim.png" "/resource:$PSScriptRoot\res\bynogame.png,bynogame.png" "/resource:$PSScriptRoot\res\youtube.png,youtube.png" "/resource:$PSScriptRoot\res\discord.png,discord.png" "/resource:$PSScriptRoot\res\instagram.png,instagram.png" "/resource:$zip,ColiezAutoCut.zip" "/resource:$vj,version.json" `
  /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll "/r:$fw\System.IO.Compression.FileSystem.dll" `
  "$PSScriptRoot\Kurulum.cs"
if ($LASTEXITCODE -ne 0) { throw "csc $LASTEXITCODE" }
$h = (Get-FileHash $out -Algorithm SHA256).Hash.ToLower()
Write-Host "OK $out ($([math]::Round((Get-Item $out).Length / 1MB, 1)) MB) sha256 $h"
# exe'nin SHA256'si yayinda: SHA256SUMS.txt + RELEASE_NOTES_SHA256.md (Authenticode sertifikasi yok, ozet bunun yerine)
$py = Get-Command py.exe, python.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($py) { & $py.Source -I (Join-Path $root 'tools\release.py') --sums | Out-Null; Write-Host 'SHA256SUMS.txt exe ile guncellendi' }
else { Write-Warning 'Python bulunamadi: python -I tools\release.py --sums elle calistir (exe ozeti SHA256SUMS.txt''ye girsin).' }
