# Coliez Studio - tek tıkla kurulum (Kur.bat bunu çalıştırır)
# 1) Eklentiyi Premiere'nin eklenti klasörüne kopyalar
# 2) setup-runtime.ps1 ile Python + faster-whisper + modeller + ffmpeg'in en güncelini kurar
# Tekrar çalıştırmak = güncelleme. Yönetici izni gerekmez.
# -Panel: kurulum exe'sinden çağrıldı (kayıt dosyasını exe tutar, ilerleme satırları sade)
param([string]$Lang = '', [switch]$Panel)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
if (-not $Lang) { $Lang = $(if ((Get-UICulture).Name -like 'tr*') { 'tr' } else { 'en' }) }
function Say([string]$tr, [string]$en) { Write-Host $(if ($Lang -eq 'tr') { $tr } else { $en }) }

$logDir = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'ColiezAutoCut'
try { New-Item -ItemType Directory -Force -Path $logDir | Out-Null; if (-not $Panel) { Start-Transcript -Path (Join-Path $logDir 'kurulum_log.txt') -Force | Out-Null } } catch { }

$src = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$appData = $env:APPDATA
if (-not $appData) { $appData = Join-Path $env:USERPROFILE 'AppData\Roaming' }
$dst = (Join-Path $appData 'Adobe\CEP\extensions\ColiezAutoCut').TrimEnd('\')

$ver = '?'
try { [xml]$mf = Get-Content (Join-Path $src 'CSXS\manifest.xml') -Raw -Encoding UTF8; $ver = $mf.ExtensionManifest.ExtensionBundleVersion } catch { }

Write-Host ''
Say "  Coliez Studio $ver kurulumu" "  Coliez Studio $ver setup"
Write-Host '  ------------------------------------------------'
Write-Host ''

$pp = @(Get-ChildItem (Join-Path $env:ProgramFiles 'Adobe') -Directory -Filter 'Adobe Premiere Pro*' -ErrorAction SilentlyContinue)
if ($pp.Count -eq 0) {
  Say '⚠ Bu bilgisayarda Premiere Pro bulunamadı. Eklenti yine kurulacak; Premiere kurulunca kendiliğinden görünür.' '⚠ Premiere Pro was not found on this PC. The extension is installed anyway and will show up once Premiere is installed.'
} else {
  Say ('• Premiere bulundu: ' + (($pp | ForEach-Object { $_.Name }) -join ', ')) ('• Premiere found: ' + (($pp | ForEach-Object { $_.Name }) -join ', '))
}
$running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'Adobe Premiere Pro*' })

# Kur.bat ile çalıştırıldıysa açılan paket imzalı dosya listesiyle doğrulanır (değiştirilmiş paket kurulmaz).
# Geliştirici klasörü (.git) ve zaten kurulu klasörden çalıştırma hariç.
if ($src -ine $dst -and -not (Test-Path (Join-Path $src '.git'))) {
  . (Join-Path $src 'scripts\common.ps1')
  $bad = Test-PackageFiles $src
  if ($bad) {
    Say "⚠ Paket doğrulanamadı ($bad). Bu paket değiştirilmiş ya da eksik inmiş olabilir: kurulum yapılmadı. Kurulumu yalnızca resmi GitHub sayfasından (github.com/imcoliez/coliez-studio/releases) indir." "⚠ The package could not be verified ($bad). It may have been modified or downloaded incompletely: nothing was installed. Download the setup only from the official GitHub page (github.com/imcoliez/coliez-studio/releases)."
    try { Stop-Transcript | Out-Null } catch { }
    exit 6
  }
  Say '• Paket imzası doğrulandı.' '• Package signature verified.'
}

if ($src -ine $dst) {
  Say "• Eklenti kopyalanıyor: $dst" "• Copying the extension: $dst"
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $Robocopy = Join-Path $env:WINDIR 'System32\robocopy.exe'   # yalnızca System32 (sahte robocopy çalışmasın)
  & $Robocopy $src $dst /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP /XF .debug Kur.bat *.zip .gitignore package.sig.json /XD tests .git dist tools docs | Out-Null
  $rc = $LASTEXITCODE
  $ErrorActionPreference = $old
  if ($rc -ge 8) { throw $(if ($Lang -eq 'tr') { "Kopyalama hatası (robocopy $rc). Premiere'yi kapatıp tekrar dene." } else { "Copy error (robocopy $rc). Close Premiere and try again." }) }
  # eski sürümden kalan, yeni sürümde olmayan kod dosyaları silinir (yalnızca eklentinin kendi kod klasörlerinde;
  # geliştirici klasörüne (.git) ve indirilen parçalara (whisper\ vb.) dokunulmaz)
  if (-not (Test-Path (Join-Path $dst '.git'))) {
    foreach ($d in @('js', 'jsx', 'scripts', 'CSXS')) {
      $sd = Join-Path $src $d; $dd = Join-Path $dst $d
      if ((Test-Path $sd) -and (Test-Path $dd)) { & $Robocopy $sd $dd /E /PURGE /R:2 /W:1 /NFL /NDL /NJH /NJS /NP /XF .debug | Out-Null }
    }
  }
  Say '  ✔ kopyalandı' '  ✔ copied'
} else {
  Say '• Eklenti zaten yerinde.' '• The extension is already in place.'
}
Get-ChildItem $dst -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

Write-Host ''
# eklentinin kendisi: GitHub'da daha yeni sürüm varsa onu kur (zip eski kalmış olabilir)
try { & (Join-Path $dst 'scripts\update-extension.ps1') -Lang $Lang -ExtDir $dst } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
Write-Host ''
& (Join-Path $dst 'scripts\setup-runtime.ps1') -Mode update -Lang $Lang -Panel:$Panel
$code = $LASTEXITCODE

Write-Host ''
Write-Host '  ------------------------------------------------'
if ($code -eq 0) {
  Say '  ✔ Kurulum tamam!' '  ✔ Setup complete!'
} else {
  Say '  ⚠ Kurulum bazı eksiklerle bitti (yukarıya bak). Kur.bat''ı tekrar çalıştırınca kaldığı yerden devam eder.' '  ⚠ Setup finished with some problems (see above). Running Kur.bat again continues where it left off.'
}
if ($running.Count -gt 0 -and $src -ine $dst) {
  Say '  Premiere açık: kapatıp yeniden aç.' '  Premiere is open: close it and start it again.'
}
Say '  Premiere''de: Pencere > Uzantılar > Coliez Studio' '  In Premiere: Window > Extensions > Coliez Studio'
Say '  Güncellemek için: Kur.bat''ı tekrar çalıştır ya da panelde Ayarlar > "Güncelle".' '  To update: run Kur.bat again, or in the panel Settings > "Update".'
Say "  Kurulum kaydı: $logDir\kurulum_log.txt" "  Setup log: $logDir\kurulum_log.txt"
try { Stop-Transcript | Out-Null } catch { }
exit $code
