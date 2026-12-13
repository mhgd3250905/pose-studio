# User-only registration. TestRoot redirects both the skill and PATH to fixtures.
[CmdletBinding()]
param([switch]$Uninstall, [string]$TestRoot)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$marker = '.pose-studio-install.json'
if ($PSBoundParameters.ContainsKey('TestRoot')) {
    if ([string]::IsNullOrWhiteSpace($TestRoot)) { throw 'Missing test directory.' }
    $TestRoot = (Resolve-Path -LiteralPath $TestRoot).Path
    $homeDir = Join-Path $TestRoot 'codex'
    $pathFile = Join-Path $TestRoot 'user-path.txt'
    $userPath = [IO.File]::ReadAllText($pathFile)
} else {
    $homeDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $env:USERPROFILE '.codex' }
    # Preserve %VARIABLES% in existing entries instead of writing expanded values back.
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
    try {
        $userPath = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        $kind = if ('Path' -in $key.GetValueNames()) { $key.GetValueKind('Path') } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
    } finally { $key.Dispose() }
}
$homeDir = [IO.Path]::GetFullPath($homeDir)
$skills = Join-Path $homeDir 'skills'
$skill = Join-Path $skills 'pose-studio'
$source = Join-Path $root 'skills\pose-studio'

function Set-RegistrationPath([string]$Value) {
    if ($TestRoot) {
        [IO.File]::WriteAllText($pathFile, $Value)
    } else {
        $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
        try {
            $current = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
            if ($current -cne $userPath) { throw 'User PATH changed during installation. Please retry.' }
            if ($Value) { $key.SetValue('Path', $Value, $kind) }
            else { $key.DeleteValue('Path', $false) }
        } finally { $key.Dispose() }
        # Direct registry writes preserve the original value kind. Notify Explorer
        # without waiting indefinitely for an unresponsive window.
        try {
            Add-Type -Namespace PoseStudio -Name EnvironmentChange -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
public static extern System.IntPtr SendMessageTimeout(System.IntPtr window, uint msg,
    System.UIntPtr param, string text, uint flags, uint ms, out System.UIntPtr result);
'@
            $result = [UIntPtr]::Zero
            [PoseStudio.EnvironmentChange]::SendMessageTimeout([IntPtr]65535,26,[UIntPtr]::Zero,'Environment',2,1000,[ref]$result) | Out-Null
        } catch { Write-Warning 'Sign out and back in to refresh PATH.' }
    }
}
function Assert-RegularPath([string]$Path) {
    if ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Refusing to modify a link: $Path"
    }
}
function Get-SkillManifest([string]$Directory, [string]$Relative = '') {
    Assert-RegularPath $Directory
    foreach ($item in (Get-ChildItem -LiteralPath $Directory -Force | Sort-Object Name)) {
        Assert-RegularPath $item.FullName
        if (!$Relative -and $item.Name -eq $marker) { continue }
        $name = $Relative + $item.Name
        if ($item.PSIsContainer) {
            "directory $name"
            Get-SkillManifest $item.FullName "$name\"
        } else {
            $hash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash
            "$hash $name"
        }
    }
}
function Get-PathFolder([string]$Entry) {
    [Environment]::ExpandEnvironmentVariables($Entry.Trim().Trim('"')).TrimEnd('\','/')
}

if ($root -match '[;%]') { throw 'Extract into a folder without semicolons or percent signs.' }
if (Test-Path -LiteralPath $skills) { Assert-RegularPath $skills }
$old = $null
if (Test-Path -LiteralPath $skill) {
    Assert-RegularPath $skill
    $receipt = Join-Path $skill $marker
    if (!(Test-Path -LiteralPath $receipt -PathType Leaf)) { throw "Existing unmanaged skill: $skill. No changes made." }
    Assert-RegularPath $receipt
    $old = Get-Content -LiteralPath $receipt -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($old.owner -ne 'pose-studio/windows-v1' -or !$old.root -or ![IO.Path]::IsPathRooted($old.root) -or $old.added -isnot [bool]) {
        throw 'Invalid registration receipt. No changes made.'
    }
    if ($Uninstall -and $root -ne $old.root) { throw 'Run uninstall.cmd from the currently registered package.' }
    if ((@(Get-SkillManifest $skill) -join "`n") -cne ($old.files -join "`n")) {
        throw "Installed skill was modified. Back up your changes and restore the original skill before continuing: $skill"
    }
} elseif ($Uninstall) {
    Write-Output 'No managed registration found.'
    return
}

$entries = if ($userPath) { $userPath.Split(';') }
$parts = [Collections.Generic.List[string]]::new()
$removed = $false
foreach ($entry in $entries) {
    if ($old -and $old.added -and !$removed -and $entry -eq $old.root) {
        $removed = $true
    } else { $parts.Add($entry) }
}
if (!$Uninstall) {
    foreach ($required in 'runtime\node.exe','pose.cmd','skills\pose-studio\SKILL.md') {
        if (!(Test-Path -LiteralPath (Join-Path $root $required) -PathType Leaf)) { throw 'Extract the entire archive before installing.' }
    }
    if ((Test-Path -LiteralPath (Join-Path $source $marker)) -or $skill -eq $source) { throw 'Invalid bundled skill directory.' }
    $files = @(Get-SkillManifest $source)
    $allowed = @("$root\pose.cmd")
    if ($old -and $old.added) { $allowed += "$($old.root)\pose.cmd" }
    if (!$TestRoot) {
        foreach ($command in (Get-Command pose -All -ErrorAction SilentlyContinue)) {
            if ($command.Source -notin $allowed) { throw 'Another pose command is already installed.' }
        }
    }
    # A newly registered command may not yet be in the current terminal PATH.
    $added = $true
    foreach ($entry in $parts) {
        $folder = Get-PathFolder $entry
        if (!$folder) { continue }
        if ($folder -eq $root) { $added = $false }
        foreach ($ext in 'cmd','exe','bat','com','ps1') {
            $candidate = "$folder\pose.$ext"
            if ($candidate -notin $allowed -and [IO.File]::Exists($candidate)) { throw "Another pose command exists: $candidate" }
        }
    }
    if ($added) { $parts.Add($root) }
    if ($old -and $root -eq $old.root -and $userPath -ceq ($parts -join ';') -and ($old.files -join "`n") -ceq ($files -join "`n")) {
        Write-Output 'Already registered.'
        return
    }
}
$newPath = $parts -join ';'
if ($newPath.Length -gt 32766) { throw 'User PATH would be too long.' }
[IO.Directory]::CreateDirectory($skills) | Out-Null
$stage = Join-Path $homeDir ('pose-stage-' + [guid]::NewGuid().ToString('N'))
$backup = Join-Path $homeDir ('pose-backup-' + [guid]::NewGuid().ToString('N'))
$staged = $false
$moved = $false
try {
    if (!$Uninstall) {
        Copy-Item -LiteralPath $source -Destination $stage -Force -Recurse
        if ((@(Get-SkillManifest $stage) -join "`n") -cne ($files -join "`n")) { throw 'Skill copy mismatch.' }
        $record = @{ owner='pose-studio/windows-v1'; root=$root; added=$added; files=$files }
        [IO.File]::WriteAllText((Join-Path $stage $marker), ($record | ConvertTo-Json -Depth 5))
    }
    if ($old) {
        [IO.Directory]::Move($skill, $backup)
        $moved = $true
    }
    if (!$Uninstall) {
        [IO.Directory]::Move($stage, $skill)
        $staged = $true
    }
    if ($newPath -cne $userPath) { Set-RegistrationPath $newPath }
} catch {
    if ($staged) { [IO.Directory]::Move($skill, $stage) }
    if ($moved) { [IO.Directory]::Move($backup, $skill) }
    throw
}
# Only an unmodified installer-owned copy may be removed. Never touch projects,
# imported models, the package directory, or any other skill.
if ($moved) {
    $resolved = (Resolve-Path -LiteralPath $backup).Path
    if ($resolved -eq $backup -and (Split-Path -Parent $resolved) -eq $homeDir -and
        (@(Get-SkillManifest $resolved) -join "`n") -ceq ($old.files -join "`n")) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    } else { Write-Warning "Previous copy preserved at $backup" }
}
if ($Uninstall) { Write-Output 'Unregistered pose. Package and user data retained.' }
else { Write-Output "Registered pose at $root and the skill at $skill." }
