# Coliez Studio - ses, hikâye ve yapay zeka bileşenleri kurulumu (Windows, PowerShell 5.1+)
#
#   -Check    : yalnızca planı yazar (ekran kartı, indirme boyutu, gereken disk), hiçbir şey kurmaz
#   -Backend  : auto (varsayılan) | rocm | cuda (CUDA 13) | cuda126 (CUDA 12.6) | cpu
#   -SkipAi   : ses/hikâye yapay zekâsını kurmaz (zayıf bilgisayar); kesim, altyazı, Shorts etkilenmez
#   -Panel    : panelden / kurulum programından çağrıldığında ilerleme çubuklarını kapatır
#
# Ne kurar (%LOCALAPPDATA%\ColiezAutoCut\runtime):
#   ai-env\            ses klonu, ses ayırma, konuşmacı tanıma (Python 3.12 + sabit sürüm paketler)
#   llm\bin | llm\cpu  hikâye modeli sunucusu (llama.cpp Vulkan: AMD, NVIDIA, Intel kartlarda çalışır; yoksa işlemci)
#   llm\models\        Gemma 4 12B (hikâye, kapak yazısı, açıklama)
#   models\            Kızagan TTS (VoxCPM2), ECAPA konuşmacı modeli, Demucs ses ayırma
#   node\, tools\      taşınabilir Node.js ve yt-dlp (kanaldan ses indirme)
#
# Kurallar: her dosya scripts\ai\manifest.json'daki SHA256 ile doğrulanır; kaynak çalışmazsa sıradaki kaynak
# (en son: Coliez Studio'nun kendi GitHub yedeği) denenir; büyük dosyalar kaldığı yerden devam eder;
# ekran kartı kurulumdan sonra gerçekten denenir, çalışmazsa işlemci sürümüne geçilir.
# Tekrar çalıştırmak güvenlidir: yalnızca eksik ya da bozuk olan tamamlanır.
param(
  [switch]$Check,
  [ValidateSet('auto', 'rocm', 'cuda', 'cuda126', 'cpu')] [string]$Backend = 'auto',
  [switch]$SkipAi,
  [string]$Lang = '',
  [switch]$Panel
)
. (Join-Path $PSScriptRoot 'common.ps1')
$Problems = New-Object System.Collections.ArrayList
$Man = Get-Content (Join-Path $PSScriptRoot 'ai\manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$Req = Join-Path $PSScriptRoot 'ai\requirements.txt'
$Env = Join-Path $RT 'ai-env'
$EnvPy = Join-Path $Env 'Scripts\python.exe'
$GB = 1073741824
function Step([int]$n, [int]$of, [string]$tr, [string]$en) { Write-Host "ADIM $n/$of"; Say "• $tr" "• $en" }
# kurulum programi icin ilerleme: "ILERLEME <biten bayt> <toplam bayt> <su an yapilan is>"
$script:Done = [int64]0; $script:Tot = [int64]1; $script:LastProg = [datetime]::MinValue; $script:Shown = [int64]0
function Prog([int64]$Cur, [string]$Label, [switch]$Force) {
  if (-not $Force -and ((Get-Date) - $script:LastProg).TotalMilliseconds -lt 500) { return }
  $script:LastProg = Get-Date
  # yazilan deger asla geri gitmez (yeniden deneme, kaynak degisimi, yeniden hesap olsa da)
  $v = [math]::Min($script:Done + $Cur, $script:Tot)
  if ($v -lt $script:Shown) { $v = $script:Shown }
  $script:Shown = $v
  Write-Host ("ILERLEME {0} {1} {2}" -f $v, $script:Tot, $Label)
}

# ---------------------------------------------------------------- ekran kartı
# AMD kart adından ROCm mimarisi (repo.amd.com/rocm/whl-multi-arch üzerindeki amd-torch-device-gfxXXXX paketleri)
$AmdMap = @(
  @('RX\s*90[7-9]0', 'gfx1201'), @('RX\s*90[56]0', 'gfx1200'),   # RX 9070/9070 XT/GRE = Navi 48 (gfx1201), RX 9060/9060 XT = Navi 44 (gfx1200)
  @('RX\s*79[0-9]0', 'gfx1100'), @('RX\s*7[78][0-9]0(?!\s*S)', 'gfx1101'), @('RX\s*7[67][0-9]0', 'gfx1102'),
  @('Radeon(?:\s|\(TM\)|™|®)*(8060S|8050S|8040S)', 'gfx1151'), @('Radeon(?:\s|\(TM\)|™|®)*(890M|880M)', 'gfx1150'),
  @('Radeon(?:\s|\(TM\)|™|®)*(780M|760M|740M)', 'gfx1103'),
  @('RX\s*69[0-9]0|RX\s*68[0-9]0', 'gfx1030'), @('RX\s*67[0-9]0', 'gfx1031'), @('RX\s*66[0-9]0', 'gfx1032'), @('RX\s*6[45][0-9]0', 'gfx1034'),
  @('RX\s*57[0-9]0|RX\s*56[0-9]0', 'gfx1010'), @('RX\s*55[0-9]0', 'gfx1012')
)
function Get-VramGB([string]$Name) {
  # WMI AdapterRAM 4 GB'ta takılır; sürücü kaydındaki 64 bit değer doğrusu
  try {
    $base = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
    foreach ($k in @(Get-ChildItem $base -ErrorAction SilentlyContinue)) {
      $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
      if ($p -and $p.DriverDesc -eq $Name -and $p.'HardwareInformation.qwMemorySize') {
        return [math]::Round([double]$p.'HardwareInformation.qwMemorySize' / $GB, 1)
      }
    }
  } catch { }
  return 0
}
function ConvertTo-Num([string]$s) {
  $d = 0.0
  if ([double]::TryParse(($s -replace '[^0-9.]', ''), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d)) { return $d }
  return 0.0
}
# NVIDIA sürücüsünün kendi aracı: sürücü sürümü, compute capability (CUDA nesli) ve bellek
function Get-NvSmi {
  $exe = Join-Path $env:WINDIR 'System32\nvidia-smi.exe'
  if (-not (Test-Path $exe)) { $exe = Join-Path $env:ProgramFiles 'NVIDIA Corporation\NVSMI\nvidia-smi.exe' }
  if (-not (Test-Path $exe)) { return @() }
  $rows = @()
  # eski sürücüler compute_cap alanını tanımaz: o zaman onsuz tekrar sorulur
  foreach ($q in @('name,driver_version,compute_cap,memory.total', 'name,driver_version,memory.total')) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $out = @(& $exe "--query-gpu=$q" '--format=csv,noheader,nounits' 2>$null); $code = $LASTEXITCODE } catch { $out = @(); $code = 1 } finally { $ErrorActionPreference = $old }
    if ($code -ne 0) { continue }
    foreach ($l in $out) {
      $c = @("$l" -split ',\s*')
      if ($c.Count -lt 3) { continue }
      $r = @{ name = $c[0].Trim(); driver = (ConvertTo-Num $c[1]); cc = 0.0; mem = 0.0 }
      if ($c.Count -ge 4) { $r.cc = ConvertTo-Num $c[2]; $r.mem = ConvertTo-Num $c[3] } else { $r.mem = ConvertTo-Num $c[2] }
      $rows += $r
    }
    if ($rows.Count) { break }
  }
  return $rows
}
# nvidia-smi compute capability vermezse karttan tahmin (yalnızca CUDA paketi seçimi için)
function Get-NvCcGuess([string]$n) {
  if ($n -match 'RTX\s*50\d\d|Blackwell') { return 12.0 }
  if ($n -match 'RTX\s*40\d\d|Ada') { return 8.9 }
  if ($n -match 'RTX\s*30\d\d|RTX\s*A\d{4}') { return 8.6 }
  if ($n -match 'RTX\s*20\d\d|GTX\s*16\d\d|TITAN\s*RTX|Quadro\s*RTX') { return 7.5 }
  if ($n -match 'GTX\s*10\d\d|GT\s*10\d0|TITAN\s*Xp?|Quadro\s*P\d') { return 6.1 }
  if ($n -match 'GTX\s*9\d\d|GTX\s*75\d|Quadro\s*M\d') { return 5.0 }
  if ($n -match 'GTX\s*[4-8]\d\d\b|GT\s*[1-7]\d\d\b') { return 3.0 }
  return 0.0
}
function Get-RamGB {
  try { return [math]::Round([double](Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).TotalPhysicalMemory / $GB, 1) } catch { return 0 }
}
function Get-Gpu {
  $cards = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object { $_.Name })
  $smi = $null
  $best = $null
  foreach ($c in $cards) {
    $n = $c.Name; $g = [ordered]@{ name = $n; vendor = 'other'; gfx = ''; vram = (Get-VramGB $n); driver = 0.0; cc = 0.0; drv = [string]$c.DriverVersion }
    if ($n -match 'NVIDIA') {
      $g.vendor = 'nvidia'
      if ($null -eq $smi) { $smi = @(Get-NvSmi) }
      $row = @($smi | Where-Object { $n -like "*$($_.name)*" -or $_.name -like "*$($n -replace '^NVIDIA\s*', '')*" } | Select-Object -First 1)
      if (-not $row.Count -and $smi.Count) { $row = @($smi[0]) }
      if ($row.Count) {
        $g.driver = $row[0].driver; $g.cc = $row[0].cc
        if (-not $g.vram -and $row[0].mem) { $g.vram = [math]::Round($row[0].mem / 1024, 1) }   # kayıtta bellek yoksa nvidia-smi (MiB)
      }
      if (-not $g.cc) { $g.cc = Get-NvCcGuess $n }
    }
    elseif ($n -match 'AMD|Radeon') {
      $g.vendor = 'amd'
      foreach ($m in $AmdMap) { if ($n -match $m[0]) { $g.gfx = $m[1]; break } }
    }
    $score = @{ nvidia = 3; amd = $(if ($g.gfx) { 2 } else { 1 }); other = 0 }[$g.vendor] * 100 + $g.vram
    if (-not $best -or $score -gt $best.score) { $g.score = $score; $best = $g }
  }
  if (-not $best) { $best = [ordered]@{ name = '?'; vendor = 'other'; gfx = ''; vram = 0; driver = 0.0; cc = 0.0; score = 0 } }
  return $best
}
# plan ve kurulum ekranında gösterilecek not (Türkçe, İngilizce)
$script:Note = @('', '')
function Set-Note([string]$tr, [string]$en) { $script:Note = @($tr, $en) }
# NVIDIA: CUDA 13 (cu130) sürücü >= 580 ve compute capability >= 7.5 (RTX 20 ve sonrası) ister; Maxwell/Pascal/Volta
# desteği CUDA 13'te kaldırıldı. Eski kartlar ya da eski sürücü için CUDA 12.6 (cu126: sürücü >= 528, compute 5.0-9.0).
# RTX 50 (compute 12.0) yalnızca CUDA 13 paketinde var. Desteklenmeyen durumda CUDA hiç denenmez (iki kez indirme olmaz).
function Select-Nvidia($g) {
  $d = [double]$g.driver; $cc = [double]$g.cc
  if ($cc -gt 0 -and $cc -lt 5.0) {
    Set-Note 'Bu NVIDIA kartı CUDA için çok eski; ses işleri işlemcide çalışacak.' 'This NVIDIA card is too old for CUDA; voice tasks will run on the CPU.'
    return 'cpu'
  }
  if ($d -ge 580 -and ($cc -ge 7.5 -or $cc -eq 0)) { return 'cuda' }
  if ($d -eq 0 -and $cc -ge 10) { return 'cuda' }   # sürücü sürümü okunamadı: yeni kartta CUDA 13 denenir (olmazsa işlemci)
  if ($cc -ge 10) {
    Set-Note "NVIDIA sürücüsü eski ($d): bu kart için 580 veya üstü gerekli. Sürücüyü güncelleyip kurulumu tekrar çalıştırırsan ekran kartı kullanılır; şimdilik işlemci." "The NVIDIA driver is old ($d): this card needs 580 or newer. Update the driver and run the setup again to use the graphics card; the CPU is used for now."
    return 'cpu'
  }
  if ($d -eq 0 -or $d -ge 528) { return 'cuda126' }
  Set-Note "NVIDIA sürücüsü çok eski ($d): 528 veya üstüne güncellersen ekran kartı kullanılır; şimdilik işlemci." "The NVIDIA driver is very old ($d): update to 528 or newer to use the graphics card; the CPU is used for now."
  return 'cpu'
}
function Select-Backend($g) {
  if ($Backend -ne 'auto') { return $Backend }
  if ($g.vendor -eq 'nvidia') { return (Select-Nvidia $g) }
  if ($g.vendor -eq 'amd' -and $g.gfx) { return 'rocm' }
  if ($g.vendor -eq 'amd' -and -not $script:Note[0]) {
    Set-Note "Bu AMD kartı ($($g.name)) ses yapay zekâsının ekran kartı sürümünde tanınmadı; ses işleri işlemcide çalışır (daha yavaş). Hikâye modeli yine ekran kartını kullanır." "This AMD card ($($g.name)) is not recognized by the graphics card build of the voice AI; voice tasks run on the CPU (slower). The story model still uses the graphics card."
  }
  return 'cpu'
}

