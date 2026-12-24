# Coliez Studio - yerel yapay zekâ kurulumu (Windows, PowerShell 5.1+)
#
#   -Check    : yalnızca planı yazar (ekran kartı, indirme boyutu, gereken disk), hiçbir şey kurmaz
#   -SkipAi   : yapay zekâyı kurmaz (zayıf bilgisayar); kesim, altyazı, sansür etkilenmez
#   -Panel    : panelden / kurulum programından çağrıldığında ilerleme çubuklarını kapatır
#
# Ne kurar (%LOCALAPPDATA%\ColiezAutoCut\runtime):
#   llm\bin | llm\cpu  yazı modelini çalıştıran program (llama.cpp Vulkan: AMD, NVIDIA, Intel kartlarda; yoksa işlemci)
#   llm\models\        Gemma 4 12B (fragman ve Shorts anları, kapak yazısı, başlık, açıklama)
#   paint\             kapak resmini çizen yapay zekâ (4 GB+ kart; isteğe bağlı: inmezse kurulum yine başarılı sayılır)
#   tts\               metni sese çeviren model (isteğe bağlı: inmezse kurulum yine başarılı sayılır)
#   speech\            konuşma tanımanın ağır kısmını ekran kartında çalıştıran parça (4 GB+ kart)
#   tools\             yt-dlp (kanal bağlama ve kanalın son başlıkları)
#
# Kurallar: her dosya scripts\ai\manifest.json'daki SHA256 ile doğrulanır; kaynak çalışmazsa sıradaki kaynak
# (resmi siteden sonra Coliez Studio'nun kendi GitHub arşivi) denenir; büyük dosyalar kaldığı yerden devam eder;
# ekran kartı kurulumdan sonra gerçekten denenir, çalışmazsa işlemci sürümüne geçilir.
# Tekrar çalıştırmak güvenlidir: yalnızca eksik ya da bozuk olan tamamlanır.
param(
  [switch]$Check,
  [switch]$SkipAi,
  [string]$Lang = '',
  [switch]$Panel
)
. (Join-Path $PSScriptRoot 'common.ps1')
$Problems = New-Object System.Collections.ArrayList
$Man = Get-Content (Join-Path $PSScriptRoot 'ai\manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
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
# Kayıtta bellek yoksa NVIDIA'nın kendi aracından (MiB)
function Get-NvVramGB {
  $exe = Join-Path $env:WINDIR 'System32\nvidia-smi.exe'
  if (-not (Test-Path $exe)) { return 0 }
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = @(& $exe '--query-gpu=memory.total' '--format=csv,noheader,nounits' 2>$null) } catch { $out = @() } finally { $ErrorActionPreference = $old }
  if ($out.Count) { return [math]::Round((ConvertTo-Num "$($out[0])") / 1024, 1) }
  return 0
}
function Get-RamGB {
  try { return [math]::Round([double](Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).TotalPhysicalMemory / $GB, 1) } catch { return 0 }
}
# En güçlü ekran kartı: vendor amd | nvidia | intel (Arc) | other (tümleşik ya da tanınmayan)
function Get-Gpu {
  $best = $null
  foreach ($c in @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object { $_.Name })) {
    $n = $c.Name; $g = [ordered]@{ name = $n; vendor = 'other'; vram = (Get-VramGB $n); drv = [string]$c.DriverVersion }
    if ($n -match 'NVIDIA') { $g.vendor = 'nvidia'; if (-not $g.vram) { $g.vram = Get-NvVramGB } }
    elseif ($n -match 'AMD|Radeon') { $g.vendor = 'amd' }
    elseif ($n -match 'Intel.*Arc') { $g.vendor = 'intel' }
    $score = @{ nvidia = 300; amd = 200; intel = 100; other = 0 }[$g.vendor] + 20 * $g.vram
    if (-not $best -or $score -gt $best.score) { $g.score = $score; $best = $g }
  }
  if (-not $best) { $best = [ordered]@{ name = '?'; vendor = 'other'; vram = 0; drv = ''; score = 0 } }
  return $best
}
# plan ve kurulum ekranında gösterilecek not (Türkçe, İngilizce)
$script:Note = @('', '')
function Set-Note([string]$tr, [string]$en) { $script:Note = @($tr, $en) }
# Kapak çizen yapay zekâ isteğe bağlıdır. Durumu: '' (kurulacak / kurulu) | card (kart yok ya da küçük) | gpu (kart denemede çalışmadı) |
# space (disk) | net (internet) | failed (inmedi ya da açılmadı). Kurulu değilse kapaklar videodaki kareyle yapılır.
$script:Paint = ''
# Metni sese çeviren model de isteğe bağlıdır: '' | space | net | failed
$script:Tts = ''
$script:Optional = $false   # isteğe bağlı parça inerken disk dolarsa kurulum durmaz
$PaintExe = Join-Path $RT 'paint\bin\sd-cli.exe'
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
  if (-not (Test-Executable $f) -and (Test-Path $okf) -and ("$(Get-Content $okf -Raw)".Trim() -eq (Get-OkStamp $dest $f.sha256))) { return $true }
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
  if ($f.kind -like 'zip:*') {
    $d = Get-ZipDir $f
    if (-not (Test-Path (Join-Path $d '.kurulum-tamam'))) { return $false }
    # antivirüs programı sonradan sildiyse zip yeniden açılır
    if ($f.kind -like 'zip:llm*' -and -not (Get-ChildItem $d -Recurse -Filter 'llama-server.exe' -ErrorAction SilentlyContinue)) { Remove-Item (Join-Path $d '.kurulum-tamam') -Force -ErrorAction SilentlyContinue; return $false }
  }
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
  $f.urls = @(Sort-Urls @($f.urls))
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
      # yedek klasöründe bütün hâliyle duruyorsa parçalanmaz: New-Pieces onu olduğu gibi kopyalar (internetsiz kurulum)
      if ($size -ge $SplitMin -and -not (Get-KitFile $u)) { $n = [int][math]::Min($MaxPieces, [math]::Ceiling($size / [double]$SplitMin)) }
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
# Yarım kalan denemeyi (<parça>.tmp) parçanın sonuna ekler. Dönüş: $false = sığmıyor (sunucu aralık vermemiş)
function Join-Tmp([string]$Path, [int64]$Len) {
  $tmp = "$Path.tmp"; $add = Get-Len $tmp; $have = Get-Len $Path; $fits = ($have + $add -le $Len)
  if ($add -gt 0 -and $fits) {
    if ($have -eq 0) { Move-Item $tmp $Path -Force }   # ilk deneme: kopyalamadan yerine taşı
    else {
      $o = New-Object IO.FileStream($Path, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None, 1MB)
      try { $i = [IO.File]::OpenRead($tmp); try { $i.CopyTo($o, 1MB) } finally { $i.Dispose() } } finally { $o.Dispose() }
    }
  }
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  return $fits
}
function New-Pieces($src) {
  $r = @()
  foreach ($p in $src) {
    # kurulum kapatıldıysa / elektrik gittiyse o ana kadar inen kısım da sayılır (sonuç yine SHA256 ile doğrulanır)
    if (Test-Path "$($p.Path).tmp") { try { [void](Join-Tmp $p.Path $p.Len) } catch { } }
    # taşınabilir yedek klasöründe varsa oradan (sonuç yine SHA256 ile doğrulanır)
    $kit = Get-KitFile $p.Url
    if ($kit -and $p.Off -eq 0 -and (Get-Len $p.Path) -ne $p.Len -and (Get-Len $kit) -eq $p.Len) { try { Copy-Item -LiteralPath $kit -Destination $p.Path -Force } catch { } }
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
  $have = Get-Len $pc.Path
  $pc.Grew = $false
  if (-not (Join-Tmp $pc.Path $pc.Len)) { return 'range' }
  $pc.Grew = ((Get-Len $pc.Path) -gt $have)   # bu deneme ilerleme sağladı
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
        # hiç veri gelmeyen kaynakta oyalanma: sırada başka kaynak varsa iki denemeden sonra ona geç
        $dead = ($pc.Tries -ge 2 -and ($j.Si + 1) -lt $j.Srcs.Count -and -not @($j.Pieces | Where-Object { (Get-Len $_.Path) -gt 0 }).Count)
        if ($dead -or $pc.Tries -gt $Backoff.Count -or ($r -eq '22' -and $pc.Tries -ge 2)) { Switch-Source $j "curl $r" ($net -or $r -eq '23'); break }   # 23: diske yazılamadı (disk dolu), inen kısım saklanır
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
# (ör. yazı modeli: 12 GB+ kartta büyük ve en kaliteli sürüm, daha küçük kartta Premiere ile birlikte sığan hızlı sürüm).
function Get-PartBytes($f) {
  # yarim kalan parcalar diskte zaten yer tutuyor: gereken bos yere bir daha sayilmaz
  $dest = Join-Path $RT $f.dest; $n = [int64]0
  foreach ($p in @(Get-ChildItem (Split-Path $dest) -Filter "$(Split-Path $dest -Leaf).s*.p*" -File -ErrorAction SilentlyContinue)) { $n += $p.Length }
  return [math]::Min($n, [int64]$f.size)
}
function Use-File($f) {
  $v = [double]$script:Vram
  # yalnızca ayrı ekran kartında işe yarayan dosyalar
  if ($f.PSObject.Properties['card'] -and $f.card -and $kind -ne 'vulkan') { return $false }
  if ($f.PSObject.Properties['vram_min'] -and $v -lt [double]$f.vram_min) { return $false }
  if ($f.PSObject.Properties['vram_max'] -and $v -ge [double]$f.vram_max) { return $false }  # vram_max haric (sinir tek: 12)
  return $true
}
# Disk doldu (indirme/açma yazamadı): kurulum anlamlı bir "yer yetmiyor" sonucuyla durur (çıkış 3)
function Stop-IfDiskFull([double]$MinGb = 0.3) {
  if ($script:Optional) { return }
  $free = Get-FreeBytes $RT
  if ($free -lt 0) { return }   # ağ klasörü vb.: boş yer ölçülemiyor
  if ($free -lt $MinGb * $GB) {
    Say "YER YETMİYOR: $((Get-Item $RT).PSDrive.Name): sürücüsü doldu. Yer açıp kurulumu tekrar çalıştır; inmiş dosyalar saklanır." "NOT ENOUGH SPACE: drive $((Get-Item $RT).PSDrive.Name): is full. Free up space and run the setup again; finished downloads are kept."
    exit 3
  }
}
# $Bad: inmeyen / açılmayan parçaların yazılacağı liste (isteğe bağlı parçalar için ayrı liste verilir)
function Install-Files([string[]]$Groups, $Bad = $Problems) {
  $ok = $true
  $all = @($Man.files | Where-Object { ($Groups -contains $_.group) -and (Use-File $_) -and -not (Test-Ok $_) })
  # indirilmiş ama açılmamış zip'ler yeniden inmez, yalnızca açılır
  $dl = @($all | Where-Object { -not (Test-Downloaded $_) })
  $res = @{}
  if ($dl.Count -gt 0) { $res = Get-Files $dl }
  foreach ($f in $all) {
    if ($res.ContainsKey($f.id) -and -not $res[$f.id]) { $ok = $false; [void]$Bad.Add($f.id); continue }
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
        $ok = $false; [void]$Bad.Add($f.id)
      }
    }
  }
  # indirilenlerin hepsi (başarısız olsa da) ilerlemede sayılır
  foreach ($f in $dl) { $script:Done += [int64]$f.size }
  return $ok
}

