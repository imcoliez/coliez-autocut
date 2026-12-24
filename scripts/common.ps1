# Coliez Studio - kurulum betiklerinin ortak yardimcilari (setup-runtime.ps1 ve update-extension.ps1 nokta ile yukler).
# Cagiran betikte $Lang ve $Panel parametreleri tanimli olmali.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]'Tls13' } catch { }

if (-not $Lang) { $Lang = $(if ((Get-UICulture).Name -like 'tr*') { 'tr' } else { 'en' }) }
function Say([string]$tr, [string]$en) { Write-Host $(if ($Lang -eq 'tr') { $tr } else { $en }) }

$LocalApp = $env:LOCALAPPDATA
if (-not $LocalApp) { $LocalApp = Join-Path $env:USERPROFILE 'AppData\Local' }
$RT = Join-Path $LocalApp 'ColiezAutoCut\runtime'
# çağıran betik -ExtDir verdiyse (update-extension.ps1) korunur
if (-not $ExtDir) { $ExtDir = Split-Path -Parent $PSScriptRoot }
New-Item -ItemType Directory -Force -Path $RT | Out-Null
$UA = 'ColiezAutoCut-Setup'
$env:PYTHONUTF8 = '1'          # Python çıktısı her kullanıcı adında (Türkçe, Çince...) UTF-8 olsun
$env:PYTHONIOENCODING = 'utf-8'
# Windows araçları yalnızca System32'den (indirilenler klasörüne bırakılmış sahte curl/tar/robocopy çalışmasın)
$Sys32 = Join-Path $env:WINDIR 'System32'
function Get-SysExe([string]$Name) { $p = Join-Path $Sys32 $Name; if (Test-Path -LiteralPath $p -PathType Leaf) { return $p } return $null }
$Curl = $null; $cp = Get-SysExe 'curl.exe'; if ($cp) { $Curl = Get-Command -Name $cp -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 }
$TarExe = Get-SysExe 'tar.exe'
$Robocopy = Get-SysExe 'robocopy.exe'
$Icacls = Get-SysExe 'icacls.exe'

# PowerShell 5.1'in Windows indiricisi (curl engellenirse yedek) TLS 1.2 kullanabilsin
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch { }
# Ağ: sistem proxy'si (kurumsal/okul ağları) varsa curl, uv ve Python da onu kullanır
function Get-ProxyUrl {
  try {
    $t = [Uri]'https://github.com/'
    $p = [Net.WebRequest]::GetSystemWebProxy().GetProxy($t)
    if ($p -and $p.AbsoluteUri -ne $t.AbsoluteUri) { return $p.AbsoluteUri.TrimEnd('/') }
  } catch { }
  return ''
}
$script:Proxy = Get-ProxyUrl
if ($script:Proxy) {
  if (-not $env:HTTPS_PROXY) { $env:HTTPS_PROXY = $script:Proxy }
  if (-not $env:HTTP_PROXY) { $env:HTTP_PROXY = $script:Proxy }
}
# uv sertifikaları Windows deposundan okusun (kurumsal ağın/antivirüsün kendi sertifikası varsa da bağlanır)
$env:UV_SYSTEM_CERTS = '1'; $env:UV_NATIVE_TLS = '1'
# curl'ün ortak ağ seçenekleri: yalnızca https (yönlendirme http'ye düşürülemez); iptal sunucusuna ulaşılamayan
# ağlarda (proxy, antivirüs) sertifika iptal denetimi takılmasın; eski curl bu seçeneği tanımazsa eklenmez
$CurlNet = @('--proto', '=https', '--proto-redir', '=https')
if ($Curl) {
  try { if ((& $Curl.Source --help all 2>$null | Out-String) -match 'ssl-revoke-best-effort') { $CurlNet += '--ssl-revoke-best-effort' } } catch { }
}
if ($script:Proxy) { $CurlNet += @('--proxy', $script:Proxy) }

