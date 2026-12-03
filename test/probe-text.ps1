# Probe keyless text endpoints (text-only first to check they're alive)
function Try-Post($name, $uri, $payloadObj) {
  $payload = $payloadObj | ConvertTo-Json -Depth 8
  try {
    $resp = Invoke-WebRequest -Uri $uri -Method POST -ContentType 'application/json' `
      -Body $payload -UseBasicParsing -TimeoutSec 45
    Write-Host "== $name : HTTP $($resp.StatusCode)"
    Write-Host "RAW: " ($resp.Content.Substring(0, [Math]::Min(500, $resp.Content.Length)))
  } catch {
    $r = $_.Exception.Response
    if ($r) {
      $sr = New-Object System.IO.StreamReader($r.GetResponseStream())
      $b = $sr.ReadToEnd()
      if ($b.Length -gt 500) { $b = $b.Substring(0, 500) }
      Write-Host "== $name : FAILED $([int]$r.StatusCode) BODY: $b"
    } else {
      Write-Host "== $name : FAILED $($_.Exception.Message)"
    }
  }
}

Try-Post 'pollinations-text' 'https://text.pollinations.ai/openai' @{
  model    = 'openai'
  messages = @(@{ role = 'user'; content = 'Say hello in exactly three words.' })
}

Try-Post 'hackclub-text' 'https://ai.hackclub.com/chat/completions' @{
  model    = 'gpt-4o-mini'
  messages = @(@{ role = 'user'; content = 'Say hello in exactly three words.' })
}
