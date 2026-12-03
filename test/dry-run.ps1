# Dry-run test: send the sample math photo to /api/solve with dryRun: true
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\Users\neha2\math-tutor\test\problem.png'))
$payload = @{ dataUrl = "data:image/png;base64,$b64"; dryRun = $true } | ConvertTo-Json -Compress

try {
  $resp = Invoke-WebRequest -Uri 'http://localhost:3000/api/solve' -Method POST `
    -ContentType 'application/json' -Body $payload -UseBasicParsing -TimeoutSec 30
  $parsed = $resp.Content | ConvertFrom-Json
  "HTTP $($resp.StatusCode) | simulated flag: $($parsed.simulated)"
  "SUBJECT : $($parsed.result.subject)"
  "PROBLEM : $($parsed.result.problems[0].problem)"
  "STEPS   :"
  $n = 1
  foreach ($step in $parsed.result.problems[0].steps) {
    "  $n. $($step.title)"
    "     $($step.detail)"
    $n++
  }
  "ANSWER  : $($parsed.result.problems[0].finalAnswer)"
  "VOICE   : $($parsed.result.explanation)"
} catch {
  $r = $_.Exception.Response
  if ($r) {
    $reader = New-Object System.IO.StreamReader($r.GetResponseStream())
    "FAILED $([int]$r.StatusCode): $($reader.ReadToEnd())"
  } else {
    "FAILED: $($_.Exception.Message)"
  }
}
