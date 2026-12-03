# Make every repo owned by this account public
$owner = 'nafisa-anjum-neha'
$repos = gh repo list $owner --limit 200 --json name,visibility | ConvertFrom-Json
if (-not $repos) { "No repositories found."; exit 0 }

$changed = 0
$already = 0
foreach ($r in @($repos)) {
  if ($r.visibility -eq 'public') {
    $already++
    "already public: $($r.name)"
  } else {
    $out = gh api -X PATCH "repos/$owner/$($r.name)" -f visibility=public 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) {
      "NOW PUBLIC  : $($r.name)  (was $($r.visibility))"
      $changed++
    } else {
      "FAILED      : $($r.name) -> $($out.Trim())"
    }
  }
}
"---"
"total repos: $(@($repos).count) | made public: $changed | already public: $already"
