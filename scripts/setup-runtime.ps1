# Coliez Studio - çalışma ortamı kurulumu / güncellemesi (Windows, PowerShell 5.1+)
#
#   -Mode update : her şeyi en güncele çeker (Kur.bat ve paneldeki "Güncellemeleri denetle")
#   -Mode ensure : sadece eksik olanı kurar (paneldeki "Motoru kontrol et / kur")
#   -Panel       : panelden çağrıldığında ilerleme çubuklarını kapatır
#
# Her şey kullanıcı klasörüne kurulur, yönetici izni gerekmez:
#   %LOCALAPPDATA%\ColiezAutoCut\runtime\
#     uv\uv.exe              Python + paket yöneticisi (sabit sürüm, SHA256: ai\core.json)
#     python\                uv'nin indirdiği Python sürümleri
#     env-<zaman>\           faster-whisper ortamı (yenisi test edilmeden eskisi silinmez)
#     ffmpeg-<sürüm>\        ffmpeg.exe (libass testi geçmeden kullanılmaz)
#     python.txt / ffmpeg.txt  panelin kullandığı etkin yollar
#     status.json            son kurulum bilgisi
#
# Kural: yeni sürüm indirilemezse ya da testi geçemezse çalışan eski sürüm olduğu gibi kalır.
# Güvenlik: indirilen her program/arşiv sabit sürüm + SHA256 ile (ai\core.json), Python paketleri --require-hashes ile
# (ai\fw-lock.txt) kurulur; "en son sürüm" adresleri kullanılmaz.
param(
  [ValidateSet('update', 'ensure')] [string]$Mode = 'update',
  [string]$Lang = '',
  [switch]$Panel
)
. (Join-Path $PSScriptRoot 'common.ps1')
$Problems = New-Object System.Collections.ArrayList


# ---------------------------------------------------------------- 1) uv (sabit sürüm + SHA256)
function Get-Uv {
  $dir = Join-Path $RT 'uv'
  $exe = Join-Path $dir 'uv.exe'
  $pin = (Get-Core).uv
  $vf = Join-Path $dir 'version.txt'
  if ((Test-Path $exe) -and (Test-Path $vf) -and ("$(Get-Content $vf -Raw)".Trim() -eq $pin.version)) {
    if ($Mode -ne 'ensure') { Say "  uv güncel ($($pin.version))" "  uv is up to date ($($pin.version))" }
    return $exe
  }
  # sürüm dosyası kaybolmuş ama uv.exe çalışıyor ve sabit sürümde: yeniden indirme
  if ((Test-Path $exe) -and (Run $exe @('--version') -TimeoutMs 30000) -eq 0 -and $script:Out -match ('\b' + [regex]::Escape($pin.version) + '\b')) {
    Write-Ptr 'uv\version.txt' $pin.version
    return $exe
  }
  Say "• uv (Python yöneticisi) $($pin.version) kuruluyor..." "• Installing uv (Python manager) $($pin.version)..."
  $zip = Join-Path $RT $pin.dest
  if (Get-Url @($pin.urls) $zip -Sha256 $pin.sha256) {
    $tmp = Join-Path $RT 'uv-tmp'
    try {
      Expand-Zip $zip $tmp
      $new = Get-ChildItem $tmp -Recurse -Filter 'uv.exe' | Select-Object -First 1
      if ($new -and (Run $new.FullName @('--version')) -eq 0) {
        $ver = $script:Out.Trim()
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        Copy-Item (Join-Path $new.DirectoryName '*.exe') $dir -Force
        Write-Ptr 'uv\version.txt' $pin.version
        Say "  ✔ $ver" "  ✔ $ver"
      }
    } catch { Say "  uv açılamadı: $($_.Exception.Message)" "  could not unpack uv: $($_.Exception.Message)" }
    Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path $exe) { return $exe }
  return $null
}

