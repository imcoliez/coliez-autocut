# Coliez AutoCut - çalışma ortamı kurulumu / güncellemesi (Windows, PowerShell 5.1+)
#
#   -Mode update : her şeyi en güncele çeker (Kur.bat ve paneldeki "Bileşenleri güncelle")
#   -Mode ensure : sadece eksik olanı kurar (paneldeki "Motoru kontrol et / kur")
#   -Panel       : panelden çağrıldığında ilerleme çubuklarını kapatır
#
# Her şey kullanıcı klasörüne kurulur, yönetici izni gerekmez:
#   %LOCALAPPDATA%\ColiezAutoCut\runtime\
#     uv\uv.exe              Python + paket yöneticisi (her güncellemede en son sürüm)
#     python\                uv'nin indirdiği Python sürümleri
#     env-<zaman>\           faster-whisper ortamı (yenisi test edilmeden eskisi silinmez)
#     ffmpeg-<sürüm>\        ffmpeg.exe (libass testi geçmeden kullanılmaz)
#     python.txt / ffmpeg.txt  panelin kullandığı etkin yollar
#     status.json            son kurulum bilgisi
#
# Kural: yeni sürüm indirilemezse ya da testi geçemezse çalışan eski sürüm olduğu gibi kalır.
param(
  [ValidateSet('update', 'ensure')] [string]$Mode = 'update',
  [string]$Lang = '',
  [switch]$Panel
)
. (Join-Path $PSScriptRoot 'common.ps1')
$Problems = New-Object System.Collections.ArrayList


