'use strict';
// node --test tests/setupsafe.test.js : kurulum betiklerinin sorunlu durumlari (bos isaret dosyasi, yedek klasoru, disk dolu, imza).
// Gercek kurulum calismaz, internete cikilmaz: islevler gecici bir LOCALAPPDATA icinde tek tek denenir.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..'), WIN = { skip: process.platform !== 'win32' };
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

function runPs(body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez kurulum ğ-'));
  try {
    const file = path.join(dir, 't.ps1');
    const q = (p) => "'" + p.replace(/'/g, "''") + "'";
    fs.writeFileSync(file, '\uFEFF' + [
      "$ErrorActionPreference = 'Stop'",
      `. ${q(path.join(ROOT, 'scripts', 'common.ps1'))}`,
      // setup-ai.ps1 calistirilmaz, yalnizca adi verilen islevleri alinir
      `$ast = [Management.Automation.Language.Parser]::ParseFile(${q(path.join(ROOT, 'scripts', 'setup-ai.ps1'))}, [ref]$null, [ref]$null)`,
      'function Get-AiFunction([string]$n) { $ast.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $n }, $true).Extent.Text }',
      body
    ].join('\r\n'), 'utf8');
    const r = cp.spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', windowsHide: true, env: Object.assign({}, process.env, { LOCALAPPDATA: dir }) });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('a pointer or stamp file emptied by a power cut does not stop the setup', WIN, () => {
  const out = runPs(`
    [IO.File]::WriteAllText((Join-Path $RT 'python.txt'), '')
    "PTR=[$(Read-Ptr 'python.txt')]"
    Write-Ptr 'python.txt' ' C:\\a b\\python.exe '
    "DOLU=[$(Read-Ptr 'python.txt')]"
    foreach ($n in 'Get-Len', 'Get-OkStamp', 'Set-OkMarker', 'Test-Executable', 'Test-Downloaded') { Invoke-Expression (Get-AiFunction $n) }
    function Get-Sha($p) { return (Get-Sha256 $p[0]).ToUpper() }
    $dest = Join-Path $RT 'm.gguf'; [IO.File]::WriteAllText($dest, 'model'); [IO.File]::WriteAllText("$dest.ok", '')
    $f = [pscustomobject]@{ dest = 'm.gguf'; size = 5; sha256 = (Get-Sha256 $dest); kind = '' }
    "MODEL=$(Test-Downloaded $f)"`);
  assert.match(out, /PTR=\[\]/);
  assert.match(out, /DOLU=\[C:\\a b\\python\.exe\]/);
  assert.match(out, /MODEL=True/);
});

test('a big file kept whole in the backup folder is copied, not downloaded in pieces', WIN, () => {
  const out = runPs(`
    foreach ($n in 'Get-Len', 'Get-Sources', 'New-Pieces', 'Join-Tmp') { Invoke-Expression (Get-AiFunction $n) }
    $SplitMin = 100; $MaxPieces = 4; $Man = [pscustomobject]@{ mirror = $MirrorBase }
    $kit = Join-Path $RT 'kit.bin'; [IO.File]::WriteAllText($kit, 'x' * 400)
    $script:HasKit = $true
    function Get-KitDirs { if ($script:HasKit) { return @($RT) } return @() }
    function Get-KitFile([string]$u) { if ($script:HasKit -and $u -eq ($MirrorBase + 'kit.bin')) { return $kit } return '' }
    function New-File { [pscustomobject]@{ dest = 'speech.onnx'; size = 400; parts = 0; urls = @('https://example.invalid/kit.bin', ($MirrorBase + 'kit.bin')) } }
    $src = Get-Sources (New-File)
    $pc = New-Pieces $src[0]
    "PARCA=$(@($src[0]).Count) HAZIR=$($pc[0].Done)"
    $script:HasKit = $false
    $src = Get-Sources (New-File)
    "INTERNET=$(@($src[0]).Count)"`);
  assert.match(out, /PARCA=1 HAZIR=True/);
  assert.match(out, /INTERNET=4/);
});

test('VC++: when the Microsoft address gives a file with another signature, our own copy is tried', WIN, () => {
  const out = runPs(`
    $script:Tried = @(); $script:Started = 0
    function Test-Vc { return $false }
    function Get-Url([string[]]$Urls, [string]$OutFile, [int]$MinBytes, [switch]$VerifiedByCaller) { $script:Tried += ($Urls -join ","); [IO.File]::WriteAllText($OutFile, 'sahte'); return $true }
    function Start-Process { $script:Started++; return [pscustomobject]@{ ExitCode = 0 } }
    function Get-AuthenticodeSignature([string]$LiteralPath) {
      $who = $(if ($script:GoodAt -eq $script:Tried.Count) { $VcSigner } else { 'CN=Baska' })
      return [pscustomobject]@{ Status = 'Valid'; SignerCertificate = [pscustomobject]@{ Subject = $who } }
    }
    $script:GoodAt = 2; $r = Install-Vc
    "YEDEK=$r DENEME=$($script:Tried.Count) CALISAN=$($script:Started)"
    $script:Tried = @(); $script:Started = 0; $script:GoodAt = 9; $r = Install-Vc
    "SAHTE=$r DENEME=$($script:Tried.Count) CALISAN=$($script:Started)"`);
  assert.match(out, /YEDEK=True DENEME=2 CALISAN=1/);
  assert.match(out, /SAHTE=False DENEME=2 CALISAN=0/);
});

test('drive letter i: works on Turkish Windows', WIN, () => {
  const out = runPs(`[Threading.Thread]::CurrentThread.CurrentCulture = 'tr-TR'; "SURUCU=$([int][char](Get-DriveKey 'i:\\x')[0])"`);
  assert.match(out, /SURUCU=73\b/);
});

test('a full disk (curl 23) keeps the downloaded part', () => {
  const s = fs.readFileSync(path.join(ROOT, 'scripts', 'setup-ai.ps1'), 'utf8');
  assert.match(s, /Switch-Source \$j "curl \$r" \(\$net -or \$r -eq '23'\)/);
});

test('scripts stay readable for PowerShell 5.1: BOM and no syntax error', WIN, () => {
  const names = ['common.ps1', 'setup-ai.ps1', 'setup-runtime.ps1'];
  for (const n of names) assert.equal(fs.readFileSync(path.join(ROOT, 'scripts', n)).slice(0, 3).toString('hex'), 'efbbbf', n);
  const dir = path.join(ROOT, 'scripts').replace(/'/g, "''");
  const out = runPs(names.map((n) => `$e = $null; [void][Management.Automation.Language.Parser]::ParseFile('${dir}\\${n}', [ref]$null, [ref]$e); "${n}=$(@($e).Count)"`).join('\r\n'));
  for (const n of names) assert.ok(out.includes(n + '=0'), out);
});

test('extension folder with # in its path: main.js and boot.js decode it fully', () => {
  for (const f of ['main.js', 'boot.js']) {
    const s = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    assert.match(s, /decodeURIComponent\((?:cep|window\.__adobe_cep__)\.getSystemPath\('extension'\)\)/, f);
    assert.doesNotMatch(s, /decodeURI\(/, f);
  }
});

test('yarım inen dosya boş yer hesabına ikinci kez sayılmaz', WIN, () => {
  const out = runPs(`
    Invoke-Expression (Get-AiFunction 'Get-PartBytes')
    New-Item -ItemType Directory -Force -Path (Join-Path $RT 'm') | Out-Null
    $f = [pscustomobject]@{ dest = 'm/x.gguf'; size = 1000 }
    "YOK=$(Get-PartBytes $f)"
    [IO.File]::WriteAllText((Join-Path $RT 'm\\x.gguf.s0.p1'), 'x' * 300); [IO.File]::WriteAllText((Join-Path $RT 'm\\x.gguf.s0.p2.tmp'), 'x' * 100); [IO.File]::WriteAllText((Join-Path $RT 'm\\y.gguf.s0.p1'), 'x' * 50)
    "VAR=$(Get-PartBytes $f)"
    [IO.File]::WriteAllText((Join-Path $RT 'm\\x.gguf.s1.p1'), 'x' * 900)
    "UST=$(Get-PartBytes $f)"`);
  assert.match(out, /YOK=0\b/); assert.match(out, /VAR=400\b/); assert.match(out, /UST=1000\b/);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'setup-ai.ps1'), 'utf8'), /\$room = .*Get-PartBytes \$f/);
});