# ---------------------------------------------------------------- kapak çizen yapay zekâ (isteğe bağlı)
# Hangi nedenle olursa olsun kurulamazsa hata vermez: $script:Paint'e nedeni yazar, kurulum başarılı biter.
function Install-Paint {
  $bad = New-Object System.Collections.ArrayList
  # program sonradan silindiyse (antivirüs) zip yeniden açılsın
  if (-not (Test-Path $PaintExe)) { Remove-Item (Join-Path $RT 'paint\bin\.kurulum-tamam') -Force -ErrorAction SilentlyContinue }
  $script:Optional = $true
  try {
    [void](Install-Files @('paint') $bad)
  } catch {
    Say "    $($_.Exception.Message)" "    $($_.Exception.Message)"
    [void]$bad.Add('paint')
  } finally { $script:Optional = $false }
  if ($bad.Count -eq 0 -and (Test-Path $PaintExe)) { return }
  $script:Paint = 'failed'
  $free = Get-FreeBytes $RT
  if ($free -ge 0 -and $free -lt $GB) {
    # disk doldu: yarım kalan büyük parçalar yer kaplamasın
    $script:Paint = 'space'
    Get-ChildItem (Join-Path $RT 'paint\models') -Filter '*.s*.p*' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    Get-ChildItem (Join-Path $RT 'paint\models') -Filter '*.part' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  }
}
# ---------------------------------------------------------------- metni sese çeviren model (isteğe bağlı, işlemcide de çalışır)
function Install-Tts {
  $bad = New-Object System.Collections.ArrayList
  $script:Optional = $true
  try {
    [void](Install-Files @('tts') $bad)
  } catch {
    Say "    $($_.Exception.Message)" "    $($_.Exception.Message)"
    [void]$bad.Add('tts')
  } finally { $script:Optional = $false }
  if ($bad.Count -eq 0) { return }
  $script:Tts = 'failed'
  $free = Get-FreeBytes $RT
  if ($free -ge 0 -and $free -lt $GB) {
    $script:Tts = 'space'
    foreach ($p in @('*.s*.p*', '*.part')) { Get-ChildItem (Join-Path $RT 'tts') -Filter $p -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue }
  }
}
function Say-Tts {
  switch ($script:Tts) {
    'space' { Say '  ⚠ Metni sese çevirme kurulmadı: diskte yer yetmedi. Yer açıp kurulumu tekrar çalıştırırsan eklenir.' '  ⚠ Text to speech was not installed: not enough disk space. Free up space and run the setup again to add it.' }
    'net' { Say '  ⚠ Metni sese çevirme kurulmadı: internete ulaşılamadı. Bağlantı gelince kurulumu tekrar çalıştırırsan eklenir.' '  ⚠ Text to speech was not installed: the internet could not be reached. Run the setup again when you are online to add it.' }
    'failed' { Say '  ⚠ Metni sese çevirme kurulamadı. Kurulumu tekrar çalıştırırsan kaldığı yerden devam eder.' '  ⚠ Text to speech could not be installed. Run the setup again and it continues where it left off.' }
  }
}
function Say-Paint {
  switch ($script:Paint) {
    'card' { Say '  Kapak çizen yapay zekâ atlandı: 4 GB ya da daha fazla bellekli ayrı bir ekran kartı ister. Kapaklar videodaki kareyle hazırlanır.' '  The thumbnail AI was skipped: it needs a dedicated graphics card with 4 GB of memory or more. Thumbnails are made from the video frame itself.' }
    'gpu' { Say '  Kapak çizen yapay zekâ atlandı: ekran kartı denemede kullanılamadı. Kapaklar videodaki kareyle hazırlanır.' '  The thumbnail AI was skipped: the graphics card could not be used in the test. Thumbnails are made from the video frame itself.' }
    'space' { Say '  ⚠ Kapak çizen yapay zekâ kurulmadı: diskte yer yetmedi. Kapaklar videodaki kareyle hazırlanır; yer açıp kurulumu tekrar çalıştırırsan eklenir.' '  ⚠ The thumbnail AI was not installed: not enough disk space. Thumbnails are made from the video frame itself; free up space and run the setup again to add it.' }
    'net' { Say '  ⚠ Kapak çizen yapay zekâ kurulmadı: internete ulaşılamadı. Kapaklar videodaki kareyle hazırlanır; bağlantı gelince kurulumu tekrar çalıştırırsan eklenir.' '  ⚠ The thumbnail AI was not installed: the internet could not be reached. Thumbnails are made from the video frame itself; run the setup again when you are online to add it.' }
    'failed' { Say '  ⚠ Kapak çizen yapay zekâ kurulamadı. Kapaklar videodaki kareyle hazırlanır; kurulumu tekrar çalıştırırsan kaldığı yerden devam eder.' '  ⚠ The thumbnail AI could not be installed. Thumbnails are made from the video frame itself; run the setup again and it continues where it left off.' }
  }
}