# ---------------------------------------------------------------- dosyalar
# Hızlı SHA256: tek okuma, 1 MB tampon, Windows'un yerel (CNG) uygulaması. Birden çok parça verilirse sırayla okur;
# $OutFile verilirse parçaları aynı geçişte o dosyada birleştirir (birleştirme + doğrulama tek okuma).
function New-Sha { try { return New-Object Security.Cryptography.SHA256Cng } catch { return New-Object Security.Cryptography.SHA256CryptoServiceProvider } }
function Get-Sha([string[]]$Paths, [string]$OutFile = '') {
  $sha = New-Sha; $buf = New-Object byte[] (1MB); $out = $null
  try {
    if ($OutFile) { $out = New-Object IO.FileStream($OutFile, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 1MB) }
    foreach ($p in $Paths) {
      $in = New-Object IO.FileStream($p, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read, 1MB, [IO.FileOptions]::SequentialScan)
      try {
        while (($n = $in.Read($buf, 0, $buf.Length)) -gt 0) {
          [void]$sha.TransformBlock($buf, 0, $n, $null, 0)
          if ($out) { $out.Write($buf, 0, $n) }
        }
      } finally { $in.Dispose() }
    }
    [void]$sha.TransformFinalBlock($buf, 0, 0)
    return ([BitConverter]::ToString($sha.Hash) -replace '-', '')
  } finally { if ($out) { $out.Dispose() }; $sha.Dispose() }
}
function Get-Len([string]$Path) { $i = New-Object IO.FileInfo $Path; if ($i.Exists) { return [int64]$i.Length } return [int64]0 }

