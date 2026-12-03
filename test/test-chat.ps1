# Chat-only test: follow-up question with solution context
$result = @{
  subject     = 'Algebra'
  problems    = @(
    @{
      problem      = 'Solve for x: 3x + 7 = 22. Show every step.'
      steps        = @(
        @{ title = 'Subtract 7 from both sides'; detail = '3x = 15' }
        @{ title = 'Divide both sides by 3'; detail = 'x = 5' }
      )
      finalAnswer  = 'x = 5'
    }
  )
  explanation = 'Subtract seven then divide by three to get x equals five.'
}

$chatBody = @{
  dataUrl  = 'data:image/png;base64,iVBORw0KGgo='
  result   = $result
  messages = @(@{ role = 'user'; content = 'Why do we subtract 7 first? Explain it simply.' })
} | ConvertTo-Json -Depth 8 -Compress

try {
  $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/chat' -Method POST `
    -ContentType 'application/json' -Body $chatBody -UseBasicParsing -TimeoutSec 150
  $j = $r.Content | ConvertFrom-Json
  "CHAT: HTTP $($r.StatusCode)"
  "  reply: $($j.reply)"
} catch {
  $rr = $_.Exception.Response
  if ($rr) {
    $sr = New-Object System.IO.StreamReader($rr.GetResponseStream())
    $b = $sr.ReadToEnd()
    if ($b.Length -gt 500) { $b = $b.Substring(0, 500) }
    "CHAT FAILED $([int]$rr.StatusCode): $b"
  } else {
    "CHAT FAILED: $($_.Exception.Message)"
  }
}
