# Coliez AutoCut - Shorts arka plan müzik paketi (Kur.bat, setup-runtime.ps1 ve paneldeki "Müzik paketini indir" çağırır)
#
# Hedef: <Müzik klasörü>\Coliez AutoCut Müzik
#   1) Bu bilgisayarda GitHub girişi (gh) ile özel pakete erişim varsa o iner (depo sahibinin kendi parçaları).
#   2) Yoksa herkese açık CC0 paketi iner (atıf gerekmez, dağıtılabilir).
# Klasörde zaten müzik varsa hiçbir şeye dokunulmaz (-Force ile yeniden indirir). Var olan dosyalar silinmez.
param(
  [string]$Lang = '',
  [switch]$Panel,
  [switch]$Force,
  [string]$Dest = '',      # deneme için başka hedef klasör
  [switch]$PublicOnly      # deneme için özel paketi atla
)
. (Join-Path $PSScriptRoot 'common.ps1')

$PackVer = 'muzik-v1'
$PrivRepo = 'imcoliez/coliez-autocut-muzik-ozel'
$PubUrl = "https://github.com/imcoliez/coliez-autocut-muzik/releases/download/$PackVer/ColiezAutoCut-Muzik-CC0.zip"
$MinPack = 100MB
$Exts = @('.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus')

$musicRoot = [Environment]::GetFolderPath('MyMusic')
if (-not $musicRoot) { $musicRoot = Join-Path $env:USERPROFILE 'Music' }
$dest = $(if ($Dest) { $Dest } else { Join-Path $musicRoot 'Coliez AutoCut Müzik' })
$marker = Join-Path $dest '.coliez-paket.txt'

function Count-Tracks {
  if (-not (Test-Path -LiteralPath $dest)) { return 0 }
  return @(Get-ChildItem -LiteralPath $dest -File -Recurse -ErrorAction SilentlyContinue | Where-Object { $Exts -contains $_.Extension.ToLower() }).Count
}

Say "Müzik paketi — $dest" "Music pack — $dest"
$have = Count-Tracks
if ($have -gt 0 -and -not $Force) {
  Say "  ✔ Klasörde zaten $have parça var, dokunulmadı." "  ✔ The folder already has $have tracks; left as is."
  exit 0
}

$tmp = Join-Path $env:TEMP ('ColiezAutoCutMuzik_' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$zip = $null
$kind = ''
try {
  # 1) özel paket: yalnızca erişimi olan GitHub hesabıyla (gh) giriş yapılmış bilgisayarlarda
  $gh = Get-Command gh.exe -ErrorAction SilentlyContinue
  if ($gh -and -not $PublicOnly) {
    $env:GH_PROMPT_DISABLED = '1'
    if ((Run $gh.Source @('release', 'download', $PackVer, '--repo', $PrivRepo, '--pattern', '*.zip', '--dir', $tmp)) -eq 0) {
      $z = Get-ChildItem -LiteralPath $tmp -Filter *.zip | Select-Object -First 1
      if ($z -and $z.Length -ge $MinPack) { $zip = $z.FullName; $kind = 'ozel' }
    }
  }
  # 2) herkese açık CC0 paketi
  if (-not $zip) {
    Say '  CC0 müzik paketi indiriliyor (yaklaşık 300 MB)...' '  Downloading the CC0 music pack (about 300 MB)...'
    $z = Join-Path $tmp 'ColiezAutoCut-Muzik-CC0.zip'
    if (Get-Url @($PubUrl) $z $MinPack) { $zip = $z; $kind = 'cc0' }
  } else {
    Say '  Özel müzik paketi indirildi.' '  Private music pack downloaded.'
  }
  if (-not $zip) { throw 'Müzik paketi indirilemedi.' }

  $ex = Join-Path $tmp 'x'
  Expand-Zip $zip $ex
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $n = 0
  foreach ($f in Get-ChildItem -LiteralPath $ex -File -Recurse) {
    $to = Join-Path $dest $f.Name
    if (Test-Path -LiteralPath $to) { continue }
    Copy-Item -LiteralPath $f.FullName -Destination $to
    if ($Exts -contains $f.Extension.ToLower()) { $n++ }
  }
  [IO.File]::WriteAllText($marker, "$kind|$PackVer|$((Get-Date).ToString('s'))", (New-Object Text.UTF8Encoding $false))
  Say "  ✔ $n parça eklendi." "  ✔ $n tracks added."
  exit 0
} catch {
  Say "  ⚠ $($_.Exception.Message) Shorts müziksiz çıkar; sonra panelden ya da Kur.bat ile tekrar dene." "  ⚠ $($_.Exception.Message) Shorts will have no music; try again later from the panel or Kur.bat."
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