# güncelleme imzasının ortak anahtarı (installer/Kurulum.cs içindekilerle aynı); gizli anahtar asla depoda değil
# iki ortak anahtar kabul edilir: asıl ve yedek (asıl gizli anahtar kaybolursa yedekle imzalanır)
$UpdatePubKeys = @(
  '<RSAKeyValue><Modulus>wFSEQfJuV3oAG39PpdLpooy4n0ZUKmBTXx4JTObeWVuDNhonzdWrIlFUhd4rTw6nUc6iLfC8Cl1AsqqF86xk2c98k6eWr/URnKTdiMTWx3TSAtBOwaJiOxpl0KCXtLCCQzB+0iDEKLonBYam9XtWZdkqlyJZce1HNca1Scmn2m+79qIryvl1Jue7pZ1zO+yhp67gTdoKDYdDyphsJuh0vyh4zg3nlKe+gDW+v0PwBBrxSD9dNnUkeWi97KXa21RemFKF2E1BO26puxTkUtvjKy8EwU5rb1Wt9LziVLFvggBwg2RAuVwL4yl350VuJcHLKM0R0y72PjvLq15m+Qx/1Rg61P3yMX1NYlpElrDdxrpmse7CqnbOk9ovUUW0N8y8Gy36STyroIVbPRsd4VH5e1yvrtZ1rq+x++NDudnCet1OeIUf0aC2I7ahga3nvCquUaQOQhj8ILRN2rsZsGglaw0Fk5zr32EWEAH1pTm733kHNb3Q/dnIWrHiza5o21Tr</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>',
  '<RSAKeyValue><Modulus>qjF1pnqxMBbakAlvocA1qmus04M7CTudNWkjTUJ8ZkecDVPwvaw2DBV8SytZVvVzVK31/FRkN9uiezfCXCDvtASbKatNj5jSn3U4i6Jnj1SLKBwzjkUp0KY2j6DdSYA2xiy2OEcJODJGsmGaohh2g7e+bqRB/14kXfP0DyXpZtb6Fhyzp8vi1Q2fcCCcyra59dpwRMCeUnDKpCtO1c8FvTSlgJfrUNb65+NS4L6oHONt/iFu+pNvcrSz/j8Mqt6pgsp02Gnzjk259WV41SPqsAHJJXpXE8y2i1N+R0zD69r387qN1PxP1kyddv3ERJxoUG1RdOM9VD4bUpIyBrpP51JLJF1VRJsmwKWCHAvOxGTJwzBj5bjrvTxQTdjfLpeHxGtweIbwfxxkDI24XfotQsi0oigSEPLMIsTwhoTbQE/wVZiKygEOKrU6znvFHxykRJxnvZ5wEjIQ1XOieWY0H7I70Vdn4FovAy4WsRSMgO0SWiYwIpy8BNQgkbYzgsyt</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>'
)
function Test-UpdateSignature([byte[]]$Data, [byte[]]$Sig) {
  foreach ($pk in $UpdatePubKeys) {
    $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
    try {
      $rsa.PersistKeyInCsp = $false
      $rsa.FromXmlString($pk)
      if ($rsa.VerifyData($Data, $Sig, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)) { return $true }
    } catch { } finally { $rsa.Dispose() }
  }
  return $false
}
# Kur.bat ile açılan paket (ColiezAutoCut.zip) imzalı dosya listesiyle (package.sig.json) doğrulanır:
# her dosya listede olmalı ve SHA256'sı tutmalı, listedeki her dosya bulunmalı. Dönüş: '' (tamam) ya da sorun metni.
function Test-PackageFiles([string]$Root) {
  $sf = Join-Path $Root 'package.sig.json'
  if (-not (Test-Path $sf)) { return 'imzalı dosya listesi yok (package.sig.json)' }
  try {
    $j = Get-Content $sf -Raw -Encoding UTF8 | ConvertFrom-Json
    $data = [Convert]::FromBase64String([string]$j.payload); $sig = [Convert]::FromBase64String([string]$j.sig)
  } catch { return 'imzalı dosya listesi okunamadı' }
  if (-not (Test-UpdateSignature $data $sig)) { return 'imza geçersiz' }
  $p = [Text.Encoding]::UTF8.GetString($data) | ConvertFrom-Json
  if ([string]$p.app -ne 'ColiezAutoCut' -or [string]$p.kind -ne 'package') { return 'imzalı liste bu pakete ait değil' }
  $want = @{}
  foreach ($e in $p.files.PSObject.Properties) { $want[$e.Name.ToLower()] = [string]$e.Value }
  $base = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
  $seen = 0
  foreach ($f in @(Get-ChildItem -LiteralPath $Root -Recurse -File -Force)) {
    $rel = $f.FullName.Substring($base.Length).Replace('\', '/')
    if ($rel -eq 'package.sig.json') { continue }
    $h = $want[$rel.ToLower()]
    if (-not $h) { return "listede olmayan dosya: $rel" }
    if ((Get-Sha256 $f.FullName) -ne $h) { return "değiştirilmiş dosya: $rel" }
    $seen++
  }
  if ($seen -ne $want.Count) { return 'paketten dosya eksik' }
  return ''
}

# Tek satırlık komut satırı (Windows kuralları: boşluk/tırnak içeren argüman tırnaklanır)
function ConvertTo-ArgLine([string[]]$Argv) {
  return (@($Argv | ForEach-Object {
    if ($_ -eq '') { '""' }
    elseif ($_ -notmatch '[\s"]') { $_ }
    else { '"' + (($_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"' }
  }) -join ' ')
}
# Süre sınırlı çalıştırma: süre dolarsa süreç ağacı kapatılır, $script:TimedOut = $true, kod 9998
function Invoke-Timed([string]$Exe, [string[]]$Argv, [bool]$Show, [int]$TimeoutMs) {
  $o = [IO.Path]::GetTempFileName(); $e = [IO.Path]::GetTempFileName(); $code = 9999
  try {
    $sp = @{ FilePath = $Exe; NoNewWindow = $true; PassThru = $true; RedirectStandardOutput = $o; RedirectStandardError = $e }
    if (@($Argv).Count) { $sp.ArgumentList = (ConvertTo-ArgLine $Argv) }
    $p = Start-Process @sp
    $null = $p.Handle   # çıkış kodu sonradan okunabilsin
    if (-not $p.WaitForExit($TimeoutMs)) {
      $script:TimedOut = $true
      & (Get-SysExe 'taskkill.exe') /PID $p.Id /T /F 2>&1 | Out-Null
      $code = 9998
    } else { $p.WaitForExit(); $code = $p.ExitCode }
    $lines = @(Get-Content -LiteralPath $o, $e -Encoding UTF8 -ErrorAction SilentlyContinue | ForEach-Object { "$_" })
    if ($script:TimedOut) { $lines += "zaman aşımı / timeout ($([int]($TimeoutMs / 1000)) s)" }
  } catch {
    $lines = @($_.Exception.Message)
  } finally { Remove-Item -LiteralPath $o, $e -Force -ErrorAction SilentlyContinue }
  $script:Out = ($lines -join "`n")
  if ($Show) { $lines | Where-Object { $_.Trim() } | ForEach-Object { Write-Host ('    ' + $_) } }
  if ($null -eq $code) { $code = 0 }
  return $code
}

# Yerel bir programı çalıştırır; çıktıyı $script:Out'a koyar, çıkış kodunu döndürür.
# -TimeoutMs: süre sınırı (donan sürücü/GPU denemesi kurulumu sonsuza dek bekletmesin)
function Run([string]$Exe, [string[]]$Argv, [switch]$Show, [int]$TimeoutMs = 0) {
  $script:TimedOut = $false
  if ($TimeoutMs -gt 0) { return (Invoke-Timed $Exe $Argv ([bool]$Show) $TimeoutMs) }
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $lines = @(& $Exe @Argv 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -ne 'System.Management.Automation.RemoteException' })
    $code = $LASTEXITCODE
  } catch {
    $lines = @($_.Exception.Message); $code = 9999
  } finally { $ErrorActionPreference = $old }
  $script:Out = ($lines -join "`n")
  if ($Show) { $lines | Where-Object { $_.Trim() } | ForEach-Object { Write-Host ('    ' + $_) } }
  if ($null -eq $code) { $code = 0 }
  return $code
}

# ---------------------------------------------------------------- taşınabilir yedek klasörü (internet / GitHub olmasa da kurulum)
# 'Coliez Studio Yedek' adlı klasör (herhangi bir sürücünün kökünde, Belgeler'de ya da kurulum dosyasının yanında; COLIEZ_YEDEK
# ile de verilebilir) GitHub'daki ai-1 yedeğinin aynısını tutar (tools\yedek_klasoru.ps1 hazırlar). Bulunan dosya da aynı
# SHA256 denetiminden geçer; uymazsa internetten inilir.
$MirrorBase = 'https://github.com/imcoliez/coliez-studio/releases/download/ai-1/'
$KitName = 'Coliez Studio Yedek'
$script:KitDirs = $null
function Get-KitDirs {
  if ($null -ne $script:KitDirs) { return $script:KitDirs }
  $c = @($env:COLIEZ_YEDEK)
  try { $c += Join-Path ([Environment]::GetFolderPath('MyDocuments')) $KitName } catch { }
  try { foreach ($d in [IO.DriveInfo]::GetDrives()) { if ($d.IsReady -and $d.DriveType -ne 'Network') { $c += Join-Path $d.RootDirectory.FullName $KitName } } } catch { }
  $script:KitDirs = @($c | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'yedek.json')) } | Select-Object -Unique)
  if ($script:KitDirs.Count) { Say "  Yedek klasörü bulundu, dosyalar oradan alınacak: $($script:KitDirs[0])" "  Backup folder found, files will be taken from it: $($script:KitDirs[0])" }
  return $script:KitDirs
}
# Yedek adresindeki dosyanın yerel kopyası ya da ''
function Get-KitFile([string]$Url) {
  if (-not $Url -or -not $Url.StartsWith($MirrorBase)) { return '' }
  $n = [Uri]::UnescapeDataString($Url.Substring($MirrorBase.Length))
  if ($n -match '[\\/:]') { return '' }
  foreach ($d in @(Get-KitDirs)) { $f = Join-Path $d $n; if (Test-Path -LiteralPath $f -PathType Leaf) { return $f } }
  return ''
}

