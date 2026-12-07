param([string]$Dest, [string]$Model = 'small')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Path $Dest -Force | Out-Null

function Find-Exe {
  $e = Get-ChildItem -Path $Dest -Recurse -Include 'whisper-cli.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $e) { $e = Get-ChildItem -Path $Dest -Recurse -Include 'main.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 }
  return $e
}

# Surum dosya adlari zamanla degisebiliyor: son surumleri tara, Windows x64 CPU zip'ini esnek kuralla sec
function Pick-Asset($assets) {
  $c = @($assets | Where-Object { $_.name -match '\.zip$' -and $_.name -match 'x64|win64|windows' -and $_.name -notmatch 'cublas|blas|vulkan|cuda|openvino|xcframework|arm|win32|sycl|hip|metal|android' })
  $p = $c | Where-Object { $_.name -match 'bin' } | Select-Object -First 1
  if (-not $p) { $p = $c | Select-Object -First 1 }
  return $p
}

$exe = Find-Exe
if (-not $exe) {
  Write-Host 'Whisper motoru indiriliyor...'
  $zip = Join-Path $env:TEMP 'coliez-whisper.zip'
  if (Test-Path $zip) { Remove-Item $zip -Force }
  $got = $false
  $hdr = @{ 'User-Agent' = 'ColiezAutoCut'; 'Accept' = 'application/vnd.github+json' }
  $lastRels = $null

  # 1) GitHub API: son 30 surumu tara
  foreach ($repo in @('ggml-org/whisper.cpp', 'ggerganov/whisper.cpp')) {
    if ($got) { break }
    try {
      $rels = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases?per_page=30" -Headers $hdr
      if (-not $lastRels) { $lastRels = $rels }
    } catch { Write-Host ("GitHub API hatasi ($repo): " + $_.Exception.Message); continue }
    foreach ($rel in $rels) {
      $a = Pick-Asset $rel.assets
      if ($a) {
        Write-Host ("Surum " + $rel.tag_name + " / " + $a.name + " indiriliyor...")
        try { Invoke-WebRequest -Uri $a.browser_download_url -OutFile $zip -UseBasicParsing; $got = $true; break }
        catch { Write-Host ("Indirme hatasi: " + $_.Exception.Message) }
      }
    }
  }

  # 2) Bilinen surum adreslerini dogrudan dene
  if (-not $got) {
    Write-Host 'API ile bulunamadi, bilinen surumler deneniyor...'
    foreach ($t in @('v1.8.2', 'v1.8.0', 'v1.7.6', 'v1.7.5', 'v1.7.4', 'v1.7.3', 'v1.7.2')) {
      foreach ($repo in @('ggml-org/whisper.cpp', 'ggerganov/whisper.cpp')) {
        $u = "https://github.com/$repo/releases/download/$t/whisper-bin-x64.zip"
        try { Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing; Write-Host ("Indirildi: $t"); $got = $true; break } catch { }
      }
      if ($got) { break }
    }
  }

  if (-not $got) {
    if ($lastRels) {
      foreach ($rel in ($lastRels | Select-Object -First 3)) { Write-Host ("Surum " + $rel.tag_name + " dosyalari: " + (($rel.assets | ForEach-Object { $_.name }) -join ', ')) }
    }
    throw 'Whisper Windows paketi indirilemedi. Elle kurulum: https://github.com/ggml-org/whisper.cpp/releases adresinden Windows x64 zip dosyasini indirip icindekileri su klasore cikar: ' + $Dest
  }

  Expand-Archive -Path $zip -DestinationPath $Dest -Force
  Remove-Item $zip -Force
  $exe = Find-Exe
  if (-not $exe) { throw 'whisper-cli.exe paket icinde bulunamadi (zip beklenenden farkli).' }
}
Write-Host ('Motor hazir: ' + $exe.FullName)

$modelFile = Join-Path $Dest ("ggml-$Model.bin")
if (-not (Test-Path $modelFile)) {
  Write-Host "Model indiriliyor ($Model). Buyuk bir dosya, biraz surebilir..."
  $part = "$modelFile.part"
  if (Test-Path $part) { Remove-Item $part -Force }
  $ok = $false
  foreach ($u in @("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$Model.bin", "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-$Model.bin")) {
    try { Invoke-WebRequest -Uri $u -OutFile $part -UseBasicParsing; $ok = $true; break }
    catch { Write-Host ("Model adresi olmadi: " + $_.Exception.Message) }
  }
  if (-not $ok) { throw ('Model indirilemedi. Elle: https://huggingface.co/ggerganov/whisper.cpp/tree/main adresinden ggml-' + $Model + '.bin dosyasini indirip su klasore koy: ' + $Dest) }
  Move-Item $part $modelFile -Force
}
Write-Host 'Altyazi motoru hazir.'
