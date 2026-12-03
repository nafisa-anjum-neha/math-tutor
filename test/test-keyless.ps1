# Test: can we solve a real photo through a keyless (free) AI endpoint?
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\Users\neha2\math-tutor\test\problem.png'))
$dataUrl = "data:image/png;base64,$b64"

$body = @{
  model = 'openai'
  messages = @(
    @{ role = 'system'; content = 'You are a math tutor. Solve the problem in the image. Show steps and the final answer.' }
    @{ role = 'user'; content = @(
      @{ type = 'text'; text = 'Solve this:' }
      @{ type = 'image_url'; image_url = @{ url = $dataUrl } }
    ) }
  )
} | ConvertTo-Json -Depth 8

try {
  $resp = Invoke-WebRequest -Uri 'https://text.pollinations.ai/openai' -Method POST `
    -ContentType 'application/json' -Body $body -UseBasicParsing -TimeoutSec 60
  $json = $resp.Content | ConvertFrom-Json
  "HTTP $($resp.StatusCode)"
  "REPLY: " + $json.choices[0].message.content
} catch {
  $r = $_.Exception.Response
  if ($r) {
    $reader = New-Object System.IO.StreamReader($r.GetResponseStream())
    $errBody = $reader.ReadToEnd()
    if ($errBody.Length -gt 600) { $errBody = $errBody.Substring(0, 600) }
    "FAILED $([int]$r.StatusCode): $errBody"
  } else {
    "FAILED: $($_.Exception.Message)"
  }
}
