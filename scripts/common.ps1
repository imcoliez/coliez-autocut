# Coliez AutoCut - kurulum betiklerinin ortak yardimcilari (setup-runtime.ps1 ve update-extension.ps1 nokta ile yukler).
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
$ExtDir = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $RT | Out-Null
$UA = 'ColiezAutoCut-Setup'
$env:PYTHONUTF8 = '1'          # Python çıktısı her kullanıcı adında (Türkçe, Çince...) UTF-8 olsun
$env:PYTHONIOENCODING = 'utf-8'
$Curl = Get-Command curl.exe -ErrorAction SilentlyContinue

# Yerel bir programı çalıştırır; çıktıyı $script:Out'a koyar, çıkış kodunu döndürür.
function Run([string]$Exe, [string[]]$Argv, [switch]$Show) {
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

# Sırayla adresleri dener; .part dosyasına indirip başarıda yerine taşır.
function Get-Url([string[]]$Urls, [string]$OutFile, [int]$MinBytes = 4096) {
  foreach ($u in $Urls) {
    if (-not $u) { continue }
    $part = "$OutFile.part"
    for ($try = 1; $try -le 2; $try++) {
      Remove-Item $part -Force -ErrorAction SilentlyContinue
      try {
        if ($Curl) {
          $a = @('-L', '--fail', '--retry', '3', '--retry-delay', '3', '--connect-timeout', '30', '-A', $UA, '-o', $part, $u)
          if ($Panel) { $a = @('-sS') + $a } else { $a = @('-#') + $a }
          $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
          try { & $Curl.Source @a } finally { $ErrorActionPreference = $old }
          if ($LASTEXITCODE -ne 0) { throw "curl $LASTEXITCODE" }
        } else {
          Invoke-WebRequest -Uri $u -OutFile $part -UseBasicParsing -UserAgent $UA
        }
        if ((Get-Item $part).Length -lt $MinBytes) { throw 'dosya çok küçük' }
        Move-Item $part $OutFile -Force
        return $true
      } catch {
        Say "    indirme olmadı ($u): $($_.Exception.Message)" "    download failed ($u): $($_.Exception.Message)"
      }
    }
  }
  Remove-Item "$OutFile.part" -Force -ErrorAction SilentlyContinue
  return $false
}

function Get-Json([string]$Url) {
  try { return Invoke-RestMethod -Uri $Url -UseBasicParsing -UserAgent $UA -Headers @{ Accept = 'application/vnd.github+json' } } catch { return $null }
}

function Expand-Zip([string]$Zip, [string]$Dest) {
  Remove-Item $Dest -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  $tar = Get-Command tar.exe -ErrorAction SilentlyContinue
  if ($tar -and (Run $tar.Source @('-xf', $Zip, '-C', $Dest)) -eq 0) { return }
  Expand-Archive -Path $Zip -DestinationPath $Dest -Force
}

function Read-Ptr([string]$Name) {
  $f = Join-Path $RT $Name
  if (Test-Path $f) { return (Get-Content $f -Raw -Encoding UTF8).Trim() }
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