# ---------------------------------------------------------------- yazı modelini çalıştıran program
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

# Eski sürümün artık kullanılmayan parçaları (ses klonlama ortamı ve modelleri, Node.js, indirme önbelleği: ~10 GB) silinir.
# Yalnızca eklentinin kendi runtime klasöründeki bu adlar; bağlantı (junction) izlenmez.
function Remove-OldParts {
  foreach ($d in @('ai-env', 'rocm-env', 'cuda-env', 'tts-env', 'node', 'voxcpm-train', 'cache\uv', 'models\kizagan-tts-v1.0', 'models\ecapa', 'models\sep', 'voice_python.txt', 'node.txt', 'gpu_failed.txt')) {
    $p = Join-Path $RT $d
    if (-not (Test-Path -LiteralPath $p)) { continue }
    if ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    try { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction Stop } catch { Write-Host "    [eski parça silinemedi] $d" }
  }
}

# ---------------------------------------------------------------- plan
$gpu = Get-Gpu
$kind = $(if ($gpu.vendor -eq 'other') { 'cpu' } else { 'vulkan' })
$ramGb = Get-RamGB
# ayrı ekran kartı yok ve bellek 16 GB'tan az: yazı modeli çok yavaş çalışır ya da hiç açılmaz
$script:LowSpec = ($kind -eq 'cpu' -and $ramGb -gt 0 -and $ramGb -lt 15.5)
if ($script:LowSpec) {
  Set-Note "Ayrı ekran kartı yok ve bellek $ramGb GB: başlık, kapak yazısı ve açıklama yazdırmak yavaş olabilir ya da çalışmayabilir. Kesim, altyazı, sansür ve Shorts normal çalışır." "No dedicated graphics card and $ramGb GB of memory: writing titles, thumbnail text and descriptions may be slow or may not run. Cuts, subtitles, censoring and Shorts work normally."
}
[void](Set-HfHome)
$need = 0; $dl = 0
$script:Vram = [double]$gpu.vram
$maxF = [int64]0
$paintDl = [int64]0; $paintNeed = [double]0; $paintMax = [int64]0   # isteğe bağlı parçalar ayrı toplanır
$ttsDl = [int64]0; $ttsNeed = [double]0; $ttsMax = [int64]0
if (@($Man.files | Where-Object { $_.group -eq 'paint' -and (Use-File $_) }).Count -eq 0) {
  $script:Paint = 'card'
  if (-not $script:LowSpec) {
    Set-Note 'Kapaklar videodaki kareyle hazırlanacak; kapak çizen yapay zekâ 4 GB ya da daha fazla bellekli ayrı bir ekran kartı ister. Diğer her şey kurulur.' 'Thumbnails will be made from the video frame itself; the AI that paints them needs a dedicated graphics card with 4 GB of memory or more. Everything else is installed.'
  }
}
foreach ($f in @($Man.files | Where-Object { Use-File $_ })) {
  if (-not (Test-Downloaded $f)) {
    $sz = [int64]$f.size; $room = $sz * $(if ($f.kind -like 'zip:*') { 2.5 } else { 1 }) - (Get-PartBytes $f)
    if ($f.group -eq 'paint') { $paintDl += $sz; $paintNeed += $room; $paintMax = [math]::Max($paintMax, $sz) }
    elseif ($f.group -eq 'tts') { $ttsDl += $sz; $ttsNeed += $room; $ttsMax = [math]::Max($ttsMax, $sz) }
    else { $dl += $sz; $need += $room; $maxF = [math]::Max($maxF, $sz) }
  }
}
# parça parça inen dosya birleştirilirken bir an parçalar + birleşmiş dosya birlikte durur
$coreNeed = $need + $maxF; $coreDl = $dl
$midNeed = $need + $paintNeed + [math]::Max($maxF, $paintMax)
$need += $paintNeed + $ttsNeed + [math]::Max([math]::Max($maxF, $paintMax), $ttsMax); $dl += $paintDl + $ttsDl
# hiçbir şey inmeyecekse (tekrar çalıştırma) disk ve internet denetimi gerekmez
$nothingToDo = ($dl -eq 0)
$dlGb = [math]::Round($dl / $GB, 1)
# ağ klasörüne yönlendirilmiş AppData'da (\\sunucu\...) sürücü harfi yok: boş yer ölçülemez, denetim atlanır
$drvKey = Get-DriveKey $RT
$drive = $(if ($drvKey) { Get-PSDrive -Name $drvKey.TrimEnd(':') -ErrorAction SilentlyContinue })
if (-not $drive) { $drive = [pscustomobject]@{ Name = '?'; Free = [double](1024 * $GB) }; Say '  Not: çalışma klasörü bir ağ klasöründe; boş yer ölçülemedi.' '  Note: the working folder is on a network share; free space could not be measured.' }
# altyazı motoru tarafı (faster-whisper ortamı, ffmpeg, konuşma modelleri) henüz kurulmadıysa o da bu sürücüye sayılır
$coreGb = 0.0; $core = Get-CoreNeed
foreach ($d in @($core.Keys)) { if ($d.TrimEnd(':') -eq $drive.Name) { $coreGb += $core[$d] } }
if ($SkipAi) { $need = 0; $dl = 0; $dlGb = 0; $coreNeed = 0; $coreDl = 0; $paintDl = 0; $midNeed = 0; $ttsDl = 0 }
$diskGb = [math]::Round($need / $GB + $coreGb + 1, 1)
$coreDiskGb = [math]::Round($coreNeed / $GB + $coreGb + 1, 1)   # isteğe bağlı parçalar olmadan gereken
$midDiskGb = [math]::Round($midNeed / $GB + $coreGb + 1, 1)     # yalnızca metni sese çevirme olmadan gereken
# indirme: yazı modeli + altyazı motoru ve konuşma modelleri (ekranda gerçek toplam görünsün)
$pyPtr = Read-Ptr 'python.txt'
$dlGb = [math]::Round($dlGb + (Get-WhisperNeed (Get-HfHub)) + $(if ($pyPtr -and (Test-Path $pyPtr)) { 0 } else { 0.2 }), 1)
$freeGb = [math]::Round($drive.Free / $GB, 1)
$noteText = $(if ($Lang -eq 'tr') { $script:Note[0] } else { $script:Note[1] })
Write-Host ("PLAN " + (@{ kart = $gpu.name; uretici = $gpu.vendor; vram_gb = $gpu.vram; paket = $kind;
  indirme_gb = $dlGb; disk_gb = $diskGb; bos_gb = $freeGb; surucu = $drive.Name; ram_gb = $ramGb; zayif = [bool]$script:LowSpec; not = $noteText } | ConvertTo-Json -Compress))