# ---------------------------------------------------------------- 1) uv
function Get-Uv {
  $dir = Join-Path $RT 'uv'
  $exe = Join-Path $dir 'uv.exe'
  $have = Test-Path $exe
  if ($have -and $Mode -eq 'ensure') { return $exe }
  Say '• uv (Python yöneticisi) kontrol ediliyor...' '• Checking uv (Python manager)...'
  $asset = 'uv-x86_64-pc-windows-msvc.zip'   # ARM64 Windows'ta da x64 öykünmesiyle çalışır
  $urls = @()
  $rel = Get-Json 'https://api.github.com/repos/astral-sh/uv/releases/latest'
  if ($rel) {
    $tag = $rel.tag_name
    if ($have -and (Test-Path (Join-Path $dir 'version.txt')) -and ((Get-Content (Join-Path $dir 'version.txt') -Raw).Trim() -eq $tag)) {
      Say "  uv güncel ($tag)" "  uv is up to date ($tag)"; return $exe
    }
    $a = $rel.assets | Where-Object { $_.name -eq $asset } | Select-Object -First 1
    if ($a) { $urls += $a.browser_download_url }
  }
  $urls += "https://github.com/astral-sh/uv/releases/latest/download/$asset"
  $zip = Join-Path $RT 'uv-download.zip'
  if (Get-Url $urls $zip) {
    $tmp = Join-Path $RT 'uv-tmp'
    try {
      Expand-Zip $zip $tmp
      $new = Get-ChildItem $tmp -Recurse -Filter 'uv.exe' | Select-Object -First 1
      if ($new -and (Run $new.FullName @('--version')) -eq 0) {
        $ver = $script:Out.Trim()
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        Copy-Item (Join-Path $new.DirectoryName '*.exe') $dir -Force
        if ($rel) { Write-Ptr 'uv\version.txt' $rel.tag_name }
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

function Get-PyVersions([string]$Uv) {
  $found = @()
  if ((Run $Uv @('python', 'list', '--only-downloads')) -eq 0) {
    foreach ($m in [regex]::Matches($script:Out, '(?m)^cpython-(\d+)\.(\d+)\.\d+-windows-')) {
      $v = "$($m.Groups[1].Value).$($m.Groups[2].Value)"
      if ([version]$v -ge [version]'3.9' -and $found -notcontains $v) { $found += $v }
    }
  }
  foreach ($v in @('3.13', '3.12', '3.11', '3.10')) { if ($found -notcontains $v) { $found += $v } }
  return @($found | Sort-Object { [version]$_ } -Descending | Select-Object -First 7)
}

function New-FwEnv([string]$Uv) {
  $env:UV_PYTHON_INSTALL_DIR = Join-Path $RT 'python'
  $env:UV_CACHE_DIR = Join-Path $RT 'cache\uv'
  $env:UV_PYTHON_INSTALL_REGISTRY = '0'
  $env:UV_PYTHON_INSTALL_BIN = '0'
  $env:UV_PYTHON_PREFERENCE = 'only-managed'
  $env:UV_NO_CONFIG = '1'
  $env:UV_LINK_MODE = 'copy'
  $spec = 'faster-whisper'
  $bad = @(Get-Bad 'python')
  if ($bad.Count) { $spec += ($bad | ForEach-Object { "!=$_" }) -join ',' }
  $tries = @()
  foreach ($v in (Get-PyVersions $Uv)) { $tries += , @($v, $spec) }
  $tries += , @('3.12', 'faster-whisper==1.2.1')   # test edilmiş bilinen-iyi sürüm
  foreach ($t in $tries) {
    $v = $t[0]; $pkg = $t[1]
    $envDir = Join-Path $RT ('env-' + (Get-Date -Format 'yyyyMMddHHmmss'))
    Say "  Python $v + $pkg deneniyor..." "  Trying Python $v + $pkg..."
    if ((Run $Uv @('venv', '--python', "cpython-$v-windows-x86_64-none", $envDir)) -ne 0) {
      $why = (($script:Out -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -Last 1)
      Say "    Python $v kurulamadı. $why" "    Could not set up Python $v. $why"
      Remove-Item $envDir -Recurse -Force -ErrorAction SilentlyContinue; continue
    }
    $py = Join-Path $envDir 'Scripts\python.exe'
    $code = Run $Uv @('pip', 'install', '--python', $py, '--upgrade', $pkg)
    if ($code -ne 0) {
      # cozumleme hatasi cok uzun: sadece ilk anlamli satiri goster
      $why = (($script:Out -split "`n") | Where-Object { $_ -match 'error|cause' } | Select-Object -First 2) -join ' '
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

# uv hiç indirilemezse: bilgisayardaki Python ile klasik venv + pip
function New-FwEnvSystem {
  foreach ($cand in @(@('py', '-3'), @('python'), @('python3'))) {
    $exe = $cand[0]; $pre = @($cand | Select-Object -Skip 1)
    if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { continue }
    if ((Run $exe ($pre + @('-c', 'import sys;assert sys.version_info>=(3,9);print(sys.executable)'))) -ne 0) { continue }
    $envDir = Join-Path $RT ('env-' + (Get-Date -Format 'yyyyMMddHHmmss'))
    Say "  Bilgisayardaki Python kullanılıyor ($exe)..." "  Using the Python on this PC ($exe)..."
    if ((Run $exe ($pre + @('-m', 'venv', $envDir))) -ne 0) { continue }
    $py = Join-Path $envDir 'Scripts\python.exe'
    Run $py @('-m', 'pip', 'install', '--upgrade', 'pip') | Out-Null
    if ((Run $py @('-m', 'pip', 'install', '--upgrade', 'faster-whisper') -Show:(-not $Panel)) -eq 0 -and (Test-Fw $py)) { return $py }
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
    # Güncelleme: PyPI'deki son sürüm zaten kuruluysa yeni ortam kurmaya gerek yok
    $latest = $null
    try { $latest = (Invoke-RestMethod -Uri 'https://pypi.org/pypi/faster-whisper/json' -UseBasicParsing -UserAgent $UA).info.version } catch { }
    $curNum = ($curVer -replace '^FWOK\s*', '').Trim()
    if (-not $latest) {
      Say "  Güncel sürüm kontrol edilemedi (internet?), çalışan sürüm korunuyor ($curNum)." "  Could not check for a newer version (internet?), keeping the working one ($curNum)."
      return $cur
    }
    if ($curNum -eq $latest) { Say "  ✔ güncel ($curNum)" "  ✔ up to date ($curNum)"; return $cur }
    if ((Get-Bad 'python') -contains $latest) {
      Say "  $latest sürümü bu bilgisayarda sorun çıkarmıştı, atlandı; $curNum kullanılmaya devam ediyor." "  Version $latest had problems on this PC and is skipped; keeping $curNum."
      return $cur
    }
    if ($latest) { Say "  Yeni sürüm var: $latest (kurulu: $curVer)" "  New version available: $latest (installed: $curVer)" }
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
function Get-Models([string]$Py) {
  Say '• Konuşma modelleri (small + medium + large-v3-turbo, ilk seferde ~3.5 GB) kontrol ediliyor...' '• Checking speech models (small + medium + large-v3-turbo, ~3.5 GB the first time)...'
  $env:HF_HUB_DISABLE_SYMLINKS_WARNING = '1'
  $env:HF_HUB_DISABLE_TELEMETRY = '1'
  if ($Panel) { $env:HF_HUB_DISABLE_PROGRESS_BARS = '1' }
  $code = "from faster_whisper import download_model`nfor m in ('small', 'medium', 'large-v3-turbo'):`n    print('MODEL', m, download_model(m), flush=True)"
  foreach ($endpoint in @('', 'https://hf-mirror.com')) {
    if ($endpoint) { $env:HF_ENDPOINT = $endpoint; Say "  Yedek sunucu deneniyor: $endpoint" "  Trying mirror: $endpoint" }
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $Py -I -c $code | ForEach-Object { Write-Host ('    ' + $_) }; $ok = ($LASTEXITCODE -eq 0) } catch { $ok = $false } finally { $ErrorActionPreference = $old }
    if ($ok) { Remove-Item Env:\HF_ENDPOINT -ErrorAction SilentlyContinue; Say '  ✔ modeller hazır' '  ✔ models ready'; return $true }
  }
  Remove-Item Env:\HF_ENDPOINT -ErrorAction SilentlyContinue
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
  if ($curOk -and $Mode -eq 'ensure') { Say '  ✔ hazır' '  ✔ ready'; return $cur }
  $remote = ''
  try { $remote = (Invoke-WebRequest -Uri 'https://www.gyan.dev/ffmpeg/builds/release-version' -UseBasicParsing -UserAgent $UA).Content.Trim() } catch { }
  if ($remote -notmatch '^[\w.\-]{1,40}$') { $remote = '' }
  if ($remote -and (Get-Bad 'ffmpeg') -contains $remote) {
    Say "  ffmpeg $remote bu bilgisayarda sorun çıkarmıştı, atlandı." "  ffmpeg $remote had problems on this PC and is skipped."
    $remote = ''
    if ($curOk) { return $cur }
  }
  if ($curOk -and $remote -and ($cur -like "*\ffmpeg-$remote\*")) { Say "  ✔ güncel ($remote)" "  ✔ up to date ($remote)"; return $cur }

  $sources = @()
  if ($remote) { $sources += , @("gyan-$remote", 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip') }
  $gh = Get-Json 'https://api.github.com/repos/GyanD/codexffmpeg/releases/latest'
  if ($gh) {
    $a = $gh.assets | Where-Object { $_.name -match 'essentials_build\.zip$' } | Select-Object -First 1
    if ($a) { $sources += , @("gyan-$($gh.tag_name)", $a.browser_download_url) }
  }
  if ($curOk -and $sources.Count -eq 0) {
    # sürüm bilgisi alınamadı: çalışan ffmpeg'i günlük geliştirme sürümüyle değiştirme
    Say '  Güncel sürüm kontrol edilemedi, çalışan ffmpeg korunuyor.' '  Could not check for a newer ffmpeg, keeping the working one.'
    return $cur
  }
  if (-not $curOk) {
    $sources += , @(('btbn-' + (Get-Date -Format 'yyyyMMdd')), 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip')
  }

  foreach ($s in $sources) {
    $tag = $s[0] -replace '[^\w.\-]', '_'
    $dir = Join-Path $RT "ffmpeg-$($tag -replace '^gyan-', '')"
    $exe = Join-Path $dir 'ffmpeg.exe'
    if ($curOk -and $cur -eq $exe) { Say '  ✔ güncel' '  ✔ up to date'; return $cur }
    Say "  ffmpeg indiriliyor ($tag)..." "  Downloading ffmpeg ($tag)..."
    $zip = Join-Path $RT 'ffmpeg-download.zip'
    $tmp = Join-Path $RT 'ffmpeg-tmp'
    if (-not (Get-Url @($s[1]) $zip)) { continue }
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
          Say "  ✔ ffmpeg hazır ($tag)" "  ✔ ffmpeg ready ($tag)"
          return $exe
        }
      } else { Say '    bu paket testi geçemedi, sıradaki deneniyor.' '    this build failed the test, trying the next one.' }
    } catch { Say "    açılamadı: $($_.Exception.Message)" "    could not unpack: $($_.Exception.Message)" }
    finally { Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  }
  if ($curOk) { Say '  ⚠ Yeni ffmpeg alınamadı, eskisi kullanılmaya devam ediyor.' '  ⚠ Could not get a new ffmpeg; keeping the current one.'; return $cur }
  $bundled = Join-Path $ExtDir 'bin\ffmpeg.exe'
  if (Test-Ff $bundled) { Say '  ⚠ ffmpeg indirilemedi, eklentiyle gelen sürüm kullanılacak.' '  ⚠ Could not download ffmpeg; the bundled build will be used.'; return $bundled }
  return $null
}

# ---------------------------------------------------------------- 5) Premiere eklenti izni
function Enable-Cep {
  Say '• Premiere eklenti izni ayarlanıyor...' '• Enabling the Premiere extension...'
  $nums = @(Get-ChildItem 'HKCU:\Software\Adobe' -ErrorAction SilentlyContinue |
      Where-Object { $_.PSChildName -match '^CSXS\.(\d+)$' } | ForEach-Object { [int]$Matches[1] })
  # Premiere 2025 = CSXS.12; ileriki sürümler için 30'a kadar hazırla (her çalıştırmada büyümesin diye sabit üst sınır)
  $max = 30
  foreach ($n in $nums) { if ($n -gt $max -and $n -lt 100) { $max = $n } }
  for ($n = 6; $n -le $max; $n++) {
    $k = "HKCU:\Software\Adobe\CSXS.$n"
    if (-not (Test-Path $k)) { New-Item -Path $k -Force | Out-Null }
    Set-ItemProperty -Path $k -Name 'PlayerDebugMode' -Value '1' -Type String
  }
  Say "  ✔ CSXS.6 - CSXS.$max" "  ✔ CSXS.6 - CSXS.$max"
}

# ---------------------------------------------------------------- akış
$t0 = Get-Date
Say "Coliez AutoCut bileşenleri ($Mode) — $RT" "Coliez AutoCut components ($Mode) — $RT"
try { Enable-Cep } catch { [void]$Problems.Add('CEP'); Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }

$py = $null
try { $py = Install-Fw } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
$modelsOk = $false
if ($py) {
  try { $modelsOk = Get-Models $py } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
  if (-not $modelsOk) { [void]$Problems.Add('models') ; Say '  ⚠ Modeller şimdi indirilemedi; ilk altyazıda otomatik inecek.' '  ⚠ Models could not be downloaded now; they will download on first use.' }
} else {
  [void]$Problems.Add('faster-whisper')
  Say '  ⚠ faster-whisper kurulamadı. Yedek motor (whisper.cpp) kuruluyor...' '  ⚠ faster-whisper could not be installed. Installing the backup engine (whisper.cpp)...'
  try { & (Join-Path $PSScriptRoot 'get-whisper.ps1') -Dest (Join-Path $ExtDir 'whisper') -Model 'medium' } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
}

$ff = $null
try { $ff = Install-Ffmpeg } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }
if (-not $ff) { [void]$Problems.Add('ffmpeg') }

# Shorts müzik paketi (klasörde müzik varsa dokunmaz; olmazsa kurulum yine biter)
try { & (Join-Path $PSScriptRoot 'setup-music.ps1') -Lang $Lang -Panel:$Panel | Out-Host } catch { Say "  ⚠ $($_.Exception.Message)" "  ⚠ $($_.Exception.Message)" }

$fwVer = ''
if ($py -and (Test-Fw $py)) { $fwVer = ($script:Out.Trim() -replace '^FWOK\s*', '') }
$status = [ordered]@{
  date = (Get-Date).ToString('s'); mode = $Mode; python = $py; faster_whisper = $fwVer
  ffmpeg = $ff; models = $modelsOk; problems = @($Problems)
}
try { Write-Ptr 'status.json' ($status | ConvertTo-Json) } catch { }

$sec = [int]((Get-Date) - $t0).TotalSeconds
if ($Problems.Count -eq 0 -or ($Problems.Count -eq 1 -and $Problems[0] -eq 'models')) {
  Say "HAZIR ✔ ($sec sn)" "READY ✔ ($sec s)"
  exit 0
}
Say ("EKSİK: " + ($Problems -join ', ') + ". İnternet bağlantısını kontrol edip tekrar çalıştır.") ("MISSING: " + ($Problems -join ', ') + ". Check the internet connection and run it again.")
exit 1
