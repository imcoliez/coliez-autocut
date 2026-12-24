# Taşınabilir yedek klasörü hazırlar: GitHub'daki her kurulum parçası + kurulum dosyası + kaynak kod, tek klasörde.
#   powershell -ExecutionPolicy Bypass -File tools\yedek_klasoru.ps1 "D:\Coliez Studio Yedek"
# Klasör harici diske konursa internet ya da GitHub olmadan da kurulum yapılır: içindeki ColiezStudioKurulum.exe çalıştırılır.
# Kaldığı yerden sürer; her dosya GitHub'ın verdiği SHA256 özetiyle doğrulanır.
param([Parameter(Mandatory = $true)][string]$Hedef, [string]$Repo = 'imcoliez/coliez-studio')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Hedef = (New-Item -ItemType Directory -Force -Path $Hedef).FullName   # göreli yol verilse de aşağıdaki .NET yazımları doğru klasöre gider
$ua = @{ 'User-Agent' = 'ColiezStudio' }
$files = @()
foreach ($r in @("https://api.github.com/repos/$Repo/releases/tags/ai-1", "https://api.github.com/repos/$Repo/releases/latest")) {
  $files += @((Invoke-RestMethod -Uri $r -Headers $ua).assets | ForEach-Object { [pscustomobject]@{ ad = $_.name; boy = [int64]$_.size; ozet = ($_.digest -replace '^sha256:', ''); url = $_.browser_download_url } })
}
# aynı içerik iki adla duruyorsa (fw__x.whl ve x.whl) yalnızca kurulumun kullandığı alınır
$files = @($files | Where-Object { $_.ad -notlike '*.whl' -or $_.ad -like 'fw__*' })
$bad = @(); $i = 0
foreach ($f in $files) {
  $i++; $p = Join-Path $Hedef $f.ad
  if ((Test-Path -LiteralPath $p) -and (Get-Item -LiteralPath $p).Length -eq $f.boy -and (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash -eq $f.ozet) { continue }
  Write-Host "[$i/$($files.Count)] $($f.ad)"
  & curl.exe -L --fail -sS --retry 8 --retry-delay 5 -C - -o "$p.part" $f.url
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath "$p.part" -Force -ErrorAction SilentlyContinue; & curl.exe -L --fail -sS --retry 8 --retry-delay 5 -o "$p.part" $f.url }
  if ((Test-Path -LiteralPath "$p.part") -and (Get-FileHash -LiteralPath "$p.part" -Algorithm SHA256).Hash -eq $f.ozet) { Move-Item -LiteralPath "$p.part" $p -Force }
  else { Remove-Item -LiteralPath "$p.part" -Force -ErrorAction SilentlyContinue; $bad += $f.ad; Write-Host "    OLMADI: $($f.ad)" }
}
if ($bad.Count) { Write-Host "EKSİK: $($bad -join ', ')"; exit 1 }
& curl.exe -L --fail -sS -o (Join-Path $Hedef 'kaynak-kod.zip') "https://github.com/$Repo/archive/refs/heads/main.zip"
if ($LASTEXITCODE -ne 0) { Write-Host 'EKSİK: kaynak-kod.zip'; exit 1 }
[IO.File]::WriteAllText((Join-Path $Hedef 'yedek.json'), (@{ tarih = (Get-Date).ToString('s'); dosyalar = $files } | ConvertTo-Json -Depth 4))
[IO.File]::WriteAllText((Join-Path $Hedef 'BENİ OKU.txt'), "Coliez Studio taşınabilir yedeği.`r`nKurmak için bu klasördeki ColiezStudioKurulum.exe dosyasını çalıştır. İnternet gerekmez.`r`nKlasörün adını değiştirme.`r`n", (New-Object Text.UTF8Encoding $true))
Write-Host "TAMAM: $($files.Count) dosya, $([math]::Round(($files | Measure-Object boy -Sum).Sum / 1GB, 1)) GB -> $Hedef"
