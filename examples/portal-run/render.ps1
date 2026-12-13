$ErrorActionPreference = 'Stop'
if (-not $env:CHROMIUM_PATH) { $env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe' }
$env:POSE_CLI_SESSION = 'portal-run-astra-13'
$d = $PSScriptRoot
Push-Location (Join-Path $d '../..')
try {
    if (!(Test-Path "$d/ghibli.json")) {
        Push-Location $d
        try {
            python pose.py
            if ($LASTEXITCODE) { throw 'Pose generation failed' }
        } finally { Pop-Location }
    }
    foreach ($art in 'ghibli','pen','shinkai','gouache') {
        node tools/pose-cli.mjs animate "$d/$art.json" --theme transparent --ratio 1:1 --hires --frames-dir "$d/$art" > "$d/$art-report.json"
        if ($LASTEXITCODE) { throw $art }
    }
} finally {
    try { node tools/pose-cli.mjs stop } finally { Pop-Location }
}