# .ok işareti: "<sha256>|<boyut>|<değişme zamanı>" (dosya sonradan değişirse işaret geçersiz olur)
function Get-OkStamp([string]$Dest, [string]$Sha) { $i = New-Object IO.FileInfo $Dest; return "$($Sha.ToLower())|$($i.Length)|$($i.LastWriteTimeUtc.Ticks)" }
function Set-OkMarker([string]$Dest, [string]$Sha) { Set-Content "$Dest.ok" (Get-OkStamp $Dest $Sha) -Encoding ASCII }
# çalıştırılabilir dosya / DLL taşıyan arşiv: işarete güvenilmez, her seferinde SHA256 yeniden hesaplanır
function Test-Executable($f) { return ($f.kind -like 'zip:*' -or $f.dest -match '\.(exe|dll|zip|msi|ps1)$') }
# İndirilmiş ve doğrulanmış mı
function Test-Downloaded($f) {
  $dest = Join-Path $RT $f.dest
  if ((Get-Len $dest) -ne [int64]$f.size) { return $false }
  $okf = "$dest.ok"
  if (-not (Test-Executable $f) -and (Test-Path $okf) -and ((Get-Content $okf -Raw).Trim() -eq (Get-OkStamp $dest $f.sha256))) { return $true }
  # program/arşiv ya da işareti eski/uyuşmayan dosya: doğrula, işaretle
  if ((Get-Sha @($dest)) -eq $f.sha256.ToUpper()) { Set-OkMarker $dest $f.sha256; return $true }
  # daha önce doğrulanmış dosya sonradan değişmiş: çoğunlukla antivirüs dosyayı değiştirdi/temizledi
  if (Test-Path $okf) { Say-AvHint (Split-Path $f.dest -Leaf) }
  return $false
}
# zip'ler açıldıktan sonra klasöre bir işaret yazılır: yarıda kalmış bir açma "kurulu" sayılmaz
function Get-ZipDir($f) { return (Join-Path $RT ($f.kind.Substring(4))) }
function Test-Ok($f) {
  if (-not (Test-Downloaded $f)) { return $false }
  if ($f.kind -like 'zip:*') { return (Test-Path (Join-Path (Get-ZipDir $f) '.kurulum-tamam')) }
  return $true
}

# ---------------------------------------------------------------- paralel, kaldığı yerden devam eden indirme
# Her dosya parçalara bölünür: tek adresli kaynakta büyük dosya HTTP aralıklarıyla (Range) en fazla $MaxPieces parçaya;
# Coliez Studio'nun GitHub yedeğinde 2 GB'tan büyükler zaten .partN dosyaları halinde durur. Aynı anda en fazla
# $MaxConn bağlantı açılır (birkaç dosya birden ya da bir dosyanın parçaları). Parça dosyaları diskte kalır: kopan
# indirme bir sonraki denemede, kurulum yeniden çalıştırılınca bile, kaldığı bayttan devam eder. Her deneme önce
# <parça>.tmp'ye iner, sonra parçanın sonuna eklenir. Adres başına $Backoff kadar bekleyerek tekrar denenir, sonra
# manifest'teki sıradaki adrese geçilir. curl'ün yalnızca eski Windows 10 sürümünde de olan seçenekleri kullanılır.
$MaxConn = 6; $MaxPieces = 4; $SplitMin = [int64]128MB
$Backoff = @(3, 8, 20, 45)
$NetCodes = @('5', '6', '7', '18', '28', '35', '52', '55', '56', '92')   # curl: çözümleme, bağlantı, zaman aşımı, kopma
$script:NetSaid = [datetime]::MinValue; $script:NetErrAt = [datetime]::MinValue