# İndirme sırası: önce resmi site, olmazsa kendi arşivimiz (adres listeleri böyle yazılır). Taşınabilir yedek klasörü
# varsa arşiv adresi öne alınır: dosya internete çıkmadan oradan kopyalanır.
function Sort-Urls([string[]]$Urls) {
  if (-not @(Get-KitDirs).Count) { return $Urls }
  return @(@($Urls | Where-Object { Get-KitFile $_ }) + @($Urls | Where-Object { -not (Get-KitFile $_) }))
}

# 5 sn'lik https denemesi: internet yoksa kurulum dakikalarca beklemeden açıkça söyler
function Test-Online {
  if (@(Get-KitDirs).Count) { return $true }   # her şey yedek klasöründe
  if (-not $Curl) { return $true }
  foreach ($u in @('https://github.com/', 'https://huggingface.co/', 'https://pypi.org/simple/')) {
    if ((Run $Curl.Source (@('-sS', '-o', 'NUL', '-I', '--max-time', '5') + $CurlNet + @($u)) -TimeoutMs 15000) -eq 0) { return $true }
  }
  return $false
}
function Say-NetHint {
  Say '  İpucu: kurumsal/okul ağı (proxy) ya da antivirüs bağlantıyı engelliyor olabilir. Antivirüste powershell.exe ve curl.exe için izin ver ya da başka bir ağda dene.' '  Tip: a company/school network (proxy) or an antivirus may be blocking the connection. Allow powershell.exe and curl.exe in your antivirus, or try another network.'
}
function Say-AvHint([string]$Name) {
  if ($script:AvHinted) { return }
  $script:AvHinted = $true
  Say "  İpucu: $Name tekrar tekrar bozuk iniyor ya da sonradan değişiyor; antivirüs dosyayı değiştiriyor/karantinaya alıyor olabilir. Antivirüste %LOCALAPPDATA%\ColiezAutoCut klasörüne istisna ekleyip tekrar dene." "  Tip: $Name keeps arriving damaged or changes afterwards; an antivirus may be modifying or quarantining it. Add an exception for %LOCALAPPDATA%\ColiezAutoCut in your antivirus and try again."
}
function Say-NoInternet {
  Say 'İNTERNET YOK: sunuculara ulaşılamadı. Bağlantını kontrol edip kurulumu tekrar çalıştır; inmiş dosyalar saklanır.' 'NO INTERNET: the servers could not be reached. Check your connection and run the setup again; finished downloads are kept.'
  Say-NetHint
}

