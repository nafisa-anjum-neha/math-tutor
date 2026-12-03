# Full flow test: keyless real solve -> chat follow-up -> dry-run regression
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\Users\neha2\math-tutor\test\problem.png'))
$dataUrl = "data:image/png;base64,$b64"
$solveResult = $null

# 1) Real keyless solve (OCR + free AI relay)
$body = @{ dataUrl = $dataUrl } | ConvertTo-Json -Compress
try {
  $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/solve' -Method POST `
    -ContentType 'application/json' -Body $body -UseBasicParsing -TimeoutSec 170
  $j = $r.Content | ConvertFrom-Json
  "SOLVE: HTTP $($r.StatusCode) | simulated: $($j.simulated)"
  $res = $j.result
  $solveResult = $res
  "  subject : $($res.subject)"
  "  problem : $($res.problems[0].problem)"
  "  answer  : $($res.problems[0].finalAnswer)"
  "  steps   : $($res.problems[0].steps.Count)"
  $exp = $res.explanation
  if ($exp.Length -gt 260) { $exp = $exp.Substring(0, 260) + '...' }
  "  explain : $exp"
} catch {
  $rr = $_.Exception.Response
  if ($rr) {
    $sr = New-Object System.IO.StreamReader($rr.GetResponseStream())
    $b = $sr.ReadToEnd()
    if ($b.Length -gt 400) { $b = $b.Substring(0, 400) }
    "SOLVE FAILED $([int]$rr.StatusCode): $b"
  } else {
    "SOLVE FAILED: $($_.Exception.Message)"
  }
}

# 2) Chat follow-up with the solution as context
$chatBody = @{
  dataUrl   = $dataUrl
  result    = $solveResult
  messages  = @(@{ role = 'user'; content = 'Why do we subtract 7 first? Explain it simply.' })
} | ConvertTo-Json -Depth 8 -Compress
try {
  $r2 = Invoke-WebRequest -Uri 'http://localhost:3000/api/chat' -Method POST `
    -ContentType 'application/json' -Body $chatBody -UseBasicParsing -TimeoutSec 120
  $j2 = $r2.Content | ConvertFrom-Json
  "CHAT: HTTP $($r2.StatusCode)"
  "  reply: $($j2.reply)"
} catch {
  $rr2 = $_.Exception.Response
  if ($rr2) {
    $sr2 = New-Object System.IO.StreamReader($rr2.GetResponseStream())
    $b2 = $sr2.ReadToEnd()
    if ($b2.Length -gt 400) { $b2 = $b2.Substring(0, 400) }
    "CHAT FAILED $([int]$rr2.StatusCode): $b2"
  } else {
    "CHAT FAILED: $($_.Exception.Message)"
  }
}

# 3) Dry-run regression (must still return the labeled sample)
$dryBody = @{ dataUrl = $dataUrl; dryRun = $true } | ConvertTo-Json -Compress
try {
  $r3 = Invoke-WebRequest -Uri 'http://localhost:3000/api/solve' -Method POST `
    -ContentType 'application/json' -Body $dryBody -UseBasicParsing -TimeoutSec 60
  $j3 = $r3.Content | ConvertFrom-Json
  "DRYRUN: simulated=$($j3.simulated) | answer=$($j3.result.problems[0].finalAnswer)"
} catch {
  "DRYRUN FAILED: $($_.Exception.Message)"
}