# Bir kaynaktaki parçalar: @{ Url; Path; Off; Len }. Parça adında kaynak sırası var (s0, s1...), böylece
# farklı kaynakların yarım parçaları karışmaz.
function Get-Sources($f) {
  $dest = Join-Path $RT $f.dest; $size = [int64]$f.size; $list = @(); $si = 0
  foreach ($u in @($f.urls)) {
    $pcs = @()
    if ($Man.mirror -and $u.StartsWith($Man.mirror) -and [int]$f.parts -gt 0) {
      # yedekteki .partN dosyaları (tools/ai_backup.py ile aynı bölme: tavan(boyut / parça))
      $n = [int]$f.parts; $per = [int64][math]::Floor(($size + $n - 1) / $n)
      for ($i = 1; $i -le $n; $i++) {
        $pcs += , @{ Url = "$u.part$i"; Path = "$dest.s$si.p$i"; Off = [int64]0; Len = [int64][math]::Min($per, $size - $per * ($i - 1)) }
      }
    } else {
      $n = 1
      if ($size -ge $SplitMin) { $n = [int][math]::Min($MaxPieces, [math]::Ceiling($size / [double]$SplitMin)) }
      $per = [int64][math]::Floor(($size + $n - 1) / $n)
      for ($i = 1; $i -le $n; $i++) {
        $off = $per * ($i - 1)
        $pcs += , @{ Url = $u; Path = "$dest.s$si.p$i"; Off = [int64]$off; Len = [int64][math]::Min($per, $size - $off) }
      }
    }
    $list += , $pcs; $si++
  }
  return , $list
}
function New-Pieces($src) {
  $r = @()
  foreach ($p in $src) {
    $r += , @{ Url = $p.Url; Path = $p.Path; Off = $p.Off; Len = $p.Len; Tries = 0; Next = [datetime]::MinValue; Proc = $null; Done = ((Get-Len $p.Path) -eq $p.Len) }
  }
  return , $r
}
function Start-Piece($pc) {
  $have = Get-Len $pc.Path
  $tmp = "$($pc.Path).tmp"
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  $from = $pc.Off + $have; $to = $pc.Off + $pc.Len - 1
  # --speed-limit/--speed-time: 60 sn boyunca ~2 KB/sn altında kalırsa takıldı say, yeniden dene (kaldığı yerden);
  # eşik düşük tutuldu ki çok yavaş ama ilerleyen bağlantı boşuna kesilmesin
  $a = "-L --fail -sS $(ConvertTo-ArgLine $CurlNet) --connect-timeout 20 --speed-limit 2000 --speed-time 60 -A `"$UA`" -r $from-$to -o `"$tmp`" `"$($pc.Url)`""
  try {
    $pc.Proc = Start-Process -FilePath $Curl.Source -ArgumentList $a -NoNewWindow -PassThru
    $null = $pc.Proc.Handle   # çıkış kodu sonradan okunabilsin
  } catch {
    # curl başlatılamadı (çoğunlukla antivirüs engeli): bundan sonra parçalar Windows indiricisiyle iner
    $pc.Proc = $null
    if (-not $script:CurlBlocked) {
      $script:CurlBlocked = $true
      Say '    curl çalıştırılamadı (antivirüs engelliyor olabilir), Windows indiricisiyle devam ediliyor' '    curl could not be started (an antivirus may be blocking it), continuing with the Windows downloader'
    }
  }
}
# Yedek indirici (curl engellenirse): bir parçayı .NET ile kaldığı yerden indirir; yalnızca https
function Save-PieceFallback($pc) {
  $have = Get-Len $pc.Path
  if ($have -ge $pc.Len) { return $true }
  $from = $pc.Off + $have
  try {
    $rq = [Net.HttpWebRequest]::Create($pc.Url)
    $rq.UserAgent = $UA; $rq.Timeout = 60000; $rq.ReadWriteTimeout = 120000
    $rq.AddRange([int64]$from, [int64]($pc.Off + $pc.Len - 1))
    $rs = $rq.GetResponse()
    try {
      if ($rs.ResponseUri.Scheme -ne 'https') { return $false }
      if ([int]$rs.StatusCode -ne 206 -and $from -gt 0) { return $false }   # sunucu aralık vermedi
      $in = $rs.GetResponseStream()
      $out = New-Object IO.FileStream($pc.Path, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None, 1MB)
      try {
        $buf = New-Object byte[] (1MB); $left = [int64]($pc.Len - $have)
        while ($left -gt 0) {
          $n = $in.Read($buf, 0, [int][math]::Min([int64]$buf.Length, $left))
          if ($n -le 0) { break }
          $out.Write($buf, 0, $n); $left -= $n
        }
      } finally { $out.Dispose() }
      return ($left -eq 0)
    } finally { $rs.Close() }
  } catch {
    Note-Net 'win'
    return $false
  }
}
# Bir denemenin sonucunu parçaya işler. Dönüş: 'ok' | 'range' (sunucu aralık desteklemiyor) | 'short' | curl çıkış kodu
function Complete-Piece($pc) {
  $pc.Proc.WaitForExit(); $code = "$($pc.Proc.ExitCode)"; $pc.Proc = $null
  $tmp = "$($pc.Path).tmp"; $add = Get-Len $tmp; $have = Get-Len $pc.Path
  $pc.Grew = $false
  if ($add -gt 0) {
    if ($have + $add -gt $pc.Len) { Remove-Item $tmp -Force -ErrorAction SilentlyContinue; return 'range' }
    if ($have -eq 0) { Move-Item $tmp $pc.Path -Force }   # ilk deneme: kopyalamadan yerine taşı
    else {
      $o = New-Object IO.FileStream($pc.Path, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None, 1MB)
      try { $i = [IO.File]::OpenRead($tmp); try { $i.CopyTo($o, 1MB) } finally { $i.Dispose() } } finally { $o.Dispose() }
    }
    $pc.Grew = ((Get-Len $pc.Path) -gt $have)   # bu deneme ilerleme sağladı
  }
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  if ((Get-Len $pc.Path) -eq $pc.Len) { return 'ok' }
  if ($code -eq '0') { return 'short' }
  return $code
}
function Stop-Pieces($j) {
  foreach ($pc in $j.Pieces) {
    if ($pc.Proc) { try { $pc.Proc.Kill() } catch { }; [void](Complete-Piece $pc) }
  }
}
function Remove-Pieces($j, [int]$Si = -1) {
  # $Si verilirse yalnızca o kaynağın parçaları, verilmezse dosyanın bütün yarım parçaları silinir
  $dest = Join-Path $RT $j.F.dest
  $pat = $(if ($Si -ge 0) { "$(Split-Path $dest -Leaf).s$Si.p*" } else { "$(Split-Path $dest -Leaf).s*.p*" })
  Get-ChildItem (Split-Path $dest) -Filter $pat -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
}
function Note-Net([string]$Code) {
  $script:NetErrAt = Get-Date
  if (((Get-Date) - $script:NetSaid).TotalSeconds -lt 60) { return }
  $script:NetSaid = Get-Date
  Say "  İnternet bağlantısı koptu ya da çok yavaş (curl $Code); indirme kaldığı yerden devam etmek için yeniden deneniyor..." "  The internet connection dropped or is very slow (curl $Code); retrying to continue where it left off..."
}
# Kaynağı bırak, sıradakine geç. Ağ kopması yüzünden bırakılan kaynağın parçaları saklanır (sonra devam edilir);
# bozuk/yanlış veri veren kaynağınki silinir.
function Switch-Source($j, [string]$Why, [bool]$Keep) {
  Stop-Pieces $j
  if (-not $Keep) { Remove-Pieces $j $j.Si }
  Say "    kaynak olmadı ($Why): $($j.F.urls[$j.Si])" "    source failed ($Why): $($j.F.urls[$j.Si])"
  $j.Si++
  if ($j.Si -ge $j.Srcs.Count) { $j.State = 'fail'; return }
  $j.Pieces = New-Pieces $j.Srcs[$j.Si]
}
# Tamamlanan dosyayı doğrula: tek parça yerinde okunur ve yerine taşınır; çok parça tek geçişte birleştirilip doğrulanır.
function Complete-File($j) {
  $f = $j.F; $dest = Join-Path $RT $f.dest; $leaf = Split-Path $f.dest -Leaf
  Prog ($script:Shown - $script:Done) "Doğrulanıyor: $leaf" -Force   # yalnızca yazı değişir, yüzde yerinde kalır
  $paths = @($j.Pieces | ForEach-Object { $_.Path })
  $want = $f.sha256.ToUpper()
  if ($paths.Count -eq 1) {
    $ok = (Get-Sha $paths) -eq $want
    if ($ok) { Move-Item $paths[0] $dest -Force }
  } else {
    $part = "$dest.part"
    $ok = (Get-Sha $paths $part) -eq $want
    if ($ok) { Move-Item $part $dest -Force } else { Remove-Item $part -Force -ErrorAction SilentlyContinue }
  }
  if ($ok) {
    Set-OkMarker $dest $f.sha256
    Remove-Pieces $j
    $j.State = 'ok'
    return
  }
  Say "    doğrulama tutmadı (SHA256), sıradaki kaynak deneniyor" "    checksum mismatch (SHA256), trying the next source"
  $script:HashFails++
  if ($script:HashFails -ge 2) { Say-AvHint $leaf }
  Remove-Pieces $j $j.Si
  $j.Pieces = @()
  Switch-Source $j 'SHA256' $true
}
# Dosyaları paralel indirir ve doğrular. Dönüş: id -> $true/$false
function Get-Files($Files) {
  $jobs = @(); $base = [int64]0
  foreach ($f in @($Files)) {
    New-Item -ItemType Directory -Force -Path (Split-Path (Join-Path $RT $f.dest)) | Out-Null
    $srcs = Get-Sources $f
    $mb = [math]::Round([double]$f.size / 1MB)
    $jobs += , @{ F = $f; Srcs = $srcs; Si = 0; Pieces = (New-Pieces $srcs[0]); State = 'run'; Base = $base
                  Label = "İndiriliyor: $(Split-Path $f.dest -Leaf) ($mb MB)" }
    $base += [int64]$f.size
    Say "  $($f.id) ($mb MB)" "  $($f.id) ($mb MB)"
  }
  $start = $script:Done; $okBytes = [int64]0
  while ($true) {
    $active = @($jobs | Where-Object { $_.State -eq 'run' })
    if ($active.Count -eq 0) { break }
    # 1) biten denemeleri işle
    foreach ($j in $active) {
      foreach ($pc in @($j.Pieces)) {
        if (-not $pc.Proc -or -not $pc.Proc.HasExited) { continue }
        $r = Complete-Piece $pc
        if ($r -eq 'ok') { $pc.Done = $true; continue }
        if ($r -eq 'range') { Switch-Source $j 'sunucu parça indirmeyi desteklemiyor' $false; break }
        $net = $NetCodes -contains $r
        if ($net) { Note-Net $r }
        if ($pc.Grew) { $pc.Tries = 0 }   # ilerleyen ama kopan bağlantı: deneme hakkı baştan (yavaş internette boşa geçiş olmasın)
        $pc.Tries++
        # HTTP hatası (404 vb., curl 22) kalıcıdır: bir kez daha dene, sonra hemen sıradaki adrese geç
        if ($pc.Tries -gt $Backoff.Count -or ($r -eq '22' -and $pc.Tries -ge 2)) { Switch-Source $j "curl $r" $net; break }
        $pc.Next = (Get-Date).AddSeconds($Backoff[$pc.Tries - 1])
      }
    }
    # 2) bütün parçaları inen dosyaları doğrula
    foreach ($j in $active) {
      if ($j.State -ne 'run' -or $j.Pieces.Count -eq 0) { continue }
      if (@($j.Pieces | Where-Object { -not $_.Done }).Count -gt 0) { continue }
      $script:Done = $start
      Complete-File $j
      if ($j.State -eq 'ok') { $okBytes += [int64]$j.F.size }
    }
    # 3) boş bağlantılara yeni parça başlat (manifest sırasıyla)
    $running = 0
    foreach ($j in $jobs) { foreach ($pc in $j.Pieces) { if ($pc.Proc) { $running++ } } }
    $now = Get-Date
    foreach ($j in $jobs) {
      if ($j.State -ne 'run') { continue }
      foreach ($pc in $j.Pieces) {
        if ($running -ge $MaxConn) { break }
        if ($pc.Done -or $pc.Proc -or $pc.Next -gt $now) { continue }
        if ($script:CurlBlocked) {
          if (Save-PieceFallback $pc) { $pc.Done = $true } else { $pc.Tries++; $pc.Next = (Get-Date).AddSeconds(10) }
          if ($pc.Tries -gt $Backoff.Count) { Switch-Source $j 'Windows indirici' $true; break }
          continue
        }
        Start-Piece $pc; $running++
      }
    }
    # 4) ilerleme: tamamlananlar + inmekte olan parçaların diskteki boyutu
    $live = [int64]0; $label = $null
    foreach ($j in $jobs) {
      if ($j.State -ne 'run') { continue }
      foreach ($pc in $j.Pieces) {
        $live += Get-Len $pc.Path
        if ($pc.Proc) { $live += Get-Len "$($pc.Path).tmp"; if (-not $label) { $label = $j.Label } }
      }
    }
    if (-not $label) { $first = @($jobs | Where-Object { $_.State -eq 'run' } | Select-Object -First 1); if ($first.Count) { $label = $first[0].Label } }
    if ($label -and ((Get-Date) - $script:NetErrAt).TotalSeconds -lt 15) { $label = $label -replace '^İndiriliyor', 'Bağlantı bekleniyor' }
    $script:Done = $start
    if ($label) { Prog ($okBytes + $live) $label }
    Start-Sleep -Milliseconds 400
  }
  $script:Done = $start
  $res = @{}; $netFail = $false
  foreach ($j in $jobs) { $res[$j.F.id] = ($j.State -eq 'ok'); if ($j.State -ne 'ok' -and $script:NetErrAt -gt [datetime]::MinValue) { $netFail = $true } }
  if ($netFail) {
    Say '  İnternet bağlantısı yok gibi görünüyor. İnen kısımlar saklandı; bağlantı gelince kurulumu tekrar çalıştır, kaldığı yerden devam eder.' '  The internet connection seems to be down. Downloaded parts are kept; run the setup again when you are online and it will continue where it left off.'
    Say-NetHint
  }
  Stop-IfDiskFull
  return $res
}
# tek dosya (eski çağıranlar için)
function Get-Verified($f) { return [bool]((Get-Files @($f))[$f.id]) }
# Ekran kartı belleğine göre dosya seçimi: 'vram_min' / 'vram_max' (GB) yazan dosyalar yalnızca o aralıkta kurulur
# (ör. hikâye modeli: 12 GB+ kartta büyük ve en kaliteli sürüm, daha küçük kartta Premiere ile birlikte sığan hızlı sürüm).
function Use-File($f) {
  $v = [double]$script:Vram
  if ($f.PSObject.Properties['vram_min'] -and $v -lt [double]$f.vram_min) { return $false }
  if ($f.PSObject.Properties['vram_max'] -and $v -ge [double]$f.vram_max) { return $false }  # vram_max haric (sinir tek: 12)
  return $true
}
# Disk doldu (indirme/açma yazamadı): kurulum anlamlı bir "yer yetmiyor" sonucuyla durur (çıkış 3)
function Stop-IfDiskFull([double]$MinGb = 0.3) {
  $free = Get-FreeBytes $RT
  if ($free -lt 0) { return }   # ağ klasörü vb.: boş yer ölçülemiyor
  if ($free -lt $MinGb * $GB) {
    Say "YER YETMİYOR: $((Get-Item $RT).PSDrive.Name): sürücüsü doldu. Yer açıp kurulumu tekrar çalıştır; inmiş dosyalar saklanır." "NOT ENOUGH SPACE: drive $((Get-Item $RT).PSDrive.Name): is full. Free up space and run the setup again; finished downloads are kept."
    exit 3
  }
}
function Install-Files([string[]]$Groups) {
  $ok = $true
  $all = @($Man.files | Where-Object { ($Groups -contains $_.group) -and (Use-File $_) -and -not (Test-Ok $_) })
  # indirilmiş ama açılmamış zip'ler yeniden inmez, yalnızca açılır
  $dl = @($all | Where-Object { -not (Test-Downloaded $_) })
  $res = @{}
  if ($dl.Count -gt 0) { $res = Get-Files $dl }
  foreach ($f in $all) {
    if ($res.ContainsKey($f.id) -and -not $res[$f.id]) { $ok = $false; [void]$Problems.Add($f.id); continue }
    if ($f.kind -like 'zip:*') {
      $to = Get-ZipDir $f
      try {
        Prog 0 "Kuruluyor: $(Split-Path $f.dest -Leaf)" -Force
        Expand-Zip (Join-Path $RT $f.dest) $to
        # zip tek klasörle geldiyse (node-v24...\) içeriği bir üst seviyeye al
        $kids = @(Get-ChildItem $to)
        if ($kids.Count -eq 1 -and $kids[0].PSIsContainer) {
          Get-ChildItem $kids[0].FullName -Force | Move-Item -Destination $to -Force
          Remove-Item $kids[0].FullName -Recurse -Force
        }
        Set-Content (Join-Path $to '.kurulum-tamam') $f.sha256 -Encoding ASCII
      } catch {
        # zip doğrulanmış durur: bir sonraki çalıştırmada yeniden inmeden tekrar açılır
        Say "    açılamadı: $($_.Exception.Message)" "    could not unpack: $($_.Exception.Message)"
        Stop-IfDiskFull 1
        $ok = $false; [void]$Problems.Add($f.id)
      }
    }
  }
  # indirilenlerin hepsi (başarısız olsa da) ilerlemede sayılır
  foreach ($f in $dl) { $script:Done += [int64]$f.size }
  return $ok
}

