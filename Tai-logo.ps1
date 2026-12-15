$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Drawing
$apps = [ordered]@{vcb=561433133;mb=1205807363;tpb=450464147;zlp=1112407590;momo=918751511}
foreach ($entry in $apps.GetEnumerator()) {
  $temp = [IO.Path]::GetTempFileName()
  try {
    $result = Invoke-RestMethod -Uri ('https://itunes.apple.com/lookup?country=vn&id=' + $entry.Value) -TimeoutSec 25
    $app = $result.results | Where-Object { $_.trackId -eq $entry.Value } | Select-Object -First 1
    if (!$app -or !$app.artworkUrl512) { throw 'App Store artwork not found' }
    $uri = [uri]$app.artworkUrl512
    if ($uri.Scheme -ne 'https' -or !$uri.Host.EndsWith('.mzstatic.com')) { throw 'Unexpected artwork host' }
    Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $temp -TimeoutSec 30
    $source = [Drawing.Image]::FromFile($temp)
    try {
      $image = New-Object Drawing.Bitmap 128,128
      try {
        $graphics = [Drawing.Graphics]::FromImage($image)
        try { $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; $graphics.DrawImage($source,0,0,128,128) } finally { $graphics.Dispose() }
        $dest = Join-Path $PSScriptRoot ('logo-' + $entry.Key + '.png'); $image.Save($dest, [Drawing.Imaging.ImageFormat]::Png)
      } finally { $image.Dispose() }
    } finally { $source.Dispose() }
    Write-Host ('OK: ' + $app.trackName) -ForegroundColor Green
  } catch { Write-Warning ($entry.Key + ': ' + $_.Exception.Message) }
  finally { Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue }
}
Write-Host 'Upload the 8 application files plus any generated logo-*.png files to GitHub. Do not upload personal financial data.'
