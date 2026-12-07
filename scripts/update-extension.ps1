# Coliez AutoCut - eklentinin kendisini GitHub'daki son sürüme günceller / geri alır
#
#   (parametresiz)  yeni sürüm varsa indirir, eskisini yedekler, yenisini kurar
#   -CheckOnly      sadece "LATEST <sürüm>" yazar
#   -Rollback       son güncellemeden önceki sürüme döner ve o sürümü "sorunlu" işaretler
#   -ExtDir <yol>   hangi eklenti klasörü (varsayılan: bu betiğin bulunduğu eklenti)
#
# Yayın: https://github.com/imcoliez/coliez-autocut/releases (version.json + ColiezAutoCut-update.zip)
# Panel için çıktı: "EXTUPDATED <eski> <yeni>" / "EXTCURRENT <sürüm>" / "EXTROLLEDBACK <sürüm>"
param(
  [string]$Lang = '',
  [switch]$Panel,
  [switch]$CheckOnly,
  [switch]$Rollback,
  [string]$ExtDir = ''
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $ExtDir) { $ExtDir = Split-Path -Parent $PSScriptRoot }
$Repo = 'imcoliez/coliez-autocut'
$Base = "https://github.com/$Repo/releases/latest/download"

function Get-ExtVersion([string]$Dir) {
  try {
    [xml]$mf = Get-Content (Join-Path $Dir 'CSXS\manifest.xml') -Raw -Encoding UTF8
    return [string]$mf.ExtensionManifest.ExtensionBundleVersion
  } catch { return '' }
}
function ConvertTo-Ver([string]$V) {
  try { return [version]($V -replace '[^\d.]', '') } catch { return [version]'0.0' }
}
function Set-Bad([string]$Ver) {
  $f = Join-Path $RT 'bad.json'
  $b = @{}
  if (Test-Path $f) {
    try { (Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $b[$_.Name] = @($_.Value) } } catch { }
  }
  $list = @($b['ext']) + @($Ver) | Where-Object { $_ } | Select-Object -Unique
  $b['ext'] = @($list)
  [IO.File]::WriteAllText($f, ($b | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
}
# robocopy: kaynak -> hedef, silmeden (kullanıcının modelleri vs. korunur)
function Copy-Tree([string]$From, [string]$To, [string[]]$Extra) {
  New-Item -ItemType Directory -Force -Path $To | Out-Null
  $argv = @($From, $To, '/E', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XF', '.debug', '/XD', '.git') + $Extra
  $code = Run 'robocopy.exe' $argv
  return ($code -lt 8)
}

$cur = Get-ExtVersion $ExtDir

if ($Rollback) {
  $prev = Read-Ptr 'ext.prev.txt'   # "<sürüm>|<yedek klasörü>"
  $pv, $pdir = $prev -split '\|', 2
  if (-not $pdir -or -not (Test-Path (Join-Path $pdir 'CSXS\manifest.xml'))) {
    Say '⚠ Geri dönülecek önceki sürüm yok.' '⚠ There is no previous version to go back to.'; exit 1
  }
  Say "• Coliez AutoCut $cur → $pv (önceki sürüme dönülüyor)..." "• Coliez AutoCut $cur → $pv (going back to the previous version)..."
  if (-not (Copy-Tree $pdir $ExtDir @())) { Say '⚠ Geri dönüş kopyalanamadı.' '⚠ Could not copy the previous version back.'; exit 1 }
  if ($cur -and $cur -ne $pv) { Set-Bad $cur }
  Remove-Item (Join-Path $RT 'ext.prev.txt') -Force -ErrorAction SilentlyContinue
  Write-Host "EXTROLLEDBACK $pv"
  exit 0
}

Say '• Coliez AutoCut güncellemesi kontrol ediliyor...' '• Checking for a Coliez AutoCut update...'
$tmp = Join-Path $RT 'ext-tmp'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
function Done([int]$Code) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue; exit $Code }
$latest = ''
$vj = Join-Path $tmp 'version.json'
Remove-Item $vj -Force -ErrorAction SilentlyContinue
# önce GitHub API (her zaman güncel); olmazsa (saatlik sınır vb.) son sürümün version.json dosyası
$rel = Get-Json "https://api.github.com/repos/$Repo/releases/latest"
if ($rel) { $latest = ([string]$rel.tag_name) -replace '^v', '' }
if ($latest -notmatch '^\d+(\.\d+){1,3}$' -and (Get-Url @("$Base/version.json") $vj 10)) {
  try { $latest = [string](Get-Content $vj -Raw -Encoding UTF8 | ConvertFrom-Json).version } catch { }
}
if ($latest -notmatch '^\d+(\.\d+){1,3}$') {
  Say '  Güncelleme sunucusuna ulaşılamadı, şimdiki sürüm kullanılmaya devam ediyor.' '  Could not reach the update server; keeping the current version.'
  Write-Host "EXTCURRENT $cur"; Done 0
}
if ($CheckOnly) { Write-Host "LATEST $latest"; Done 0 }
if ((ConvertTo-Ver $latest) -le (ConvertTo-Ver $cur)) {
  Say "  ✔ güncel ($cur)" "  ✔ up to date ($cur)"; Write-Host "EXTCURRENT $cur"; Done 0
}
$bad = @()
if (Test-Path (Join-Path $RT 'bad.json')) {
  try { $bad = @((Get-Content (Join-Path $RT 'bad.json') -Raw -Encoding UTF8 | ConvertFrom-Json).ext) } catch { }
}
if ($bad -contains $latest) {
  Say "  $latest sürümü bu bilgisayarda sorun çıkarmıştı, atlandı." "  Version $latest had problems on this PC and is skipped."
  Write-Host "EXTCURRENT $cur"; Done 0
}

Say "  Yeni sürüm: $cur → $latest, indiriliyor..." "  New version: $cur → $latest, downloading..."
$zip = Join-Path $tmp 'update.zip'
$new = Join-Path $tmp 'new'
if (-not (Get-Url @("https://github.com/$Repo/releases/download/v$latest/ColiezAutoCut-update.zip", "$Base/ColiezAutoCut-update.zip") $zip)) {
  Say '  ⚠ İndirilemedi, şimdiki sürüm kullanılmaya devam ediyor.' '  ⚠ Download failed; keeping the current version.'; Done 1
}
try {
  Expand-Zip $zip $new
  $root = Get-ChildItem $new -Recurse -Filter 'manifest.xml' | Where-Object { $_.Directory.Name -eq 'CSXS' } | Select-Object -First 1
  if (-not $root) { throw 'manifest yok' }
  $src = $root.Directory.Parent.FullName
  $nv = Get-ExtVersion $src
  foreach ($f in @('index.html', 'js\main.js', 'jsx\host.jsx', 'scripts\setup-runtime.ps1', 'scripts\update-extension.ps1')) {
    if (-not (Test-Path (Join-Path $src $f))) { throw "eksik dosya: $f" }
  }
  if ((ConvertTo-Ver $nv) -le (ConvertTo-Ver $cur)) { throw "paket sürümü beklenenden eski ($nv)" }

  # şimdiki sürümü yedekle (büyük ffmpeg ve modeller hariç), sonra yenisini üstüne kopyala
  $bak = Join-Path $RT "ext-backup\$cur"
  Remove-Item $bak -Recurse -Force -ErrorAction SilentlyContinue
  if (-not (Copy-Tree $ExtDir $bak @('whisper', 'bin', 'tests'))) { throw 'yedek alınamadı' }
  Write-Ptr 'ext.prev.txt' "$cur|$bak"
  if (-not (Copy-Tree $src $ExtDir @())) {
    Copy-Tree $bak $ExtDir @() | Out-Null
    throw 'yeni sürüm kopyalanamadı, eskisi geri yüklendi'
  }
  Get-ChildItem $ExtDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
  # daha eski yedekleri temizle (sadece bir önceki sürüm saklanır)
  Get-ChildItem (Join-Path $RT 'ext-backup') -Directory | Where-Object { $_.FullName -ne $bak } | ForEach-Object {
    Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
  }
  Say "  ✔ Coliez AutoCut $cur → $nv" "  ✔ Coliez AutoCut $cur → $nv"
  Write-Host "EXTUPDATED $cur $nv"
  exit 0
} catch {
  Say "  ⚠ Güncelleme kurulamadı: $($_.Exception.Message)" "  ⚠ Update could not be installed: $($_.Exception.Message)"
  exit 1
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