test('"Tekrar dene": reddedilen VC++ izni yeni kurulumda yeniden sorulur', WIN, () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'setup-runtime.ps1'), 'utf8'), a = src.indexOf("Remove-Item -LiteralPath (Join-Path $RT 'vc_declined.txt')"), b = src.indexOf('if (-not (Install-Vc))');
  assert.ok(a > 0 && a < b);
  const out = runPs(`
    function Test-Vc { return $false }
    $script:Asked = 0
    function Get-Url { $script:Asked++; return $false }
    Write-Ptr 'vc_declined.txt' 'x'
    [void](Install-Vc); "ONCE=$($script:Asked)"
    ${src.slice(a, src.indexOf('\n', a)).trim()}
    [void](Install-Vc); "SONRA=$($script:Asked)"`);
  assert.match(out, /ONCE=0\b/); assert.match(out, /SONRA=2\b/);
});

test('disk space: only the speech models that are missing are counted', WIN, () => {
  const out = runPs(`
    $script:Hub = Join-Path $RT 'hub'
    function Get-HfHub { return $script:Hub }
    function Show-Need($n) { "$n=$([math]::Round((@((Get-CoreNeed).Values) | Measure-Object -Sum).Sum, 1).ToString([Globalization.CultureInfo]::InvariantCulture))" }
    Show-Need 'HIC'
    foreach ($m in 'small', 'large-v3-turbo', 'medium') {
      $d = Join-Path $script:Hub "models--x--faster-whisper-$m\\snapshots\\1"; New-Item -ItemType Directory -Force -Path $d | Out-Null
      [IO.File]::WriteAllText((Join-Path $d 'model.bin'), 'x')
      Show-Need $m
    }`), n = (k) => +new RegExp(`^${k}=(.+)$`, 'm').exec(out)[1];
  const all = n('HIC'), none = n('medium');
  assert.ok(Math.abs(all - none - 3.5) < 0.11, out);
  assert.ok(n('small') < all - 0.3 && n('small') > none + 2.5, out);
  assert.ok(n('large-v3-turbo') < none + 1.7 && n('large-v3-turbo') > none + 1.2, out);
});
