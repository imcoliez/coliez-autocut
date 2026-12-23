# Karelerdeki onden gorunen yuzleri bulur. Windows 10 ve 11'in kendi yuz bulucusu kullanilir: indirme ve internet gerekmez.
#   -List : satir basina bir resim yolu (UTF-8). Cikti: satir basina JSON {"i":sira,"faces":[[x,y,w,h]..]} (0..1)
# Bulucu yoksa (Windows N surumu, eski Windows) hata koduyla biter; panel yuz bilgisi olmadan devam eder.
param([Parameter(Mandatory = $true)][string]$List)
$ErrorActionPreference = 'Stop'
try {
  [Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [void][Windows.Media.FaceAnalysis.FaceDetector, Windows.Media.FaceAnalysis, ContentType = WindowsRuntime]
  [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  [void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  $asTask = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  function Wait-Op($Op, [type]$Type) {
    $t = $asTask.MakeGenericMethod($Type).Invoke($null, @($Op))
    if (-not $t.Wait(20000)) { throw 'zaman asimi' }
    return , $t.Result
  }
  $det = Wait-Op ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector])
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
$i = -1
foreach ($f in [IO.File]::ReadAllLines($List)) {
  $i++
  $faces = @(); $st = $null
  try {
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f)) ([Windows.Storage.StorageFile])
    $st = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($st)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $gray = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bmp, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
    $W = [double]$gray.PixelWidth; $H = [double]$gray.PixelHeight
    foreach ($d in (Wait-Op ($det.DetectFacesAsync($gray)) ([System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]]))) {
      $b = $d.FaceBox
      $faces += '[{0:0.0000},{1:0.0000},{2:0.0000},{3:0.0000}]' -f ($b.X / $W), ($b.Y / $H), ($b.Width / $W), ($b.Height / $H)
    }
    $gray.Dispose(); $bmp.Dispose()
  } catch { }   # okunamayan kare yuzsuz sayilir
  finally { if ($st) { $st.Dispose() } }
  [Console]::Out.WriteLine('{"i":' + $i + ',"faces":[' + ($faces -join ',') + ']}')
}
exit 0
