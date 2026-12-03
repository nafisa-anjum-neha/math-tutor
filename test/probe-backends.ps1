# Probe keyless / already-authenticated AI backends with a real math image
Add-Type -AssemblyName System.Drawing

# Build a small JPEG version of the problem image (to avoid 413 payload errors)
$src = [System.Drawing.Image]::FromFile('C:\Users\neha2\math-tutor\test\problem.png')
$w = 500
$h = [int]($src.Height * $w / $src.Width)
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
Write-Host "small jpeg: $([int]($smallB64.Length * 3 / 4)) bytes"

$dataUrl = "data:image/jpeg;base64,$smallB64"
$messages = @(
  @{ role = 'system'; content = 'You are a math tutor. Solve the problem in the image. Show steps and the final answer.' }
  @{ role = 'user'; content = @(
    @{ type = 'text'; text = 'Solve this:' }
    @{ type = 'image_url'; image_url = @{ url = $dataUrl } }
  ) }
)

function Try-Endpoint($name, $uri, $authHeader, $model) {
  $payload = @{ model = $model; messages = $messages } | ConvertTo-Json -Depth 8
  try {
    $resp = Invoke-WebRequest -Uri $uri -Method POST -Headers $authHeader `
      -ContentType 'application/json' -Body $payload -UseBasicParsing -TimeoutSec 60
    $j = $resp.Content | ConvertFrom-Json
    Write-Host "== $name : SUCCESS (HTTP $($resp.StatusCode))"
    Write-Host ("REPLY: " + $j.choices[0].message.content)
  } catch {
    $r = $_.Exception.Response
    if ($r) {
      $sr = New-Object System.IO.StreamReader($r.GetResponseStream())
      $b = $sr.ReadToEnd()
      if ($b.Length -gt 400) { $b = $b.Substring(0, 400) }
      Write-Host "== $name : FAILED $([int]$r.StatusCode) $b"
    } else {
      Write-Host "== $name : FAILED $($_.Exception.Message)"
    }
  }
}

# 1) Pollinations keyless relay, small image
Try-Endpoint 'pollinations' 'https://text.pollinations.ai/openai' @{} 'openai'

# 2) GitHub Models using your existing gh login (current endpoint)
$tok = (gh auth token).Trim()
$auth = @{ Authorization = "Bearer $tok" }
Try-Endpoint 'github-models-new' 'https://models.github.ai/inference/chat/completions' $auth 'openai/gpt-4o-mini'
Try-Endpoint 'github-models-old' 'https://models.inference.ai.azure.com/chat/completions' $auth 'openai/gpt-4o-mini'
