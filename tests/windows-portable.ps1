#requires -Version 7.0
# Run in pwsh as a separate process. Exercises an extracted ZIP without modifying PATH permanently.
param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference = 'Stop'
$archive = (Resolve-Path -LiteralPath $Zip).Path
$expected = ((Get-Content -LiteralPath "$archive.sha256" -Raw) -split '\s+')[0]
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) { throw 'ZIP checksum mismatch' }
$work = Join-Path ([IO.Path]::GetTempPath()) ("Pose 验收 " + [guid]::NewGuid().ToString('N'))
$root = Join-Path $work ([IO.Path]::GetFileNameWithoutExtension($archive))
Write-Host "Testing in $work"
[IO.Compression.ZipFile]::ExtractToDirectory($archive, $work)
foreach ($private in 'site/props','out','.env','.git','runtime/chromium/debug.log') {
    if (Test-Path -LiteralPath "$root/$private") { throw "Unexpected entry $private" }
}
foreach ($file in 'pose.cmd','runtime/node.exe','runtime/ffmpeg.exe','runtime/chromium/chrome.exe','skills/pose-studio/SKILL.md') {
    if (!(Test-Path -LiteralPath "$root/$file" -PathType Leaf)) { throw "Missing $file" }
}
$expectedVersion = (Get-Content -LiteralPath "$root/package.json" -Raw | ConvertFrom-Json).version
$cli = "$root/pose.cmd"
$saved = @{}
foreach ($var in 'PATH','CHROMIUM_PATH','PLAYWRIGHT_BROWSERS_PATH','POSE_STUDIO_PROPS_DIR') {
    $saved[$var] = [Environment]::GetEnvironmentVariable($var)
}
Push-Location -LiteralPath $work
try {
    $env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
    $env:CHROMIUM_PATH = "$work/absent.exe"
    $env:PLAYWRIGHT_BROWSERS_PATH = "$work/empty-browser-cache"
    $env:POSE_STUDIO_PROPS_DIR = "$work/empty-props"
    if ((& $cli --version) -ne $expectedVersion) { throw 'Version mismatch' }
    $pose = & $cli apply --recipe rooftop-wave --out test.png --no-daemon
    if ($LASTEXITCODE -or !($pose | ConvertFrom-Json).ok -or (Get-Item test.png).Length -lt 1024) { throw 'PNG failed' }
    $motion = Get-Content "$root/skills/pose-studio/references/grip-curl.json" -Raw | ConvertFrom-Json
    $motion.duration = 0.5
    foreach ($key in @($motion.keyframes) + @($motion.cameraTrack.keys)) { $key.t = $key.t / 5 }
    $motion | ConvertTo-Json -Depth 30 | Set-Content -LiteralPath action.json -Encoding utf8NoBOM
    $animation = & $cli animate action.json --fps 8 --mp4 test.mp4 --no-daemon
    if ($LASTEXITCODE -or !($animation | ConvertFrom-Json).ok -or (Get-Item test.mp4).Length -lt 1024) { throw 'MP4 failed' }
    & "$root/runtime/ffmpeg.exe" -nostdin -v error -xerror -i test.mp4 -f null -
    if ($LASTEXITCODE) { throw 'MP4 decoding failed' }
    if (Test-Path -LiteralPath "$root/hub/catalog.json") {
        $overview = & $cli hub overview
        if ($LASTEXITCODE -or !$overview) { throw 'Bundled Hub catalog failed' }
    }
    [pscustomobject]@{ version=$expectedVersion; png=(Get-Item test.png).Length; mp4=(Get-Item test.mp4).Length; directory=$work }
} finally {
    Pop-Location
    foreach ($var in $saved.Keys) { [Environment]::SetEnvironmentVariable($var, $saved[$var]) }
}