function Get-Sha256([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower() }
# Program ve arşivler (.zip/.exe/...) yalnızca SHA256 ile indirilir; -VerifiedByCaller: çağıran başka yolla doğrular (ör. Microsoft imzası)
function Test-NeedsSha([string]$Path) { return ($Path -match '\.(zip|exe|msi|7z|dll|whl|tar|gz|tgz|xz|bin|ps1)$') }

# Sırayla adresleri dener; .part dosyasına indirip (SHA256 verildiyse doğrulayıp) başarıda yerine taşır. Yalnızca https.
function Get-Url([string[]]$Urls, [string]$OutFile, [int]$MinBytes = 4096, [string]$Sha256 = '', [switch]$VerifiedByCaller) {
  if ($Sha256 -and $Sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw "geçersiz SHA256: $Sha256" }
  if ((Test-NeedsSha $OutFile) -and -not $Sha256 -and -not $VerifiedByCaller) {
    Say "    güvenlik: $(Split-Path -Leaf $OutFile) için doğrulama özeti yok, indirilmedi" "    security: no checksum for $(Split-Path -Leaf $OutFile), not downloaded"
    return $false
  }
  $Urls = @(Sort-Urls (@($Urls) | Where-Object { $_ }))
  foreach ($u in $Urls) {
    $kit = Get-KitFile $u
    if ($kit) {
      try {
        Copy-Item -LiteralPath $kit -Destination "$OutFile.kit" -Force
        if ((Get-Item -LiteralPath "$OutFile.kit").Length -ge $MinBytes -and (-not $Sha256 -or (Get-Sha256 "$OutFile.kit") -eq $Sha256.ToLower())) { Move-Item -LiteralPath "$OutFile.kit" $OutFile -Force; return $true }
      } catch { }
      Remove-Item -LiteralPath "$OutFile.kit" -Force -ErrorAction SilentlyContinue
      Say "    yedek klasöründeki $(Split-Path -Leaf $kit) bozuk, internetten iniliyor" "    $(Split-Path -Leaf $kit) in the backup folder is damaged, downloading instead"
    }
    if ($u -notlike 'https://*') { Say "    güvensiz adres atlandı ($u)" "    insecure address skipped ($u)"; continue }
    $part = "$OutFile.part"
    # arkada başka kaynak varken bir sitede uzun beklenmez; inen kısım sıradaki kaynakta kaldığı yerden sürer
    $tries = $(if ($Sha256 -and $u -eq $Urls[-1]) { 4 } else { 2 })
    for ($try = 1; $try -le $tries; $try++) {
      # SHA256 verilen dosya yarıda kaldıysa kaldığı yerden sürer (sonuç yine özetle doğrulanır); özetsiz olan baştan iner
      $resume = ($Sha256 -and $Curl -and (Test-Path -LiteralPath $part) -and (Get-Item -LiteralPath $part).Length -gt 0)
      if ($resume -and (Get-Sha256 $part) -eq $Sha256.ToLower()) { Move-Item $part $OutFile -Force; return $true }
      if (-not $resume) { Remove-Item $part -Force -ErrorAction SilentlyContinue }
      # ikinci deneme hemen değil, kısa bir bekleyişten sonra (kopan bağlantı toparlansın)
      if ($try -gt 1) { Start-Sleep -Seconds 5 }
      try {
        $viaWin = -not $Curl; $cc = 0
        if ($Curl) {
          # --retry tek başına artan bekleme kullanır (1, 2, 4, 8 sn); --speed-* takılan indirmeyi keser
          # $CurlNet: yalnızca https, sistem proxy'si, iptal denetimi esnek
          $a = @('-L', '--fail') + $CurlNet + @('--retry', '4', '--connect-timeout', '30', '--speed-limit', '2000', '--speed-time', '60', '-A', $UA, '-o', $part, $u)
          if ($resume) { $a = @('-C', '-') + $a }
          if ($Panel) { $a = @('-sS') + $a } else { $a = @('-#') + $a }
          $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
          $cc = 0
          try { & $Curl.Source @a; $cc = $LASTEXITCODE }
          catch {
            # curl hiç başlatılamadı (çoğunlukla antivirüs engeli): Windows'un kendi indiricisiyle dene
            $viaWin = $true
            Say '    curl çalıştırılamadı (antivirüs engelliyor olabilir), Windows indiricisiyle deneniyor' '    curl could not be started (an antivirus may be blocking it), trying the Windows downloader'
          } finally { $ErrorActionPreference = $old }
          if (-not $viaWin -and $cc -ne 0) {
            if (@(5, 6, 7, 28, 35, 52, 56) -contains $LASTEXITCODE) {
              Say '    İnternet bağlantısı kopmuş ya da çok yavaş görünüyor; tekrar deneniyor.' '    The internet connection looks down or very slow; retrying.'
            }
            # kaldığı yerden sürdürme kabul edilmediyse (33, 36, HTTP 416) yarım dosya atılır, baştan denenir
            if ($resume -and @(22, 33, 36) -contains $cc) { Remove-Item $part -Force -ErrorAction SilentlyContinue }
            throw "curl $cc"
          }
        }
        if ($viaWin) {
          $pp = $ProgressPreference; $ProgressPreference = 'SilentlyContinue'
          try { Invoke-WebRequest -Uri $u -OutFile $part -UseBasicParsing -UserAgent $UA } finally { $ProgressPreference = $pp }
        }
        if ((Get-Item $part).Length -lt $MinBytes) { throw 'dosya çok küçük' }
        if ($Sha256 -and (Get-Sha256 $part) -ne $Sha256.ToLower()) {
          Remove-Item $part -Force -ErrorAction SilentlyContinue
          if ($resume) { continue }   # yarım parça bozuk olabilir: aynı adresten bir kez de baştan
          Say "    özet (SHA256) uyuşmuyor, dosya silindi ($u)" "    checksum (SHA256) mismatch, file deleted ($u)"
          break   # aynı adresi tekrar denemenin anlamı yok: sıradaki adres
        }
        Move-Item $part $OutFile -Force
        return $true
      } catch {
        Say "    indirme olmadı ($u): $($_.Exception.Message)" "    download failed ($u): $($_.Exception.Message)"
        # sunucu "yok/izin yok" dediyse (HTTP 4xx) ısrar etmenin anlamı yok: sıradaki adres
        if ($cc -eq 22 -and -not $resume -and $try -ge 2) { break }
      }
    }
  }
  # internet gittiyse inen kısım durur: kurulum tekrar çalışınca kaldığı yerden sürer (bozuksa SHA256 yakalar)
  if (-not $Sha256) { Remove-Item "$OutFile.part" -Force -ErrorAction SilentlyContinue }
  return $false
}

# sabit sürümler + SHA256 (uv, ffmpeg, whisper.cpp, ggml modelleri, faster-whisper kilidi)
$script:CoreCache = $null
function Get-Core {
  if (-not $script:CoreCache) { $script:CoreCache = Get-Content (Join-Path $PSScriptRoot 'ai\core.json') -Raw -Encoding UTF8 | ConvertFrom-Json }
  return $script:CoreCache
}

function Get-Json([string]$Url) {
  try { return Invoke-RestMethod -Uri $Url -UseBasicParsing -UserAgent $UA -Headers @{ Accept = 'application/vnd.github+json' } } catch { return $null }
}

function Expand-Zip([string]$Zip, [string]$Dest) {
  Remove-Item $Dest -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  # System32\tar.exe (bsdtar) mutlak yolları ve '..' içeren girdileri reddeder
  if ($TarExe -and (Run $TarExe @('-xf', $Zip, '-C', $Dest)) -eq 0) { return }
  Expand-ZipSafe $Zip $Dest
}
# tar yoksa: her girdinin tam yolu hedef klasörün içinde mi diye bakarak açar (zip-slip koruması)
function Expand-ZipSafe([string]$Zip, [string]$Dest) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
  Remove-Item $Dest -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  $root = [IO.Path]::GetFullPath($Dest).TrimEnd('\') + '\'
  $z = [IO.Compression.ZipFile]::OpenRead($Zip)
  try {
    foreach ($e in $z.Entries) {
      $target = [IO.Path]::GetFullPath((Join-Path $root ($e.FullName -replace '/', '\')))
      if (-not $target.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "zip içinde güvensiz yol: $($e.FullName)" }
      if ($e.FullName.EndsWith('/') -or $e.FullName.EndsWith('\')) { New-Item -ItemType Directory -Force -Path $target | Out-Null; continue }
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
      [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $target, $true)
    }
  } finally { $z.Dispose() }
}

function Read-Ptr([string]$Name) {
  $f = Join-Path $RT $Name
  # tırnak içinde: elektrik kesilince boş (0 bayt) kalan dosyada Get-Content -Raw $null verir, .Trim() kurulumu durdururdu
  if (Test-Path $f) { return "$(Get-Content $f -Raw -Encoding UTF8)".Trim() }
  return ''
}
function Write-Ptr([string]$Name, [string]$Value) {
  [IO.File]::WriteAllText((Join-Path $RT $Name), $Value, (New-Object Text.UTF8Encoding $false))
}

# Panel bir sürümde sorun görüp eskisine döndüyse o sürümü bad.json'a yazar; o sürüm bir daha kurulmaz.
function Get-Bad([string]$Kind) {
  if (-not (Test-Path (Join-Path $RT 'bad.json'))) { return @() }
  try {
    $b = Get-Content (Join-Path $RT 'bad.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    return @($b.$Kind | Where-Object { $_ })
  } catch { return @() }
}

# ---------------------------------------------------------------- Hugging Face model önbelleği
# Kullanıcı klasörünün yolunda ASCII dışı harf varsa (ör. C:\Users\Çağrı) bazı kütüphaneler model dosyasını
# açamıyor; o durumda modeller ASCII bir klasöre iner ve yolu runtime\hf_home.txt'ye yazılır. Panel (main.js,
# studio.js, fw_transcribe.py) o klasörü DOĞRUDAN model önbelleği olarak kullanır (models--* klasörleri
# onun içinde): bu yüzden indirmede de HF_HUB_CACHE = o klasör (alt "hub" klasörü yok).
# Kullanıcı HF_HOME / HF_HUB_CACHE'i kendisi ayarladıysa ona dokunulmaz.
function Test-Ascii([string]$s) { return ($s -notmatch '[^\x00-\x7F]') }
function Get-HfDefault { return (Join-Path $env:USERPROFILE '.cache\huggingface') }
# ASCII adaylar (kullanıcıya özel ad, ör. hf-3fa9c01b2e): ProgramData, Public, en son C:\ColiezAutoCut-<kimlik>.
# Her biri: [üst klasör, model klasörü]. Paylaşılan klasörlerde başka bir kullanıcının açtığı/sahip olduğu klasör kullanılmaz.
function Get-UserTag {
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $h = [Security.Cryptography.SHA256]::Create()
  try { return (([BitConverter]::ToString($h.ComputeHash([Text.Encoding]::ASCII.GetBytes($sid))) -replace '-', '').Substring(0, 10).ToLower()) } finally { $h.Dispose() }
}
function Get-HfCandidates {
  $tag = Get-UserTag
  $c = @()
  $pd = $env:ProgramData
  if (-not $pd -or -not (Test-Ascii $pd)) { $pd = Join-Path $env:SystemDrive 'ProgramData' }
  $c += , @((Join-Path $pd 'ColiezAutoCut'), (Join-Path $pd "ColiezAutoCut\hf-$tag"))
  $pub = $env:PUBLIC
  if (-not $pub -or -not (Test-Ascii $pub)) { $pub = Join-Path $env:SystemDrive 'Users\Public' }
  $c += , @((Join-Path $pub 'ColiezAutoCut'), (Join-Path $pub "ColiezAutoCut\hf-$tag"))
  $own = Join-Path ($env:SystemDrive + '\') "ColiezAutoCut-$tag"
  $c += , @($own, (Join-Path $own 'hf'))
  return $c
}
# modellerin (models--*) bulunduğu klasör
function Get-HfHub {
  if ($env:HF_HUB_CACHE) { return $env:HF_HUB_CACHE }
  if ($env:HF_HOME) { return (Join-Path $env:HF_HOME 'hub') }
  $def = Get-HfDefault
  if (Test-Ascii $def) { return (Join-Path $def 'hub') }
  $p = Read-Ptr 'hf_home.txt'
  if ($p -and (Test-Path $p)) { return $p }
  return (Get-HfCandidates)[0][1]
}
function Test-Writable([string]$Dir) {
  try {
    $f = Join-Path $Dir ('.yazma-testi-' + [guid]::NewGuid().ToString('N'))
    [IO.File]::WriteAllText($f, 'x'); Remove-Item $f -Force
    return $true
  } catch { return $false }
}
# klasörün sahibi bu kullanıcı, Yöneticiler ya da SYSTEM mi
function Test-OwnerOk([string]$Dir) {
  try {
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $o = (Get-Acl -LiteralPath $Dir).GetOwner([Security.Principal.SecurityIdentifier]).Value
    return (@($me, 'S-1-5-32-544', 'S-1-5-18') -contains $o)
  } catch { return $false }
}
# erişimi yalnızca bu kullanıcı + Yöneticiler + SYSTEM'e indir (miras kaldırılır), sonra doğrula
function Set-PrivateAcl([string]$Dir) {
  if (-not $Icacls) { return $false }
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $null = Run $Icacls @($Dir, '/inheritance:r', '/grant:r', "*${me}:(OI)(CI)F", '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '/Q')
  try {
    foreach ($a in (Get-Acl -LiteralPath $Dir).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
      if ($a.AccessControlType -eq 'Allow' -and @($me, 'S-1-5-32-544', 'S-1-5-18') -notcontains $a.IdentityReference.Value) { return $false }
    }
    return $true
  } catch { return $false }
}
# model klasörünü hazırla: üst klasör ve kendisi güvenilir sahipte olmalı, erişim yalnızca bu kullanıcıya kısıtlanır
function Initialize-HfDir([string]$Parent, [string]$Dir) {
  try {
    $newParent = -not (Test-Path -LiteralPath $Parent)
    if ($newParent) { New-Item -ItemType Directory -Force -Path $Parent | Out-Null }
    if (-not (Test-OwnerOk $Parent)) { return $false }
    # kendi açtığımız üst klasör (C:\ColiezAutoCut-<kimlik>) de yalnızca bize ait olsun
    if ($newParent -and $Parent -match 'ColiezAutoCut-[0-9a-f]{10}$' -and -not (Set-PrivateAcl $Parent)) { return $false }
    if (-not (Test-Path -LiteralPath $Dir)) { New-Item -ItemType Directory -Force -Path $Dir | Out-Null }
    if (-not (Test-OwnerOk $Dir)) { return $false }
    if (-not (Set-PrivateAcl $Dir)) { return $false }
    return (Test-Writable $Dir)
  } catch { return $false }
}
function Set-HfHome {
  if ($env:HF_HUB_CACHE -or $env:HF_HOME) { return (Get-HfHub) }
  if (Test-Ascii (Get-HfDefault)) { return (Get-HfHub) }
  # daha önce hazırlanmış ve hâlâ güvenli klasör: yeniden indirme olmasın
  $prev = Read-Ptr 'hf_home.txt'
  $cands = @(Get-HfCandidates)
  # yalnızca bizim adlandırdığımız klasörler (başka bir klasörün izinlerine asla dokunulmaz)
  if ($prev -and $prev -match '\\(hf-[0-9a-f]{10}|ColiezAutoCut-[0-9a-f]{10}\\hf)$' -and (Test-Path -LiteralPath $prev)) { $cands = @(, @((Split-Path -Parent $prev), $prev)) + $cands }
  foreach ($c in $cands) {
    $h = $c[1]
    if (Initialize-HfDir $c[0] $h) {
      $env:HF_HOME = $h
      $env:HF_HUB_CACHE = $h
      try { Write-Ptr 'hf_home.txt' $h } catch { }
      return $h
    }
  }
  Say '  ⚠ ASCII model klasörü hazırlanamadı; varsayılan klasör kullanılıyor.' '  ⚠ Could not prepare an ASCII model folder; using the default folder.'
  return (Get-HfHub)
}
# faster-whisper konuşma modelleri (small, medium, large-v3-turbo) önbellekte var mı ($Hub: models--* klasörlerinin yeri)
# Altyazı modelleri: sabit Hugging Face sürümü (commit) + model.bin SHA256 (ai\core.json whisper_models).
# Doğrulama sonucu boyut+zaman damgasıyla saklanır: her çalıştırmada 3.5 GB yeniden okunmaz.
function Get-ModelBin([string]$Hub, $m) { return (Join-Path $Hub ("models--" + ($m.repo -replace '/', '--') + "\snapshots\" + $m.rev + "\model.bin")) }
function Test-WhisperPinned([string]$Hub) {
  if (-not $Hub -or -not (Test-Path $Hub)) { return $false }
  $wm = (Get-Core).whisper_models
  foreach ($p in $wm.PSObject.Properties) {
    $m = $p.Value; $bin = Get-ModelBin $Hub $m
    if (-not (Test-Path -LiteralPath $bin)) { return $false }
    $it = Get-Item -LiteralPath $bin
    if ($it.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      # HF önbelleği sembolik bağ kullandıysa (geliştirici modu) asıl dosya blobs\ altında
      $tg = [string](@($it.Target) | Select-Object -First 1)
      $it = $(if ($tg) { Get-Item -LiteralPath ([IO.Path]::GetFullPath([IO.Path]::Combine((Split-Path $bin), $tg))) -ErrorAction SilentlyContinue })
    }
    if (-not $it -or [int64]$it.Length -ne [int64]$m.size) { return $false }
    $stamp = "$($m.sha256)|$($it.Length)|$($it.LastWriteTimeUtc.Ticks)"
    $sf = Join-Path $RT ("model-ok-" + $p.Name + '.txt')
    if ((Test-Path $sf) -and "$(Get-Content $sf -Raw)".Trim() -eq $stamp) { continue }
    if ((Get-FileHash -LiteralPath $it.FullName -Algorithm SHA256).Hash.ToLower() -ne $m.sha256) {
      Say "  ⚠ $($p.Name) modeli doğrulanamadı (SHA256), yeniden indirilecek" "  ⚠ the $($p.Name) model failed verification (SHA256), it will be downloaded again"
      return $false
    }
    Set-Content -LiteralPath $sf -Value $stamp -Encoding ASCII
    # adıyla yükleyen kod (panel) internetsizken de bulsun: refs\main sabit sürümü göstersin
    $ref = Join-Path $Hub ("models--" + ($m.repo -replace '/', '--') + "\refs\main")
    if (-not (Test-Path $ref)) { New-Item -ItemType Directory -Force -Path (Split-Path $ref) | Out-Null; [IO.File]::WriteAllText($ref, $m.rev) }
  }
  return $true
}
function Get-WhisperHave([string]$Hub) {
  $got = @{}
  if (-not $Hub -or -not (Test-Path $Hub)) { return $got }
  foreach ($d in @(Get-ChildItem $Hub -Directory -ErrorAction SilentlyContinue)) {
    if ($d.Name -match 'faster-whisper-(small|medium|large-v3-turbo)$' -and
        @(Get-ChildItem (Join-Path $d.FullName 'snapshots') -Recurse -Filter 'model.bin' -ErrorAction SilentlyContinue).Count) { $got[$Matches[1]] = 1 }
  }
  return $got
}
function Test-WhisperModels([string]$Hub) { return ((Get-WhisperHave $Hub).Count -ge 3) }
# Eksik konuşma modellerinin yeri (GB; üçü birden ~3.5): inmiş olanlar bir daha sayılmaz
function Get-WhisperNeed([string]$Hub) {
  $have = Get-WhisperHave $Hub; $miss = 0.0; $all = 0.0
  foreach ($p in (Get-Core).whisper_models.PSObject.Properties) {
    $n = [double]$p.Value.size; $all += $n
    if (-not $have.ContainsKey(($p.Value.repo -replace '^.*faster-whisper-', ''))) { $miss += $n }
  }
  return $(if ($all) { 3.5 * $miss / $all } else { 3.5 })
}

# ---------------------------------------------------------------- disk ön kontrolü (setup-runtime kısmı)
# Sürücü harfi -> gereken GB: faster-whisper ortamı + uv önbelleği, ffmpeg, konuşma modelleri (~3.5 GB, HF sürücüsünde)
# ---------------------------------------------------------------- VC++ çalışma zamanı (ctranslate2/onnxruntime (altyazı), llama.cpp için)
# setup-runtime.ps1 ilk iş kurar (altyazı motoru da ister); setup-ai.ps1 tekrar dener.
# Python'un kendisi: uv'nin istediği arşiv önce kendi yedeğimizden iner, uv onu yerel klasörden kurar (uv kendi içindeki
# SHA256 ile bir kez daha doğrular). Yedek de olmazsa uv resmi adresinden dener.
function Set-PythonSource([string]$Ver) {
  $env:UV_PYTHON_INSTALL_MIRROR = $null
  $p = (Get-Core).python.$Ver
  if (-not $p) { return }
  $full = [regex]::Match($p.path, 'cpython-(\d+\.\d+\.\d+)').Groups[1].Value
  if (Test-Path (Join-Path $RT "python\cpython-$full-windows-x86_64-none\python.exe")) { return }
  $root = Join-Path $RT 'cache\python'
  $f = Join-Path $root ($p.path -replace '/', '\')
  New-Item -ItemType Directory -Force -Path (Split-Path $f) | Out-Null
  if (-not (Test-Path -LiteralPath $f) -or (Get-Sha256 $f) -ne $p.sha256) {
    Say "  Python $full indiriliyor..." "  Downloading Python $full..."
    if (-not (Get-Url @($p.url, ($MirrorBase + $p.asset)) $f -Sha256 $p.sha256)) { return }
  }
  $env:UV_PYTHON_INSTALL_MIRROR = ([Uri]$root).AbsoluteUri.TrimEnd('/')
}
$script:VcReason = ''
function Test-Vc {
  $k = 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64'
  $p = Get-ItemProperty $k -ErrorAction SilentlyContinue
  if ($p) {
    # sürüm demet olarak karşılaştırılır (15.0 da 14.40'tan yenidir)
    try { return ($p.Installed -eq 1 -and (New-Object Version ([int]$p.Major), ([int]$p.Minor)) -ge (New-Object Version 14, 40)) } catch { return $false }
  }
  # kayıt yoksa (taşınabilir/özel kurulumlar): System32'de DLL'ler var mı ve msvcp140.dll en az 14.40 mı
  $s = Join-Path $env:WINDIR 'System32'
  $m = Join-Path $s 'msvcp140.dll'
  if (-not (Test-Path (Join-Path $s 'vcruntime140_1.dll')) -or -not (Test-Path $m)) { return $false }
  try {
    $v = (Get-Item $m).VersionInfo
    return ((New-Object Version $v.FileMajorPart, $v.FileMinorPart) -ge (New-Object Version 14, 40))
  } catch { return $false }
}
function Say-VcManual {
  Say '  ⚠ Yönetici onayı gerekli; Microsoft VC++ elle kurulmalı: https://aka.ms/vs/17/release/vc_redist.x64.exe (kurup bu kurulumu tekrar çalıştır).' '  ⚠ Administrator approval is required; install Microsoft VC++ manually: https://aka.ms/vs/17/release/vc_redist.x64.exe (then run this setup again).'
}
$VcSigner = 'CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US'
function Install-Vc {
  if (Test-Vc) { Say '  ✔ zaten kurulu' '  ✔ already installed'; return $true }
  # az önce (aynı kurulumun önceki adımında) izin penceresi reddedildiyse ikinci kez sorulmaz
  $dm = Join-Path $RT 'vc_declined.txt'
  if ((Test-Path $dm) -and ((Get-Date) - (Get-Item $dm).LastWriteTime).TotalMinutes -lt 30) {
    $script:VcReason = 'declined'; Say '  ⚠ VC++ izni az önce reddedildi; tekrar sorulmadı.' '  ⚠ VC++ permission was just declined; not asking again.'; return $false
  }
  # her çalıştırmada rastgele adlı yeni klasör (önceden hazırlanmış bir dosya yerine geçemesin)
  $dir = Join-Path ([IO.Path]::GetTempPath()) ('coliez-vc-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  $exe = Join-Path $dir 'vc_redist.x64.exe'
  $fs = $null
  try {
    # Microsoft'un kalıcı adresi zamanla yeni sürüm verir: sabit SHA256 yerine Microsoft imzası doğrulanır
    # (yıllar sonra Microsoft imzası değişir ya da adres başka dosya verirse kendi arşivimizdeki kopya denenir)
    $signed = $false
    foreach ($u in @(Sort-Urls @('https://aka.ms/vs/17/release/vc_redist.x64.exe', ($MirrorBase + 'vc_redist.x64.exe')))) {
      if (-not (Get-Url @($u) $exe 1000000 -VerifiedByCaller)) { continue }
      # imza kontrolünden çalıştırmaya kadar dosya yalnızca okunabilir açık tutulur: arada değiştirilemez/yerine konamaz
      $fs = [IO.File]::Open($exe, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
      $sig = Get-AuthenticodeSignature -LiteralPath $exe
      if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate -and $sig.SignerCertificate.Subject -eq $VcSigner) { $signed = $true; break }
      Say '  ⚠ imza doğrulanamadı' '  ⚠ signature check failed'
      $fs.Dispose(); $fs = $null
      Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue
    }
    if (-not $signed) { return $false }
    Say '  Windows izin isteyebilir (Evet de).' '  Windows may ask for permission (choose Yes).'
    # onay penceresi reddedilirse ya da yönetici hesabı yoksa Start-Process hata verir
    try { $p = Start-Process -FilePath $exe -ArgumentList '/install', '/quiet', '/norestart' -Verb RunAs -Wait -PassThru }
    catch {
      # izin penceresinde Hayır dendi ya da yönetici hesabı yok
      $script:VcReason = 'declined'
      try { Write-Ptr 'vc_declined.txt' (Get-Date).ToString('s') } catch { }
      Say '  ⚠ Windows izin penceresinde "Hayır" dendi (ya da yönetici izni yok); VC++ kurulmadı.' '  ⚠ "No" was chosen in the Windows permission prompt (or there is no administrator permission); VC++ was not installed.'
      Say-VcManual; return $false
    }
    if ((Test-Vc) -or ($p.ExitCode -in 0, 1638, 3010)) { return $true }
    switch ($p.ExitCode) {
      1602 { $script:VcReason = 'declined'; try { Write-Ptr 'vc_declined.txt' (Get-Date).ToString('s') } catch { }; Say '  ⚠ VC++ kurulumu iptal edildi.' '  ⚠ The VC++ installation was cancelled.' }
      1618 { $script:VcReason = 'busy'; Say '  ⚠ Windows başka bir kurulumla meşgul (Windows Update vb.). O bitince kurulumu tekrar çalıştır.' '  ⚠ Windows is busy with another installation (Windows Update etc.). Run the setup again once it finishes.' }
      default { $script:VcReason = "code:$($p.ExitCode)"; Say "  ⚠ VC++ kurulumu $($p.ExitCode) koduyla bitti." "  ⚠ The VC++ installation ended with code $($p.ExitCode)." }
    }
    Say-VcManual
    return $false
  } finally {
    if ($fs) { $fs.Dispose() }
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# Sürücü harfi ('C:') ya da ağ klasörüyse ''
function Get-DriveKey([string]$Path) { if ($Path -match '^[A-Za-z]:') { return $Path.Substring(0, 2).ToUpperInvariant() } return '' }
# Boş bayt; ölçülemiyorsa (ağ klasörü) -1
function Get-FreeBytes([string]$Path) {
  $k = Get-DriveKey $Path
  if (-not $k) { return -1 }
  try { return [double](Get-PSDrive -Name $k.TrimEnd(':') -ErrorAction Stop).Free } catch { return -1 }
}
function Get-CoreNeed {
  $need = @{}
  $rtd = Get-DriveKey $RT
  if (-not $rtd) { return $need }   # ağ klasörü: ölçülemez, denetim atlanır
  $a = 0.3
  $py = Read-Ptr 'python.txt'; if (-not $py -or -not (Test-Path $py)) { $a += 1.2 }
  $ff = Read-Ptr 'ffmpeg.txt'; if (-not $ff -or -not (Test-Path $ff)) { $a += 0.4 }
  $need[$rtd] = $a
  $hf = Get-HfHub
  $wn = Get-WhisperNeed $hf
  if ($wn -gt 0) {
    $hd = Get-DriveKey $hf
    if (-not $hd) { return $need }
    if ($need.ContainsKey($hd)) { $need[$hd] += $wn } else { $need[$hd] = $wn }
  }
  return $need
}
function Get-FreeGB([string]$Drive) {
  try { return [math]::Round((Get-PSDrive -Name $Drive.TrimEnd(':') -ErrorAction Stop).Free / 1073741824, 1) } catch { return -1 }
}
