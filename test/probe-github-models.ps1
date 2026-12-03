# Raw probe of GitHub Models endpoint - show exact status, headers, body
$tok = (gh auth token).Trim()
$uri = 'https://models.github.ai/inference/chat/completions'
$payload = @{
  model    = 'openai/gpt-4o-mini'
  messages = @(
    @{ role = 'user'; content = 'Say hello in exactly five words.' }
  )
} | ConvertTo-Json -Depth 6

try {
  $resp = Invoke-WebRequest -Uri $uri -Method POST `
    -Headers @{ Authorization = "Bearer $tok" } `
    -ContentType 'application/json' -Body $payload -UseBasicParsing -TimeoutSec 30
  Write-Host "STATUS: $($resp.StatusCode)"
  Write-Host "HEADERS:"
  $resp.Headers.GetEnumerator() | ForEach-Object { Write-Host "  $($_.Key): $($_.Value)" }
  Write-Host "BODY: $($resp.Content)"
} catch {
  $r = $_.Exception.Response
  if ($r) {
    Write-Host "STATUS: $([int]$r.StatusCode)"
    $sr = New-Object System.IO.StreamReader($r.GetResponseStream())
    $b = $sr.ReadToEnd()
    if ($b.Length -gt 800) { $b = $b.Substring(0, 800) }
    Write-Host "BODY: $b"
  } else {
    Write-Host "FAILED: $($_.Exception.Message)"
  }
}
