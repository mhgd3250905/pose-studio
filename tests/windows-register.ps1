# Run against Windows PowerShell 5.1, just like install.cmd. No registry writes.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$work = Join-Path ([IO.Path]::GetTempPath()) ('Pose-register-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($work) | Out-Null
$old = Join-Path $work ('v1 ' + [char]0x4e2d + [char]0x6587)
$new = Join-Path $work 'new version'
$profileRoot = Join-Path $work 'codex'
$skill = Join-Path $profileRoot 'skills\pose-studio'
$pathFile = Join-Path $work 'user-path.txt'
$base = '%USERPROFILE%\bin;C:\Other tools;'
$fixture = Join-Path $work 'other'
function Assert-Test([bool]$Condition,[string]$Message) { if (!$Condition) { throw $Message } }
function Invoke-RegistrationTest([string]$Package,[switch]$Remove,[string]$Fails) {
    $params = @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',"$Package\register.ps1",'-TestRoot',$work)
    if ($Remove) { $params += '-Uninstall' }
    $ErrorActionPreference = 'Continue'
    $result = & powershell.exe @params 2>&1 | Out-String
    $code = $LASTEXITCODE
    if ($Fails) {
        Assert-Test ($code -ne 0 -and $result -match $Fails) "Expected $Fails, got: $result"
    } else { Assert-Test ($code -eq 0) "Registration failed: $result" }
}
try {
    foreach ($pkg in $old,$new) {
        [IO.Directory]::CreateDirectory("$pkg\runtime") | Out-Null
        [IO.Directory]::CreateDirectory("$pkg\skills\pose-studio\references") | Out-Null
        Copy-Item -LiteralPath "$PSScriptRoot\..\tools\windows\register.ps1" -Destination $pkg
        foreach ($file in 'pose.cmd','runtime\node.exe','skills\pose-studio\SKILL.md','skills\pose-studio\references\example.md') {
            [IO.File]::WriteAllText("$pkg\$file",$pkg)
        }
    }
    [IO.Directory]::CreateDirectory($fixture) | Out-Null
    [IO.File]::WriteAllText("$fixture\pose.cmd",'other')
    [IO.File]::WriteAllText($pathFile,"$base$fixture")
    Invoke-RegistrationTest $old -Fails 'Another pose command'
    Assert-Test (!(Test-Path -LiteralPath $skill)) 'Command collision changed skill'
    [IO.File]::WriteAllText($pathFile,$base)
    [IO.Directory]::CreateDirectory($skill) | Out-Null
    [IO.File]::WriteAllText("$skill\SKILL.md",'mine')
    Invoke-RegistrationTest $old -Fails 'unmanaged skill'
    Assert-Test ([IO.File]::ReadAllText("$skill\SKILL.md") -eq 'mine') 'Unmanaged skill was replaced'
    [IO.Directory]::Move($skill,"$work\other-skill")
    [IO.File]::WriteAllText("$profileRoot\project.json",'personal')
    Invoke-RegistrationTest $old
    Invoke-RegistrationTest $old
    Assert-Test ([IO.File]::ReadAllText($pathFile) -ceq "$base;$old") 'Repeated install changed PATH'
    $ref = "$skill\references\example.md"
    [IO.File]::WriteAllText($ref,'my changes')
    Invoke-RegistrationTest $new -Fails 'was modified'
    Invoke-RegistrationTest $old -Remove -Fails 'was modified'
    Assert-Test ([IO.File]::ReadAllText($ref) -eq 'my changes') 'Modified copy was lost'
    [IO.File]::WriteAllText($ref,$old)
    Invoke-RegistrationTest $new
    Assert-Test ([IO.File]::ReadAllText($pathFile) -ceq "$base;$new") 'Upgrade did not replace managed PATH entry'
    Assert-Test ([IO.File]::ReadAllText($ref) -ceq $new) 'Upgrade did not replace skill'
    Invoke-RegistrationTest $old -Remove -Fails 'currently registered'
    Invoke-RegistrationTest $new -Remove
    Invoke-RegistrationTest $new -Remove
    Assert-Test (!(Test-Path -LiteralPath $skill)) 'Uninstall did not remove managed skill'
    Assert-Test ([IO.File]::ReadAllText($pathFile) -ceq $base) 'Uninstall changed unrelated PATH'
    Assert-Test ([IO.File]::ReadAllText("$profileRoot\project.json") -eq 'personal') 'User data changed'
    [IO.File]::WriteAllText($pathFile,"$base$new")
    Invoke-RegistrationTest $new
    Invoke-RegistrationTest $new -Remove
    Assert-Test ([IO.File]::ReadAllText($pathFile) -ceq "$base$new") 'Pre-existing PATH entry was removed'
    Write-Output 'Windows registration tests OK (isolated user PATH and skill fixtures).'
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).Path
    if ($resolved -eq $work -and (Split-Path -Leaf $resolved) -match '^Pose-register-[a-f0-9]{32}$' -and
        (Split-Path -Parent $resolved) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
