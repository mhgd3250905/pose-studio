$ErrorActionPreference = 'Stop'
$env:POSE_CLI_SESSION = 'city-swing-astra-13'
if (-not $env:CHROMIUM_PATH) { $env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe' }
$d = $PSScriptRoot
Push-Location (Resolve-Path "$d/../..")
try {
  # flight.json is the editable master. Run node poses.mjs separately only to regenerate it.
  try {
    node tools/pose-cli.mjs animate "$d/flight.json" > "$d/cli-flight.json"
    if ($LASTEXITCODE) { throw 'Studio could not load flight.json' }
  } finally { node tools/pose-cli.mjs stop }
  node "$d/render.mjs" film
  if ($LASTEXITCODE) { throw 'Render failed' }
  node "$d/sound.mjs"
  if ($LASTEXITCODE) { throw 'Audio failed' }
  & "$d/finish.ps1"
} finally { Pop-Location }
