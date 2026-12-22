# Coliez AutoCut - yedek altyazi motoru (whisper.cpp) + ggml modeli. faster-whisper kurulamazsa setup-runtime.ps1 cagirir.
# Guvenlik: sabit surum + SHA256 (ai\core.json); "en son surum" taramasi ve ucuncu taraf aynalar yok.
# Resmi adres olmazsa kullanicinin GitHub yedegi (ai-1) denenir.
param([string]$Dest, [ValidateSet('small', 'medium')] [string]$Model = 'small', [string]$Lang = '', [switch]$Panel)
. (Join-Path $PSScriptRoot 'common.ps1')
New-Item -ItemType Directory -Path $Dest -Force | Out-Null

function Find-Exe {
  $e = Get-ChildItem -Path $Dest -Recurse -Include 'whisper-cli.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $e) { $e = Get-ChildItem -Path $Dest -Recurse -Include 'main.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 }
  return $e
}

$core = Get-Core
$exe = Find-Exe
if (-not $exe) {
  $pin = $core.whisper_cpp
  Write-Host "Whisper motoru indiriliyor ($($pin.version))..."
  $zip = Join-Path $RT $pin.dest
  if (-not (Get-Url @($pin.urls) $zip -Sha256 $pin.sha256)) {
    throw ('Whisper Windows paketi indirilemedi ya da dogrulanamadi (SHA256). Interneti kontrol edip kurulumu tekrar calistir.')
  }
  $tmp = Join-Path $RT 'whisper-tmp'
  try {
    Expand-Zip $zip $tmp
    New-Item -ItemType Directory -Force -Path $Dest | Out-Null
    Copy-Item (Join-Path $tmp '*') $Dest -Recurse -Force
  } finally { Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  $exe = Find-Exe
  if (-not $exe) { throw 'whisper-cli.exe paket icinde bulunamadi (zip beklenenden farkli).' }
}
Write-Host ('Motor hazir: ' + $exe.FullName)

$modelFile = Join-Path $Dest ("ggml-$Model.bin")
$m = $core.("ggml_$Model")
$have = (Test-Path $modelFile) -and ((Get-Item $modelFile).Length -eq [int64]$m.size)
if (-not $have) {
  Write-Host "Model indiriliyor ($Model). Buyuk bir dosya, biraz surebilir..."
  # Get-Url SHA256'yi dogrular; uyusmayan dosya silinir ve sonraki adres denenir
  if (-not (Get-Url @($m.urls) $modelFile -Sha256 $m.sha256 -MinBytes 1000000)) {
    throw ('Model indirilemedi ya da dogrulanamadi (SHA256). Interneti kontrol edip kurulumu tekrar calistir.')
  }
}
Write-Host 'Altyazi motoru hazir.'