if ($noteText) { Say "  Not: $($script:Note[0])" "  Note: $($script:Note[1])" }
Say "Ekran kartı: $($gpu.name) → $kind" "Graphics card: $($gpu.name) → $kind"
Say "İndirilecek: ~$dlGb GB · Gereken disk: ~$diskGb GB · Boş: $freeGb GB ($($drive.Name):)" "Download: ~$dlGb GB · Disk needed: ~$diskGb GB · Free: $freeGb GB ($($drive.Name):)"
if ($Check) { exit 0 }
# Yer yalnızca isteğe bağlı parçalara yetmiyorsa ya da internet yokken yalnızca onlar eksikse: kurulum onlarsız sürer
$offline = ($coreDl -eq 0 -and ($paintDl + $ttsDl) -gt 0 -and $Curl -and -not (Test-Online))
if ($ttsDl -gt 0 -and $freeGb -lt $diskGb + 1 -and ($coreDl -eq 0 -or $freeGb -ge $coreDiskGb + 1)) { $script:Tts = 'space' }
elseif ($ttsDl -gt 0 -and $offline) { $script:Tts = 'net' }
if ($script:Tts) { $dl = $coreDl + $paintDl; $diskGb = $midDiskGb; $nothingToDo = ($dl -eq 0) }
if ($paintDl -gt 0 -and $freeGb -lt $diskGb + 1 -and ($coreDl -eq 0 -or $freeGb -ge $coreDiskGb + 1)) { $script:Paint = 'space' }
elseif ($paintDl -gt 0 -and $offline) { $script:Paint = 'net' }
if ($script:Paint -in @('space', 'net')) { $dl = $coreDl + $(if ($script:Tts) { 0 } else { $ttsDl }); $diskGb = $coreDiskGb; $nothingToDo = ($dl -eq 0) }
$script:Tot = [math]::Max([int64]1, [int64]$dl)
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
$t0 = Get-Date; $N = 7
if ($SkipAi) {
  Say '• Yapay zekâ atlandı (-SkipAi). Kesim, altyazı ve sansür etkilenmez.' '• AI skipped (-SkipAi). Cuts, subtitles and censoring are not affected.'
  try { Write-Ptr 'ai_status.json' (([ordered]@{ date = (Get-Date).ToString('s'); skipped = $true; lowspec = [bool]$script:LowSpec; ram_gb = $ramGb; problems = @() }) | ConvertTo-Json) } catch { }
  $script:Done = $script:Tot; Prog 0 'Bitti' -Force
  exit 0
}
Step 1 $N 'Microsoft VC++ çalışma zamanı' 'Microsoft VC++ runtime'
if (-not (Install-Vc)) { [void]$Problems.Add('vcredist') }
Step 2 $N 'Araçlar (yt-dlp)' 'Tools (yt-dlp)'
[void](Install-Files @('tools'))
Step 3 $N 'Yazı modeli (büyük dosya, sürebilir)' 'Writing model (large file, may take a while)'
[void](Install-Files @('ai'))
Step 4 $N 'Yazı modeli deneniyor' 'Testing the writing model'
if ($Problems -contains 'vcredist') {
  # VC++ yokken llama-server çalıştırılırsa Windows görünmez bir "DLL bulunamadı" penceresinde bekler
  Say '  VC++ kurulmadığı için yazı modeli denenmedi.' '  The writing model was not tried because VC++ is not installed.'
  $ll = @('', ''); [void]$Problems.Add('llama')
} else {
  $ll = Select-Llama
  if ($ll[0]) { Say "  ✔ $($ll[1])" "  ✔ $($ll[1])" } else { [void]$Problems.Add('llama') }
}
Step 5 $N 'Ayarlar kaydediliyor' 'Saving settings'
if ($ll[0]) { Write-Ptr 'llama.txt' $ll[0] }
# işlemci sürümü her zaman ayrıca yazılır: panel ekran kartı sürümü sorun çıkarırsa buna döner
$llCpu = Join-Path $RT 'llm\cpu\llama-server.exe'
if (Test-Path $llCpu) { Write-Ptr 'llama_cpu.txt' $llCpu }
# karta uygun yazı modeli (kurulu olanlardan); büyük kartta kaliteli, küçükte hızlı sürüm
$llms = @($Man.files | Where-Object { $_.dest -like 'llm/models/*.gguf' -and (Use-File $_) -and (Test-Ok $_) })
if ($llms.Count -eq 0) { $llms = @($Man.files | Where-Object { $_.dest -like 'llm/models/*.gguf' -and (Test-Ok $_) }) }
if ($llms.Count -gt 0) {
  $llmPath = Join-Path $RT ($llms[0].dest -replace '/', '\')
  Write-Ptr 'llm_model.txt' $llmPath
  if ($ll[0] -and -not (Test-LlamaModel $ll[0] $llmPath)) {
    if ($RT -match '[^\x00-\x7F]') {
      Say "  ⚠ yazı modeli bu klasörden açılamadı (klasör adında Türkçe/özel harf var): $RT" "  ⚠ the writing model could not be opened from this folder (the folder name has non-English letters): $RT"
    } else { Say '  ⚠ yazı modeli açılamadı (dosya bozuk olabilir; kurulumu tekrar çalıştır)' '  ⚠ the writing model could not be opened (the file may be damaged; run the setup again)' }
    [void]$Problems.Add('llm-model')
  }
}
$yt = Join-Path $RT 'tools\yt-dlp.exe'
if (Test-Path "$yt.ok") { Write-Ptr 'ytdlp.txt' $yt }
Remove-OldParts
# En sona bırakılır: buraya kadar kurulan her şey, bu parça inmese de çalışır durumdadır
Step 6 $N 'Kapak çizen yapay zekâ' 'Thumbnail AI'
if (-not $script:Paint -and $ll[1] -eq 'cpu') { $script:Paint = 'gpu' }   # kart denemede çalışmadı: 5 GB boşuna inmesin
if (-not $script:Paint) { Install-Paint }
if ($script:Paint) { Say-Paint } else { Say '  ✔ hazır' '  ✔ ready' }
Step 7 $N 'Metni sese çevirme' 'Text to speech'
if (-not $script:Tts) { Install-Tts }
if ($script:Tts) { Say-Tts } else { Say '  ✔ hazır' '  ✔ ready' }
$st = [ordered]@{ date = (Get-Date).ToString('s'); gpu = $gpu.name; vendor = $gpu.vendor; vram_gb = $gpu.vram; ram_gb = $ramGb
  lowspec = [bool]$script:LowSpec; note = $script:Note[1]; gpu_fallback = [bool]($kind -ne 'cpu' -and $ll[1] -eq 'cpu')
  vc_reason = [string]$script:VcReason; llama = $ll[1]; paint = $(if ($script:Paint) { $script:Paint } else { 'ok' }); tts = $(if ($script:Tts) { $script:Tts } else { 'ok' }); problems = @($Problems) }
try { Write-Ptr 'ai_status.json' ($st | ConvertTo-Json) } catch { }

# kurulum bitti: indirme önbelleği artık gerekmez; eksik varsa sonraki deneme için kalır
if ($Problems.Count -eq 0) { Remove-Item (Join-Path $RT 'cache\python') -Recurse -Force -ErrorAction SilentlyContinue }
$sec = [int]((Get-Date) - $t0).TotalSeconds
$script:Done = $script:Tot; Prog 0 'Bitti' -Force
if ($Problems.Count -eq 0) { Say "HAZIR ✔ ($sec sn)" "READY ✔ ($sec s)"; exit 0 }
Say ("EKSİK: " + ($Problems -join ', ') + ". İnterneti kontrol edip tekrar çalıştır; kaldığı yerden devam eder.") ("MISSING: " + ($Problems -join ', ') + ". Check the internet and run again; it continues where it left off.")
exit 1
