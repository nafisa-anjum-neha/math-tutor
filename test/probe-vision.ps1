# Probe A: can pollinations accept an image with different model names?
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('C:\Users\neha2\math-tutor\test\problem.png')
$w = 500; $h = [int]($src.Height * $w / $src.Width)
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.DrawImage($src, 0, 0, $w, $h)
$ms = New-Object System.IO.MemoryStream
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]75)
$bmp.Save($ms, $enc, $ep)
$smallB64 = [Convert]::ToBase64String($ms.ToArray())
$src.Dispose(); $bmp.Dispose(); $g.Dispose(); $ms.Dispose()

$dataUrl = "data:image/jpeg;base64,$smallB64"

foreach ($model in @('openai', 'openai-fast', 'openai-large')) {
  $payload = @{
    model    = $model
    messages = @(
      @{ role = 'user'; content = @(
        @{ type = 'text'; text = 'What does this image say? Then solve it.' }
        @{ type = 'image_url'; image_url = @{ url = $dataUrl } }
      ) }
    )
  } | ConvertTo-Json -Depth 8
  try {
    $resp = Invoke-WebRequest -Uri 'https://text.pollinations.ai/openai' -Method POST `
      -ContentType 'application/json' -Body $payload -UseBasicParsing -TimeoutSec 60
    $j = $resp.Content | ConvertFrom-Json
    Write-Host "== model '$model' : SUCCESS"
    Write-Host ("   REPLY: " + $j.choices[0].message.content)
  } catch {
    $r = $_.Exception.Response
    if ($r) {
      $sr = New-Object System.IO.StreamReader($r.GetResponseStream())
      $b = $sr.ReadToEnd()
      if ($b.Length -gt 300) { $b = $b.Substring(0, 300) }
      Write-Host "== model '$model' : FAILED $([int]$r.StatusCode) $b"
    } else {
      Write-Host "== model '$model' : FAILED $($_.Exception.Message)"
    }
  }
}