# ---------------------------------------------------------------- 2) Python + faster-whisper
$FwTest = "import faster_whisper, ctranslate2, numpy`nfrom faster_whisper.vad import VadOptions, get_speech_timestamps`nget_speech_timestamps(numpy.zeros(16000, dtype='float32'), VadOptions())`nprint('FWOK', faster_whisper.__version__)"
function Test-Fw([string]$Py) {
  if (-not $Py -or -not (Test-Path $Py)) { return $false }
  return ((Run $Py @('-I', '-c', $FwTest)) -eq 0 -and $script:Out -match 'FWOK')
}

function Get-FwLock { return (Join-Path $PSScriptRoot (Get-Core).faster_whisper.lock) }

# faster-whisper paketleri kendi yedeğimizden (SHA256 ile); hepsi indiyse klasör, yoksa ''
function Get-FwWheels {
  $dir = Join-Path $RT 'downloads\fw'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  foreach ($w in @((Get-Core).fw_wheels.files)) {
    $f = Join-Path $dir $w.file
    if ((Test-Path -LiteralPath $f) -and (Get-Sha256 $f) -eq $w.sha256) { continue }
    if (-not (Get-Url @($MirrorBase + $w.asset) $f -MinBytes 1 -Sha256 $w.sha256)) { return '' }
  }
  return $dir
}