# ---------------------------------------------------------------- Python ortamı
$AiTest = @"
import torch, torchaudio, voxcpm, speechbrain, audio_separator, soundfile, PIL
dev = 'cpu'
if torch.cuda.is_available():
    x = torch.randn(512, 512, device='cuda'); float((x @ x).sum()); dev = 'gpu:' + torch.cuda.get_device_name(0)
print('AIOK', torch.__version__, dev)
"@
function Test-Ai {
  if (-not (Test-Path $EnvPy)) { return '' }
  $f = Join-Path $RT 'ai-test.py'
  [IO.File]::WriteAllText($f, $AiTest, (New-Object Text.UTF8Encoding $false))
  # süre sınırı: donan ekran kartı sürücüsü kurulumu sonsuza dek bekletmesin (süre dolması = ekran kartı olmadı)
  $code = Run $EnvPy @('-I', $f) -TimeoutMs 240000
  if ($script:TimedOut) { Say '  ⚠ deneme 4 dakikada bitmedi (ekran kartı sürücüsü yanıt vermiyor)' '  ⚠ the test did not finish in 4 minutes (the graphics driver is not responding)' }
  Remove-Item $f -Force -ErrorAction SilentlyContinue
  $line = ($script:Out -split "`n" | Where-Object { $_ -like 'AIOK*' } | Select-Object -Last 1)
  if ($code -eq 0 -and $line) { return $line }
  return ''
}
# Ses ortami paketleri: kart turune gore kilitli liste (ai\locks\<tur>.txt, her paket tam surum).
# Once GitHub yedeginden (ai\wheels.json, SHA256) indirip internetsiz kurar; olmazsa resmi kaynaklar.
function Get-LockName([string]$Kind, [string]$Gfx) { if ($Kind -eq 'rocm') { return "rocm-$Gfx" } return $Kind }
function Get-WheelBackup([string]$Lock, [string]$Dir) {
  $wj = Join-Path $PSScriptRoot 'ai\wheels.json'
  if (-not (Test-Path $wj)) { return $false }
  $W = Get-Content $wj -Raw -Encoding UTF8 | ConvertFrom-Json
  $names = @($W.locks.$Lock)
  if ($names.Count -eq 0) { Say "    bu paket takımı ($Lock) için GitHub yedeği yok" "    there is no GitHub backup for this package set ($Lock)"; return $false }
  New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  $todo = @()
  foreach ($f in @($W.files | Where-Object { $names -contains $_.file })) {
    $one = [pscustomobject]@{ id = $f.file; dest = ('downloads\wheels\' + $f.file); size = $f.size; sha256 = $f.sha256; parts = $f.parts; urls = @($W.mirror + $f.asset) }
    if (-not (Test-Downloaded $one)) { $todo += $one }
  }
  if ($todo.Count -eq 0) { return $true }
  # hepsi birlikte (paralel) iner ve SHA256 ile doğrulanır
  $res = Get-Files $todo
  foreach ($one in $todo) { if (-not $res[$one.id]) { return $false } }
  return $true
}
# Kilit dosyası her paketi tam sürüm + SHA256 ile verir; __WHEELS__ eklentiyle gelen tekerlek klasörüne çevrilir
# (VoxCPM'in sabit sürümü oradan, SHA256'sı yine kilitte). Kurulum --require-hashes: tek bir paket bile uyuşmazsa durur.
function New-HashedLock([string]$Lock) {
  $w = ([Uri](Join-Path $PSScriptRoot 'ai\wheels')).AbsoluteUri.TrimEnd('/')
  $tmp = Join-Path $RT ('lock-' + [guid]::NewGuid().ToString('N') + '.txt')
  [IO.File]::WriteAllText($tmp, ((Get-Content $Lock -Raw -Encoding UTF8) -replace 'file:///__WHEELS__', $w), (New-Object Text.UTF8Encoding $false))
  return $tmp
}
# uv'nin son satırları kayda yazılır (sebep sonradan görülebilsin)
function Write-UvReason {
  $why = (@($script:Out -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ }) | Select-Object -Last 6) -join ' '
  if ($why.Length -gt 400) { $why = $why.Substring(0, 400) }
  if ($why) { Write-Host "    [uv] $why" }
}
function Install-Torch([string]$Uv, [string]$Kind, [string]$Gfx) {
  $t = $Man.torch.$Kind
  $src = Join-Path $PSScriptRoot ("ai\locks\" + (Get-LockName $Kind $Gfx) + '.txt')
  if (-not (Test-Path $src)) { Say "  ⚠ kilit dosyası yok: $src (doğrulanmamış kurulum yapılmaz)" "  ⚠ lock file missing: $src (no unverified install)"; return $false }
  $lock = New-HashedLock $src
  $re = @(); if ($Kind -eq 'cpu') { $re = @('--reinstall-package', 'torch', '--reinstall-package', 'torchaudio', '--reinstall-package', 'torchvision') }
  # 1) kendi yedeğimiz: paketler iner (SHA256), internetsiz kurulur. Yayıncının sitesi kapansa/dosyayı değiştirse de çalışır.
  $dir = Join-Path $RT 'downloads\wheels'
  if (Get-WheelBackup (Get-LockName $Kind $Gfx) $dir) {
    Prog 0 'Kuruluyor: inen Python paketleri (birkaç dakika sürer)' -Force
    $b = @('pip', 'install', '--python', $EnvPy, '--no-index', '--find-links', $dir, '--require-hashes', '--no-deps', '-r', $lock) + $re
    if ((Run $Uv $b -Show:(-not $Panel)) -eq 0) {
      Remove-Item $dir, $lock -Recurse -Force -ErrorAction SilentlyContinue
      return $true
    }
    Write-UvReason
  }
  # 2) yedek olmadıysa resmi kaynaklar. unsafe-best-match: torch'un +rocm/+cu sürümleri yalnızca kendi dizininde, diğerleri
  # PyPI'de; her dosya SHA256 ile sabitlendiği için dizinler arası karışma sahte dosya kurduramaz
  Say '    yedekten kurulamadı, resmi paket kaynağı deneniyor' '    could not install from the backup, trying the official package source'
  $a = @('pip', 'install', '--python', $EnvPy, '--index-url', $t.index, '--extra-index-url', 'https://pypi.org/simple',
         '--index-strategy', 'unsafe-best-match', '--require-hashes', '--no-deps', '-r', $lock) + $re
  $ok = (Run $Uv $a -Show:(-not $Panel)) -eq 0
  if (-not $ok) { Write-UvReason }
  Remove-Item $lock -Force -ErrorAction SilentlyContinue
  return $ok
}
# Ekran kartı denemesi bir kez başarısız olduysa (aynı kart, sürücü ve torch sürümü için) tekrar denenmez:
# her yeniden çalıştırmada GB'larca ekran kartı paketi boşuna inmesin. Sürücü güncellenince anahtar değişir, yeniden denenir.
$GpuFailFile = Join-Path $RT 'gpu_failed.txt'
function Get-GpuKey([string]$Kind, [string]$Gfx) {
  $pin = ''
  $lk = Join-Path $PSScriptRoot ("ai\locks\" + (Get-LockName $Kind $Gfx) + '.txt')
  if (Test-Path $lk) { $m = [regex]::Match((Get-Content $lk -Raw -Encoding UTF8), '(?m)^torch(?:==| @ )(\S+)'); if ($m.Success) { $pin = $m.Groups[1].Value } }
  return "$($gpu.name)|$($gpu.drv)|$Kind $Gfx|$pin"
}
function Install-AiEnv([string]$Kind, [string]$Gfx) {
  $uv = Join-Path $RT 'uv\uv.exe'
  if (-not (Test-Path $uv)) { Say '  ⚠ uv yok: önce setup-runtime.ps1 çalışmalı' '  ⚠ uv missing: run setup-runtime.ps1 first'; return '' }
  $env:UV_PYTHON_INSTALL_DIR = Join-Path $RT 'python'
  $env:UV_CACHE_DIR = Join-Path $RT 'cache\uv'   # setup-runtime.ps1 ile ortak: aynı paket bir daha inmez
  # paketler önbellekten ortama bağlanır (GB'larca dosya ikinci kez yazılmaz); önbellek kurulum sonunda silinir
  $env:UV_LINK_MODE = 'hardlink'
  # yalnızca kendi Python'umuz; kullanıcının pip/uv ayar dosyaları ve kayıt defteri karışmaz
  $env:UV_PYTHON_PREFERENCE = 'only-managed'; $env:UV_PYTHON_INSTALL_REGISTRY = '0'; $env:UV_NO_CONFIG = '1'
  if ($Kind -ne 'cpu') {
    $key = Get-GpuKey $Kind $Gfx
    if ((Test-Path $GpuFailFile) -and ((Get-Content $GpuFailFile -Raw -Encoding UTF8).Trim() -eq $key)) {
      Say '  ekran kartı sürümü bu kart ve sürücüyle daha önce çalışmadı: doğrudan işlemci sürümü (sürücüyü güncelleyince yeniden denenir)' '  the graphics card build did not work with this card and driver before: using the CPU build (it is tried again after a driver update)'
      $Kind = 'cpu'
    }
  }
  if (-not (Test-Path $EnvPy)) {
    Set-PythonSource $Man.python
    if ((Run $uv @('venv', '-q', '--python', $Man.python, $Env)) -ne 0) { Say "  ⚠ $script:Out" "  ⚠ $script:Out"; return '' }
  }
  $ok = Test-Ai
  $want = $(if ($Kind -eq 'cpu') { 'cpu' } else { 'gpu' })
  if ($ok -and ($ok -match " $want")) { Say "  ✔ $ok" "  ✔ $ok"; return $ok }
  if ($Kind -ne 'cpu') {
    Say "  ekran kartı paketi kuruluyor ($Kind $Gfx)..." "  installing the graphics card build ($Kind $Gfx)..."
    $installed = Install-Torch $uv $Kind $Gfx
    if ($installed) { Prog 0 'Deneniyor: ses modeli ekran kartında' -Force; $ok = Test-Ai }
    if ($ok -match ' gpu') { Remove-Item $GpuFailFile -Force -ErrorAction SilentlyContinue; Say "  ✔ $ok" "  ✔ $ok"; return $ok }
    # yalnızca ekran kartı paketi gerçekten kurulup deneme çalıştıysa ve olmadıysa hatırlanır
    # (internet kopması gibi kurulum hatası bir dahaki çalıştırmada ekran kartını yeniden dener)
    if ($installed -and (Test-Path $EnvPy)) { try { Write-Ptr 'gpu_failed.txt' $key } catch { } }
    Say '  ⚠ ekran kartında çalışmadı, işlemci sürümüne geçiliyor (daha yavaş ama çalışır)' '  ⚠ did not run on the graphics card, switching to the CPU build (slower but works)'
  }
  if (Install-Torch $uv 'cpu' '') { $ok = Test-Ai }
  if ($ok) { Say "  ✔ $ok" "  ✔ $ok" }
  return $ok
}

# ---------------------------------------------------------------- hikâye modeli sunucusu
function Select-Llama {
  foreach ($d in @('llm\bin', 'llm\cpu')) {
    $exe = Join-Path $RT "$d\llama-server.exe"
    if (-not (Test-Path $exe)) { continue }
    $code = Run $exe @('--list-devices') -TimeoutMs 240000
    if ($script:TimedOut) { Say "  ⚠ $d yanıt vermedi (4 dk)" "  ⚠ $d did not respond (4 min)"; continue }
    # yalnızca Intel tümleşik kart (UHD/HD/Iris) ya da yazılım aygıtı görünüyorsa işlemci sürümü daha hızlı
    $devs = @([regex]::Matches($script:Out, '(?m)^\s*Vulkan\d+:\s*(.+)$') | ForEach-Object { $_.Groups[1].Value })
    # Intel Arc ayrı ekran kartıdır (sayılır); yalnızca UHD/HD/Iris tümleşik kartlar elenir
    $real = @($devs | Where-Object { $_ -notmatch 'Intel(\(R\))?\s*(UHD|HD|Iris)|llvmpipe|SwiftShader|Microsoft Basic' })
    if ($devs.Count) { $gpu = ($real.Count -gt 0) } else { $gpu = $script:Out -match 'Vulkan\d' }
    if ($code -eq 0 -and ($gpu -or $d -eq 'llm\cpu')) { return @($exe, $(if ($gpu) { 'vulkan' } else { 'cpu' })) }
  }
  return @('', '')
}
# Kullanıcı klasörü ASCII değilse (ör. C:\Users\Gökhan) modelin bu yoldan açılabildiğini dener (yalnızca sözlük yüklenir, ~1 sn)
function Test-LlamaModel([string]$Server, [string]$Model) {
  $tok = Join-Path (Split-Path $Server) 'llama-tokenize.exe'
  if (-not (Test-Path $tok) -or -not (Test-Path $Model)) { return $true }
  $c = Run $tok @('-m', $Model, '-p', 'merhaba', '--ids', '--log-disable') -TimeoutMs 120000
  return ($c -eq 0 -and $script:Out -match '\[\s*\d')
}

# ---------------------------------------------------------------- plan
$gpu = Get-Gpu
$kind = Select-Backend $gpu
$ramGb = Get-RamGB
# ekran kartı yok (işlemci) ve bellek 16 GB'tan az: hikâye/ses yapay zekâsı çok yavaş ya da hiç çalışmaz
$script:LowSpec = ($kind -eq 'cpu' -and $ramGb -gt 0 -and $ramGb -lt 15.5)
if ($script:LowSpec) {
  $prev = $script:Note
  Set-Note "Ekran kartı kullanılamıyor ve bellek $ramGb GB: hikâye ve ses yapay zekâsı çok yavaş çalışır ya da hiç çalışmayabilir. Kesim, altyazı ve Shorts normal çalışır." "No usable graphics card and $ramGb GB of memory: the story and voice AI will be very slow or may not run at all. Cuts, subtitles and Shorts work normally."
  if ($prev[0]) { $script:Note = @(($prev[0] + ' ' + $script:Note[0]), ($prev[1] + ' ' + $script:Note[1])) }
}
[void](Set-HfHome)
$need = 0; $dl = 0
$script:Vram = [double]$gpu.vram
$maxF = [int64]0
foreach ($f in @($Man.files | Where-Object { Use-File $_ })) {
  if (-not (Test-Downloaded $f)) {
    $dl += [int64]$f.size; $need += [int64]$f.size * $(if ($f.kind -like 'zip:*') { 2.5 } else { 1 })
    if ([int64]$f.size -gt $maxF) { $maxF = [int64]$f.size }
  }
}
# parça parça inen dosya birleştirilirken bir an parçalar + birleşmiş dosya birlikte durur
$need += $maxF
$envGb = $(if (Test-Path $EnvPy) { 0 } else { [double]$Man.torch.$kind.disk_gb })
# hiçbir şey inmeyecek/kurulmayacaksa (tekrar çalıştırma) disk ve internet denetimi gerekmez
$nothingToDo = ($dl -eq 0 -and $envGb -eq 0)
$dlGb = [math]::Round($dl / $GB + $envGb * 0.6, 1)
# ağ klasörüne yönlendirilmiş AppData'da (\\sunucu\...) sürücü harfi yok: boş yer ölçülemez, denetim atlanır
$drvKey = Get-DriveKey $RT
$drive = $(if ($drvKey) { Get-PSDrive -Name $drvKey.TrimEnd(':') -ErrorAction SilentlyContinue })
if (-not $drive) { $drive = [pscustomobject]@{ Name = '?'; Free = [double](1024 * $GB) }; Say '  Not: çalışma klasörü bir ağ klasöründe; boş yer ölçülemedi.' '  Note: the working folder is on a network share; free space could not be measured.' }
# altyazı motoru tarafı (faster-whisper ortamı, ffmpeg, konuşma modelleri) henüz kurulmadıysa o da bu sürücüye sayılır
$coreGb = 0.0; $core = Get-CoreNeed
foreach ($d in @($core.Keys)) { if ($d.TrimEnd(':') -eq $drive.Name) { $coreGb += $core[$d] } }
if ($SkipAi) { $need = 0; $dl = 0; $envGb = 0; $dlGb = 0 }
# uv önbelleği indirilen paketleri ayrıca saklar (ortamın ~%60'ı kadar)
$diskGb = [math]::Round($need / $GB + $envGb * 1.6 + $coreGb + 1, 1)
$freeGb = [math]::Round($drive.Free / $GB, 1)
$noteText = $(if ($Lang -eq 'tr') { $script:Note[0] } else { $script:Note[1] })
Write-Host ("PLAN " + (@{ kart = $gpu.name; uretici = $gpu.vendor; mimari = $gpu.gfx; vram_gb = $gpu.vram; paket = $kind;
  indirme_gb = $dlGb; disk_gb = $diskGb; bos_gb = $freeGb; surucu = $drive.Name; ram_gb = $ramGb; zayif = [bool]$script:LowSpec;
  surucu_nv = $gpu.driver; cc = $gpu.cc; not = $noteText } | ConvertTo-Json -Compress))
if ($noteText) { Say "  Not: $($script:Note[0])" "  Note: $($script:Note[1])" }
Say "Ekran kartı: $($gpu.name) → $kind$(if ($gpu.gfx) { ' (' + $gpu.gfx + ')' })" "Graphics card: $($gpu.name) → $kind$(if ($gpu.gfx) { ' (' + $gpu.gfx + ')' })"
Say "İndirilecek: ~$dlGb GB · Gereken disk: ~$diskGb GB · Boş: $freeGb GB ($($drive.Name):)" "Download: ~$dlGb GB · Disk needed: ~$diskGb GB · Free: $freeGb GB ($($drive.Name):)"
if ($Check) { exit 0 }
$envBytes = [int64]($envGb * 0.6 * $GB)
$script:Tot = [math]::Max([int64]1, [int64]$dl + $envBytes)
Prog 0 'Başlıyor' -Force
if (-not $nothingToDo -and $freeGb -lt $diskGb + 1) {
  Say "YER YETMİYOR: $($drive.Name): sürücüsünde en az $([math]::Ceiling($diskGb + 1)) GB boş yer aç ve tekrar çalıştır." "NOT ENOUGH SPACE: free at least $([math]::Ceiling($diskGb + 1)) GB on drive $($drive.Name): and run again."
  exit 3
}
if (-not $Curl) { Say 'curl.exe bulunamadı (Windows 10 1803+ gerekir).' 'curl.exe not found (Windows 10 1803+ required).'; exit 4 }
# indirilecek bir şey varken internet yoksa dakikalarca denemeden hemen söyler (çıkış 5)
if (-not $SkipAi -and -not $nothingToDo -and -not (Test-Online)) { Say-NoInternet; exit 5 }
# yazma sırasında disk dolarsa (beklenmedik IO hatası) "yer yetmiyor" olarak biter
trap [System.IO.IOException] {
  if ($_.Exception.HResult -in @(-2147024784, -2147024857)) {
    Say "YER YETMİYOR: disk doldu. Yer açıp kurulumu tekrar çalıştır; inmiş dosyalar saklanır." "NOT ENOUGH SPACE: the disk is full. Free up space and run the setup again; finished downloads are kept."
    exit 3
  }
  break
}

# ---------------------------------------------------------------- akış
$t0 = Get-Date; $N = 6
if ($SkipAi) {
  Say '• Ses ve hikâye yapay zekâsı atlandı (-SkipAi). Kesim, altyazı ve Shorts etkilenmez.' '• Voice and story AI skipped (-SkipAi). Cuts, subtitles and Shorts are not affected.'
  try { Write-Ptr 'ai_status.json' (([ordered]@{ date = (Get-Date).ToString('s'); skipped = $true; lowspec = [bool]$script:LowSpec; ram_gb = $ramGb; problems = @() }) | ConvertTo-Json) } catch { }
  $script:Done = $script:Tot; Prog 0 'Bitti' -Force
  exit 0
}
Step 1 $N 'Microsoft VC++ çalışma zamanı' 'Microsoft VC++ runtime'
if (-not (Install-Vc)) { [void]$Problems.Add('vcredist') }
Step 2 $N 'Araçlar (Node.js, yt-dlp)' 'Tools (Node.js, yt-dlp)'
[void](Install-Files @('tools'))
Step 3 $N 'Modeller (hikâye, ses, ayırma; büyük dosyalar, sürebilir)' 'Models (story, voice, separation; large files, may take a while)'
[void](Install-Files @('ai'))
Step 4 $N "Ses ortamı ($kind)" "Voice environment ($kind)"
Prog 0 "Kuruluyor: ses ortamı ($kind, Python paketleri; birkaç dakika sürer)" -Force
$ai = Install-AiEnv $kind $gpu.gfx
$script:Done += $envBytes; Prog 0 'Ses ortamı hazır' -Force
if (-not $ai) { [void]$Problems.Add('ai-env') }
Step 5 $N 'Hikâye modeli sunucusu' 'Story model server'
if ($Problems -contains 'vcredist') {
  # VC++ yokken llama-server çalıştırılırsa Windows görünmez bir "DLL bulunamadı" penceresinde bekler
  Say '  VC++ kurulmadığı için hikâye modeli sunucusu denenmedi.' '  The story model server was not tried because VC++ is not installed.'
  $ll = @('', ''); [void]$Problems.Add('llama')
} else {
  $ll = Select-Llama
  if ($ll[0]) { Say "  ✔ $($ll[1])" "  ✔ $($ll[1])" } else { [void]$Problems.Add('llama') }
}
Step 6 $N 'Ayarlar kaydediliyor' 'Saving settings'
$tr = Join-Path $PSScriptRoot 'ai\voxcpm-train'
$trDst = Join-Path $RT 'voxcpm-train'
New-Item -ItemType Directory -Force -Path $trDst | Out-Null
Copy-Item (Join-Path $tr '*') $trDst -Force
if ($ai) { Write-Ptr 'voice_python.txt' $EnvPy }
if ($ll[0]) { Write-Ptr 'llama.txt' $ll[0] }
# işlemci sürümü her zaman ayrıca yazılır: panel ekran kartı sürümü sorun çıkarırsa buna döner
$llCpu = Join-Path $RT 'llm\cpu\llama-server.exe'
if (Test-Path $llCpu) { Write-Ptr 'llama_cpu.txt' $llCpu }
# karta uygun hikâye modeli (kurulu olanlardan); büyük kartta kaliteli, küçükte hızlı sürüm
$llms = @($Man.files | Where-Object { $_.dest -like 'llm/models/*.gguf' -and (Use-File $_) -and (Test-Ok $_) })
if ($llms.Count -eq 0) { $llms = @($Man.files | Where-Object { $_.dest -like 'llm/models/*.gguf' -and (Test-Ok $_) }) }
if ($llms.Count -gt 0) {
  $llmPath = Join-Path $RT ($llms[0].dest -replace '/', '\')
  Write-Ptr 'llm_model.txt' $llmPath
  if ($ll[0] -and -not (Test-LlamaModel $ll[0] $llmPath)) {
    if ($RT -match '[^\x00-\x7F]') {
      Say "  ⚠ hikâye modeli bu klasörden açılamadı (klasör adında Türkçe/özel harf var): $RT" "  ⚠ the story model could not be opened from this folder (the folder name has non-English letters): $RT"
    } else { Say '  ⚠ hikâye modeli açılamadı (dosya bozuk olabilir; kurulumu tekrar çalıştır)' '  ⚠ the story model could not be opened (the file may be damaged; run the setup again)' }
    [void]$Problems.Add('llm-model')
  }
}
$yt = Join-Path $RT 'tools\yt-dlp.exe'
if (Test-Path "$yt.ok") { Write-Ptr 'ytdlp.txt' $yt }
$nd = Join-Path $RT 'node\node.exe'
if (Test-Path $nd) { Write-Ptr 'node.txt' $nd }
$st = [ordered]@{ date = (Get-Date).ToString('s'); gpu = $gpu.name; vendor = $gpu.vendor; gfx = $gpu.gfx; vram_gb = $gpu.vram;
  nv_driver = $gpu.driver; nv_cc = $gpu.cc; ram_gb = $ramGb; lowspec = [bool]$script:LowSpec; note = $script:Note[1];
  backend = $(if ($ai -match ' gpu') { $kind } elseif ($ai) { 'cpu' } else { '' }); backend_planned = $kind
  gpu_fallback = [bool]($kind -ne 'cpu' -and $ai -and $ai -notmatch ' gpu'); vc_reason = [string]$script:VcReason
  ai = $ai; llama = $ll[1]; problems = @($Problems) }
try { Write-Ptr 'ai_status.json' ($st | ConvertTo-Json) } catch { }

# kurulum bitti: indirme önbelleği (GB'larca) artık gerekmez; eksik varsa sonraki deneme için kalır
if ($Problems.Count -eq 0) { Remove-Item (Join-Path $RT 'cache\uv'), (Join-Path $RT 'cache\python') -Recurse -Force -ErrorAction SilentlyContinue }
$sec = [int]((Get-Date) - $t0).TotalSeconds
$script:Done = $script:Tot; Prog 0 'Bitti' -Force
if ($Problems.Count -eq 0) { Say "HAZIR ✔ ($sec sn)" "READY ✔ ($sec s)"; exit 0 }
Say ("EKSİK: " + ($Problems -join ', ') + ". İnterneti kontrol edip tekrar çalıştır; kaldığı yerden devam eder.") ("MISSING: " + ($Problems -join ', ') + ". Check the internet and run again; it continues where it left off.")
exit 1