function New-FwEnv([string]$Uv) {
  $env:UV_PYTHON_INSTALL_DIR = Join-Path $RT 'python'
  $env:UV_CACHE_DIR = Join-Path $RT 'cache\uv'
  $env:UV_PYTHON_INSTALL_REGISTRY = '0'
  $env:UV_PYTHON_INSTALL_BIN = '0'
  $env:UV_PYTHON_PREFERENCE = 'only-managed'
  $env:UV_NO_CONFIG = '1'
  $env:UV_LINK_MODE = 'copy'
  $fw = (Get-Core).faster_whisper
  $lock = Get-FwLock
  # Python'u uv indirir ve kendi içindeki SHA256 ile doğrular; paketler kilit dosyasındaki SHA256'larla
  foreach ($v in @($fw.python)) {
    $envDir = Join-Path $RT ('env-' + (Get-Date -Format 'yyyyMMddHHmmss'))
    Say "  Python $v + faster-whisper $($fw.version) deneniyor..." "  Trying Python $v + faster-whisper $($fw.version)..."
    Set-PythonSource $v
    if ((Run $Uv @('venv', '--python', "cpython-$v-windows-x86_64-none", $envDir)) -ne 0) {
      $why = (($script:Out -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -Last 1)
      Say "    Python $v kurulamadı. $why" "    Could not set up Python $v. $why"
      Remove-Item $envDir -Recurse -Force -ErrorAction SilentlyContinue; continue
    }
    $py = Join-Path $envDir 'Scripts\python.exe'
    # önce PyPI (resmi), olmazsa kendi arşivimizdeki aynı paketler; ikisinde de kilit dosyasındaki SHA256 şart.
    # Taşınabilir yedek klasörü varsa doğrudan oradan.
    $code = 1
    $kitFirst = [bool]@(Get-KitDirs).Count
    if (-not $kitFirst) { $code = Run $Uv @('pip', 'install', '--python', $py, '--require-hashes', '-r', $lock) }
    if ($code -ne 0 -and $v -eq (Get-Core).fw_wheels.python) {
      if (-not $kitFirst) { Say '    resmi kaynaktan kurulamadı, kendi arşivimiz deneniyor' '    the official source did not work, trying our own archive' }
      $wh = Get-FwWheels
      if ($wh) { $code = Run $Uv @('pip', 'install', '--python', $py, '--no-index', '--find-links', $wh, '--require-hashes', '-r', $lock) }
      if ($wh -and $code -eq 0) { Remove-Item $wh -Recurse -Force -ErrorAction SilentlyContinue }
    }
    if ($code -ne 0 -and $kitFirst) { $code = Run $Uv @('pip', 'install', '--python', $py, '--require-hashes', '-r', $lock) }
    if ($code -ne 0) {
      $why = (($script:Out -split "`n") | Where-Object { $_ -match 'error|cause|hash' } | Select-Object -First 2) -join ' '
      Say "    paket kurulamadı: $why" "    package install failed: $why"
    }
    if ($code -eq 0 -and (Test-Fw $py)) {
      Say "  ✔ Python $v, $($script:Out.Trim())" "  ✔ Python $v, $($script:Out.Trim())"
      return $py
    }
    Say "    Bu birleşim olmadı, sıradaki deneniyor." "    That combination did not work, trying the next one."
    Remove-Item $envDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  return $null
}

# Bilgisayardaki Python (3.12+): yalnızca Windows kayıt defterindeki kurulumlar (PATH'teki 'python' adına güvenilmez)
function Find-SystemPython {
  $c = @()
  foreach ($root in @('HKCU:\Software\Python\PythonCore', 'HKLM:\Software\Python\PythonCore', 'HKLM:\Software\WOW6432Node\Python\PythonCore')) {
    foreach ($k in @(Get-ChildItem $root -ErrorAction SilentlyContinue)) {
      if ($k.PSChildName -notmatch '^3\.(\d+)$' -or [int]$Matches[1] -lt 12) { continue }
      $ip = Get-ItemProperty (Join-Path $k.PSPath 'InstallPath') -ErrorAction SilentlyContinue
      if (-not $ip) { continue }
      $exe = $ip.ExecutablePath
      if (-not $exe -and $ip.'(default)') { $exe = Join-Path $ip.'(default)' 'python.exe' }
      if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) { $c += $exe }
    }
  }
  return @($c | Select-Object -Unique)
}
# uv hiç indirilemezse: bilgisayardaki Python ile klasik venv + pip (yine --require-hashes)
function New-FwEnvSystem {
  foreach ($exe in (Find-SystemPython)) {
    if ((Run $exe @('-I', '-c', 'import sys;assert sys.version_info>=(3,12);print(sys.executable)')) -ne 0) { continue }
    $envDir = Join-Path $RT ('env-' + (Get-Date -Format 'yyyyMMddHHmmss'))
    Say "  Bilgisayardaki Python kullanılıyor ($exe)..." "  Using the Python on this PC ($exe)..."
    if ((Run $exe @('-I', '-m', 'venv', $envDir)) -ne 0) { continue }
    $py = Join-Path $envDir 'Scripts\python.exe'
    if ((Run $py @('-I', '-m', 'pip', 'install', '--require-hashes', '-r', (Get-FwLock)) -Show:(-not $Panel)) -eq 0 -and (Test-Fw $py)) { return $py }
    Remove-Item $envDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  return $null
}

function Install-Fw {
  Say '• Konuşma tanıma (faster-whisper) kontrol ediliyor...' '• Checking speech recognition (faster-whisper)...'
  $cur = Read-Ptr 'python.txt'
  $curOk = Test-Fw $cur
  if ($curOk) { $curVer = $script:Out.Trim() }
  if ($curOk -and $Mode -eq 'ensure') { Say "  ✔ hazır ($curVer)" "  ✔ ready ($curVer)"; return $cur }
  if ($curOk) {
    # sabit sürüm kuruluysa yeni ortam kurmaya gerek yok (PyPI'deki "en son" sürüme bakılmaz)
    $curNum = ($curVer -replace '^FWOK\s*', '').Trim()
    $pin = (Get-Core).faster_whisper.version
    if ($curNum -eq $pin) { Say "  ✔ güncel ($curNum)" "  ✔ up to date ($curNum)"; return $cur }
    Say "  Sabit sürüme geçiliyor: $pin (kurulu: $curNum)" "  Moving to the pinned version: $pin (installed: $curNum)"
  }
  $uv = Get-Uv
  $py = $null
  if ($uv) { $py = New-FwEnv $uv }
  if (-not $py) { $py = New-FwEnvSystem }
  if ($py) {
    $newDir = Split-Path -Parent (Split-Path -Parent $py)
    if (Test-Fw $py) { Write-Ptr ((Split-Path -Leaf $newDir) + '\fw_version.txt') ($script:Out.Trim() -replace '^FWOK\s*', '') }
    # önceki çalışan sürüm geri dönüş için saklanır (yeni sürüm gerçek kullanımda sorun çıkarırsa panel ona döner)
    $prevDir = ''
    if ($curOk -and $cur -ne $py) {
      Write-Ptr 'python.prev.txt' $cur
      $prevDir = Split-Path -Parent (Split-Path -Parent $cur)
    }
    Write-Ptr 'python.txt' $py
    # daha eski ortamları temizle (kullanımdaysa sonraki kurulumda silinir)
    Get-ChildItem $RT -Directory -Filter 'env-*' | Where-Object { $_.FullName -ne $newDir -and $_.FullName -ne $prevDir } | ForEach-Object {
      Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }
    return $py
  }
  if ($curOk) {
    Say '  ⚠ Yeni sürüm kurulamadı, çalışan eski sürüm kullanılmaya devam ediyor.' '  ⚠ Could not install the new version; keeping the working one.'
    return $cur
  }
  return $null
}

# ---------------------------------------------------------------- 3) modeller
# Modelleri sabit sürüm klasörüne indirir: önce Hugging Face, olmazsa kendi arşivimiz (her dosya SHA256 ile). Hepsi tamamsa $true
function Get-ModelFiles([string]$Hub) {
  foreach ($p in (Get-Core).whisper_models.PSObject.Properties) {
    $dir = Split-Path (Get-ModelBin $Hub $p.Value)
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    foreach ($m in @($p.Value.files)) {
      $f = Join-Path $dir $m.file
      if ((Test-Path -LiteralPath $f) -and (Get-Sha256 $f) -eq $m.sha256) { continue }
      if ($m.file -eq 'model.bin') { Say "  $($p.Name) modeli indiriliyor ($([math]::Round($m.size / 1MB)) MB)..." "  Downloading the $($p.Name) model ($([math]::Round($m.size / 1MB)) MB)..." }
      $official = "https://huggingface.co/$($p.Value.repo)/resolve/$($p.Value.rev)/$($m.file)"
      if (-not (Get-Url @($official, ($MirrorBase + $m.asset)) $f -MinBytes 1 -Sha256 $m.sha256)) { return $false }
    }
  }
  return $true
}
function Get-Models([string]$Py) {
  Say '• Konuşma modelleri (small + medium + large-v3-turbo, ilk seferde ~3.5 GB) kontrol ediliyor...' '• Checking speech models (small + medium + large-v3-turbo, ~3.5 GB the first time)...'
  $env:HF_HUB_DISABLE_SYMLINKS_WARNING = '1'
  $env:HF_HUB_DISABLE_TELEMETRY = '1'
  if ($Panel) { $env:HF_HUB_DISABLE_PROGRESS_BARS = '1' }
  [void](Set-HfHome)   # kullanıcı yolu ASCII değilse modeller ASCII klasöre iner (runtime\hf_home.txt)
  $hf = Get-HfHub
  # modeller sabit sürümde ve SHA256'ları doğruysa internete hiç çıkılmaz (çevrimdışı tekrar kurulum/güncelleme yanlış hata vermesin)
  if (Test-WhisperPinned $hf) { Say '  ✔ modeller hazır' '  ✔ models ready'; return $true }
  if ((Get-ModelFiles $hf) -and (Test-WhisperPinned $hf)) { Say '  ✔ modeller hazır' '  ✔ models ready'; return $true }
  Say '  tek tek indirilemedi, son yol deneniyor' '  file downloads failed, trying the last way'
  # her model sabit commit'ten iner (depo adı/sahibi değişse ya da içerik güncellense de aynı dosya)
  $pairs = (@((Get-Core).whisper_models.PSObject.Properties | ForEach-Object { "('$($_.Name)', '$($_.Value.rev)')" }) -join ', ')
  $code = "from faster_whisper import download_model`nfor m, rev in ($pairs):`n    print('MODEL', m, download_model(m, revision=rev), flush=True)"
  # yalnızca resmi Hugging Face sunucusu (doğrulanmamış üçüncü taraf aynalar kullanılmaz); kopmaya karşı 2 deneme
  for ($try = 1; $try -le 2; $try++) {
    if ($try -gt 1) { Say '  tekrar deneniyor...' '  retrying...'; Start-Sleep -Seconds 10 }
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $Py -I -c $code | ForEach-Object { Write-Host ('    ' + $_) }; $ok = ($LASTEXITCODE -eq 0) } catch { $ok = $false } finally { $ErrorActionPreference = $old }
    if ($ok -and (Test-WhisperPinned $hf)) { Say '  ✔ modeller hazır' '  ✔ models ready'; return $true }
  }
  return $false
}

# ---------------------------------------------------------------- 4) ffmpeg
function Test-Ff([string]$Exe) {
  if (-not $Exe -or -not (Test-Path $Exe)) { return $false }
  if ((Run $Exe @('-hide_banner', '-filters')) -ne 0) { return $false }
  return ($script:Out -match '(?m)^\s*\S*\s+ass\s')   # renkli altyazı için libass şart
}

function Install-Ffmpeg {
  Say '• ffmpeg kontrol ediliyor...' '• Checking ffmpeg...'
  $cur = Read-Ptr 'ffmpeg.txt'
  $curOk = Test-Ff $cur
  $pin = (Get-Core).ffmpeg
  $dir = Join-Path $RT "ffmpeg-$($pin.version)"
  $exe = Join-Path $dir 'ffmpeg.exe'
  if ($curOk -and ($Mode -eq 'ensure' -or $cur -eq $exe)) { Say "  ✔ hazır ($($pin.version))" "  ✔ ready ($($pin.version))"; return $cur }
  Say "  ffmpeg $($pin.version) indiriliyor..." "  Downloading ffmpeg $($pin.version)..."
  $zip = Join-Path $RT $pin.dest
  $tmp = Join-Path $RT 'ffmpeg-tmp'
  if (Get-Url @($pin.urls) $zip -Sha256 $pin.sha256) {
    try {
      Expand-Zip $zip $tmp
      $f = Get-ChildItem $tmp -Recurse -Filter 'ffmpeg.exe' | Select-Object -First 1
      if ($f -and (Test-Ff $f.FullName)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        Copy-Item $f.FullName $exe -Force
        if (Test-Ff $exe) {
          $prevDir = ''
          if ($curOk -and $cur -ne $exe -and $cur -like "$RT\*") { Write-Ptr 'ffmpeg.prev.txt' $cur; $prevDir = Split-Path -Parent $cur }
          Write-Ptr 'ffmpeg.txt' $exe
          Get-ChildItem $RT -Directory -Filter 'ffmpeg-*' | Where-Object { $_.FullName -ne $dir -and $_.FullName -ne $prevDir -and $_.Name -ne 'ffmpeg-tmp' } | ForEach-Object {
            Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
          }
          Say "  ✔ ffmpeg hazır ($($pin.version))" "  ✔ ffmpeg ready ($($pin.version))"
          return $exe
        }
      } else { Say '    paket testi geçemedi.' '    the build failed the test.' }
    } catch { Say "    açılamadı: $($_.Exception.Message)" "    could not unpack: $($_.Exception.Message)" }
    finally { Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  }
  if ($curOk) { Say '  ⚠ Yeni ffmpeg alınamadı, eskisi kullanılmaya devam ediyor.' '  ⚠ Could not get a new ffmpeg; keeping the current one.'; return $cur }
  $bundled = Join-Path $ExtDir 'bin\ffmpeg.exe'
  if (Test-Ff $bundled) { Say '  ⚠ ffmpeg indirilemedi, eklentiyle gelen sürüm kullanılacak.' '  ⚠ Could not download ffmpeg; the bundled build will be used.'; return $bundled }
  return $null
}

# ---------------------------------------------------------------- 5) Premiere eklenti izni
# Kurulu Premiere'lerin CEP (CSXS) sürümleri: CEPHtmlEngine.exe'nin ana sürümü; yoksa Premiere sürümünden tablo
function Get-CepVersions {
  $v = @()
  $pfs = @($env:ProgramFiles, $env:ProgramW6432) | Where-Object { $_ } | Select-Object -Unique
  foreach ($pf in $pfs) {
    foreach ($d in @(Get-ChildItem (Join-Path $pf 'Adobe') -Directory -Filter 'Adobe Premiere Pro*' -ErrorAction SilentlyContinue)) {
      $cep = Join-Path $d.FullName 'CEPHtmlEngine\CEPHtmlEngine.exe'
      try {
        if (Test-Path -LiteralPath $cep) { $m = (Get-Item -LiteralPath $cep).VersionInfo.FileMajorPart; if ($m -ge 6 -and $m -lt 100) { $v += $m }; continue }
        $pp = Join-Path $d.FullName 'Adobe Premiere Pro.exe'
        if (Test-Path -LiteralPath $pp) {
          $maj = (Get-Item -LiteralPath $pp).VersionInfo.FileMajorPart
          # Premiere 14 (2020) = CEP 9, 15 (2021) = CEP 10, 22-24 = CEP 11, 25+ = CEP 12
          if ($maj -ge 25) { $v += 12 } elseif ($maj -ge 22) { $v += 11 } elseif ($maj -eq 15) { $v += 10 } elseif ($maj -ge 13) { $v += 9 }
        }
      } catch { }
    }
  }
  if ($v.Count -eq 0) { $v = @(9, 10, 11, 12) }   # Premiere bulunamadı (başka sürücüde ya da sonra kurulacak): 2020 ve sonrası hepsi açılır
  return @($v | Sort-Object -Unique)
}
function Read-CepRecord {
  $f = Join-Path $RT 'cep_debug.json'
  $rec = @{}
  if (Test-Path $f) { try { (Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $rec[$_.Name] = $_.Value } } catch { } }
  return $rec
}
# İmzasız (ZXP olmayan) eklentinin yüklenmesi için PlayerDebugMode=1, YALNIZCA kurulu Premiere'in CSXS sürümünde.
# Önceki değer runtime\cep_debug.json'a yazılır; scripts\uninstall.ps1 eski hâline döndürür.
function Enable-Cep {
  Say '• Premiere eklenti izni ayarlanıyor...' '• Enabling the Premiere extension...'
  $need = Get-CepVersions
  $rec = Read-CepRecord
  foreach ($n in $need) {
    $k = "HKCU:\Software\Adobe\CSXS.$n"
    $old = $null
    if (Test-Path $k) { $old = (Get-ItemProperty $k -ErrorAction SilentlyContinue).PlayerDebugMode } else { New-Item -Path $k -Force | Out-Null }
    if (-not $rec.ContainsKey("$n")) { $rec["$n"] = $old }   # ilk değer bir kez kaydedilir
    Set-ItemProperty -Path $k -Name 'PlayerDebugMode' -Value '1' -Type String
  }
  # diğer CSXS anahtarlarına dokunulmaz (başka Adobe uygulamaları ve eklentileri de kullanır);
  # uninstall.ps1 yalnızca burada kaydedilen anahtarları eski hâline döndürür
  Write-Ptr 'cep_debug.json' ([pscustomobject]$rec | ConvertTo-Json -Compress)
  Say "  ✔ CSXS.$($need -join ', CSXS.')" "  ✔ CSXS.$($need -join ', CSXS.')"
}

# ---------------------------------------------------------------- akış
$t0 = Get-Date
Say "Coliez Studio bileşenleri ($Mode) — $RT" "Coliez Studio components ($Mode) — $RT"
# disk ön kontrolü: eksik parçaların (ortam, ffmpeg, konuşma modelleri) sığacağı yer yoksa hiç başlama
$coreNeed = Get-CoreNeed
foreach ($d in @($coreNeed.Keys)) {
  $free = Get-FreeGB $d
  if ($free -ge 0 -and $free -lt $coreNeed[$d]) {
    Say "YER YETMİYOR: $d sürücüsünde en az $([math]::Ceiling($coreNeed[$d])) GB boş yer gerekli (şu an $free GB). Yer açıp tekrar çalıştır." "NOT ENOUGH SPACE: drive $d needs at least $([math]::Ceiling($coreNeed[$d])) GB free (now $free GB). Free up space and run again."
    exit 3
  }
}
# eksik parça varken internet yoksa hemen söyle (çıkış 5); her şey yerindeyse internete hiç çıkılmaz
$uvOk = Test-Path (Join-Path $RT 'uv\uv.exe')
$needNet = (-not $uvOk) -or ((@($coreNeed.Values) | Measure-Object -Sum).Sum -gt 0.31)
if ($needNet -and -not (Test-Online)) { Say-NoInternet; exit 5 }
# VC++: altyazı motoru (ctranslate2, onnxruntime) de ister; temiz bilgisayarda ortam testinden önce kurulmalı
Say '• Microsoft VC++ çalışma zamanı kontrol ediliyor...' '• Checking the Microsoft VC++ runtime...'
# kurulum yeniden baslatildi: "Tekrar dene" denince izin penceresi yine sorulur (isaret yalnizca ayni kurulumun sonraki adimi icin)
Remove-Item -LiteralPath (Join-Path $RT 'vc_declined.txt') -Force -ErrorAction SilentlyContinue
if (-not (Install-Vc)) { [void]$Problems.Add('vcredist') }
try { Enable-Cep } catch { [void]$Problems.Add('CEP'); Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }

$py = $null
try { $py = Install-Fw } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
$modelsOk = $false
if ($py) {
  try { $modelsOk = Get-Models $py } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
  if (-not $modelsOk) { [void]$Problems.Add('models') ; Say '  ⚠ KONUŞMA MODELLERİ İNDİRİLEMEDİ: altyazı, kesim ve sansür bunlar olmadan çalışmaz. İnterneti kontrol edip kurulumu tekrar çalıştır.' '  ⚠ SPEECH MODELS COULD NOT BE DOWNLOADED: subtitles, cuts and censoring need them. Check the internet and run the setup again.' }
} else {
  [void]$Problems.Add('faster-whisper')
  Say '  ⚠ faster-whisper kurulamadı. Yedek motor (whisper.cpp) kuruluyor...' '  ⚠ faster-whisper could not be installed. Installing the backup engine (whisper.cpp)...'
  try { & (Join-Path $PSScriptRoot 'get-whisper.ps1') -Dest (Join-Path $ExtDir 'whisper') -Model 'medium' -Lang $Lang -Panel:$Panel } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
}

$ff = $null
try { $ff = Install-Ffmpeg } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
if (-not $ff) { [void]$Problems.Add('ffmpeg') }


$fwVer = ''
if ($py -and (Test-Fw $py)) { $fwVer = ($script:Out.Trim() -replace '^FWOK\s*', '') }
$status = [ordered]@{
  date = (Get-Date).ToString('s'); mode = $Mode; python = $py; faster_whisper = $fwVer
  ffmpeg = $ff; models = $modelsOk; vc_reason = [string]$script:VcReason; problems = @($Problems)
}
try { Write-Ptr 'status.json' ($status | ConvertTo-Json) } catch { }

$sec = [int]((Get-Date) - $t0).TotalSeconds
# konuşma modelleri inmediyse kurulum HAZIR sayılmaz (görünür sorun olarak bildirilir)
if ($Problems.Count -eq 0) {
  Say "HAZIR ✔ ($sec sn)" "READY ✔ ($sec s)"
  exit 0
}
Say ("EKSİK: " + ($Problems -join ', ') + ". İnternet bağlantısını kontrol edip tekrar çalıştır.") ("MISSING: " + ($Problems -join ', ') + ". Check the internet connection and run it again.")
exit 1
