#requires -Version 7.0
# Build a local, offline Windows x64 bundle. Does not install, download or publish.
[CmdletBinding()]
param(
    [string]$HubDir,
    [string]$OutputDir,
    [switch]$NoZip
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64') {
    throw 'Build on Windows x64.'
}
$repo = Split-Path $PSScriptRoot
$package = Get-Content -LiteralPath "$repo/package.json" -Raw | ConvertFrom-Json
$name = "PoseStudio-$($package.version)-win-x64"
if (!$OutputDir) { $OutputDir = "$repo/out/windows/$(Get-Date -Format yyyyMMdd-HHmmss-fff)" }
$dest = Join-Path ([IO.Path]::GetFullPath($OutputDir, $PWD.Path)) $name
if ((Test-Path -LiteralPath $dest) -or (Test-Path -LiteralPath "$dest.zip")) { throw "Output already exists at $dest" }
if ($HubDir) {
    if (!(Test-Path "$repo/tools/pose-hub.mjs")) { throw 'Missing tools/pose-hub.mjs' }
    $HubDir = (Resolve-Path -LiteralPath $HubDir).Path
    if (!(Test-Path -LiteralPath "$HubDir/files" -PathType Container)) { throw 'Missing hub files directory' }
    $hub = Get-Content -LiteralPath "$HubDir/catalog.json" -Raw | ConvertFrom-Json
    if ($hub.format -ne 'pose-hub-studio@1' -or !$hub.entries.Count) { throw 'Expected a non-empty Studio Hub catalog.' }
    $hubFiles = @{}
    foreach ($entry in $hub.entries) {
        foreach ($asset in $entry.files.PSObject.Properties.Value) {
            if ($asset.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $asset.ext -cnotmatch '^(glb|json)$') {
                throw "Unexpected file record for $($entry.id)"
            }
            $key = "$($asset.sha256).$($asset.ext)"
            $item = Get-Item -LiteralPath "$HubDir/files/$key"
            if ($item.LinkType -or $item.Length -ne $asset.bytes -or (Get-FileHash -LiteralPath $item.FullName).Hash -ne $asset.sha256) {
                throw "Asset checksum or size mismatch for $($entry.id)"
            }
            $hubFiles[$key] = $item.FullName
        }
    }
}
$node = (Get-Command node.exe).Source
$encoder = (Get-Command ffmpeg.exe).Source
if ((& $node -p 'process.arch') -ne 'x64') { throw 'Use Node x64.' }
$playwright = "$repo/node_modules/playwright"
$installed = Get-Content "$playwright/package.json" -Raw | ConvertFrom-Json
if ($installed.version -ne $package.devDependencies.playwright) { throw 'Install the pinned Playwright version first.' }
$chrome = & $node -e "console.log(require(process.argv[1]).chromium.executablePath())" $playwright
if (!(Test-Path -LiteralPath $chrome -PathType Leaf) -or (Split-Path $chrome -Leaf) -ne 'chrome.exe') {
    throw 'Install the matching Playwright Chromium on the build machine first.'
}
$tracked = git -C $repo ls-files -- site skills/pose-studio
if ($LASTEXITCODE) { throw 'Cannot enumerate tracked runtime assets.' }

function Copy-BundleFile([string]$SourcePath,[string]$RelativePath) {
    $target = Join-Path $dest $RelativePath
    [void][IO.Directory]::CreateDirectory((Split-Path $target))
    [IO.File]::Copy($SourcePath, $target, $false)
}

# Keep the Next 04 runtime imports and complete Next 03 wardrobe.
# Five older cuts use the next2/ overrides.
$runtimeFiles = $tracked | Where-Object {
    $_ -match '^site/([^/]+\.(js|css)|index\.html|pose\.svg|seed-assets\.json)$' -or
    $_ -match '^site/felt04/[^/]+\.js$' -or
    $_ -match '^site/(vendor|anim|studio-previews)/' -or
    $_ -match '^site/model/hair-v5\.glb$' -or
    $_ -match '^site/model/wardrobe/(index\.json|body-next3\.glb|next[23]/[^/]+\.glb)$' -or
    $_ -match '^site/model/wardrobe/(?!body|tank\.|box-tee\.|shorts\.|barrel-pants\.|low-sneakers\.)[^/]+\.glb$' -or
    $_ -match '^skills/pose-studio/(SKILL\.md|agents/openai\.yaml|references/[^/]+\.(md|json))$'
}
$cliFiles = @('package.json','tools/pose-cli.mjs','tools/animation-audit.mjs','tools/animation-constraints.mjs',
    'tools/prepare-next06.mjs','site/glb-pose.html','docs/NEXT-06.md','docs/ONE-DRAWING.md',
    'skills/pose-studio/references/animation-audit.md','skills/pose-studio/references/flare-windmill-intent.json')
foreach ($file in (($cliFiles + $runtimeFiles) | Sort-Object -Unique)) { Copy-BundleFile "$repo/$file" $file }
foreach ($file in 'tools/pose-hub.mjs','tools/hub-catalog.mjs','tools/hub-channel.json','tools/hub-service/author.mjs','tools/hub-service/signing.mjs','tools/hub-service/publish.mjs','site/hub-save.js') {
    if (!(Test-Path -LiteralPath "$dest/$file")) { Copy-BundleFile "$repo/$file" $file }
}
if ($HubDir) {
    Copy-BundleFile "$HubDir/catalog.json" 'hub/catalog.json'
    foreach ($key in $hubFiles.Keys) { Copy-BundleFile $hubFiles[$key] "hub/files/$key" }
}
foreach ($dep in 'playwright','playwright-core','lz-string') {
    $null = New-Item -ItemType Directory -Path "$dest/node_modules" -Force
    Copy-Item -LiteralPath "$repo/node_modules/$dep" -Destination "$dest/node_modules/$dep" -Recurse
}
Copy-BundleFile $node 'runtime/node.exe'
Copy-BundleFile $encoder 'runtime/ffmpeg.exe'
$ffLicense = Join-Path (Split-Path (Split-Path $encoder)) 'LICENSE.txt'
if (Test-Path -LiteralPath $ffLicense) { Copy-BundleFile $ffLicense 'runtime/ffmpeg-LICENSE.txt' }
# Only the browser executable distribution, never a user browser profile or logs.
$browserDir = Split-Path $chrome
foreach ($file in Get-ChildItem -LiteralPath $browserDir -File -Recurse) {
    $rel = [IO.Path]::GetRelativePath($browserDir, $file.FullName)
    if ($rel -match '^[^\\]+\.(exe|dll|manifest|bin|pak|dat|html|json)$' -or
        $rel -match '^locales\\[^\\]+\.pak$') { Copy-BundleFile $file.FullName "runtime/chromium/$rel" }
}
foreach ($script in 'pose.cmd','install.cmd','uninstall.cmd','register.ps1') {
    $body = (Get-Content -Raw "$PSScriptRoot/windows/$script") -replace '\r?\n',"`r`n"
    [IO.File]::WriteAllText("$dest/$script",$body,[Text.Encoding]::ASCII)
}

# Adapt repository examples to the registered command and the installed skill path.
foreach ($file in Get-ChildItem "$dest/skills/pose-studio" -Recurse -Filter '*.md') {
    $doc = Get-Content -LiteralPath $file.FullName -Raw
    $doc = $doc -replace '(?m)^在含 .*3D-Pose-Studio 项目根目录.*$', 'Windows 便携版。运行 install.cmd 后可在任意工作目录使用 pose，也可以直接调用便携包内的 pose.cmd。示例中的 $skillDir 指当前 SKILL.md 的所在目录，请先将它设为实际路径。'
    $doc = $doc -replace '(?m)^- Node\.js 18\+.*$', '- 此包内置 Node、Playwright Chromium 和 FFmpeg。请保持整个目录完整。'
    $doc = $doc -replace '(?m)^\| MotionLab .*动捕目录 \|.*$', '| MotionLab 或 SAM MHR127 动捕目录 | 原始动捕转换需要源码版和本地动捕环境。已有可编辑动作序列可直接用便携版 animate 和 --intent 复测。 |'
    $doc = $doc -replace '(?m)^\[完整制作示例\].*\r?\n',''
    $doc = $doc -replace '从项目根目录运行','从可写的工作目录运行'
    $doc = $doc -replace 'node tools/pose-cli\.mjs','pose'
    $doc = $doc -replace 'skills/pose-studio/references/([\w-]+\.json)','"$$skillDir/references/$1"'
    [IO.File]::WriteAllText($file.FullName,$doc)
}
$instructions = @'
Pose Studio Windows x64 · 个人测试版

将整个文件夹解压到固定的可写位置。PowerShell 进入该目录后运行
  .\pose.cmd --version
  .\pose.cmd doctor
  .\pose.cmd schema --section body --no-daemon
  .\pose.cmd schema --section audit --no-daemon
  .\pose.cmd apply --recipe rooftop-wave --head-size -8 --ground --out preview.png --spec-out pose.json --no-daemon

默认通过独立测试频道按需获取素材。安装后将 .\pose.cmd 换成 pose。
可选离线压缩包请解压到单独目录，设置当前 PowerShell 的 $env:POSE_HUB 为其中 hub 文件夹的完整路径。
恢复联网同步用 Remove-Item Env:POSE_HUB。离线包固定版本，不会自动取得后续新增素材。
  .\pose.cmd hub overview
  .\pose.cmd hub search "哑铃弯举"
  .\pose.cmd hub pull h-db-hammer-curl --format animate --out curl.json
  .\pose.cmd animate curl.json --strip preview-curl.png --no-daemon
  .\pose.cmd hub pull h-squat --format reference --out squat-ref.json
  .\pose.cmd studio
打开返回的本机网址，进入作品库，保存到 Pose Hub。默认只存本机。
持有发布签名授权的作者可运行 .\pose.cmd studio --author，逐项确认后发布到公开测试库。
不要把 Windows 用户的签名凭据附在安装包里。
reference 是给创作者阅读的建模参考，不能直接传给 animate。取用副本时请使用新文件名。

无需系统预装 Node、浏览器或 FFmpeg。默认不注册任何命令。
如需在任意目录使用 pose，双击 install.cmd，将当前目录加入用户 PATH，
并复制 skills/pose-studio 到 Codex 的 skills 目录。重新打开终端与 Codex。
同名命令或非本工具管理的同名技能不会被覆盖。新版用 install.cmd 更新。
卸载时运行对应版本 uninstall.cmd。保留用户工程、导入道具和素材缓存。
完整解压后方可使用。仅供本机验证，未完成第三方组件的对外分发审核。
'@
[IO.File]::WriteAllText("$dest/README.txt",$instructions,[Text.Encoding]::UTF8)
if (!$NoZip) {
    [IO.Compression.ZipFile]::CreateFromDirectory($dest,"$dest.zip",[IO.Compression.CompressionLevel]::Fastest,$true)
    $hash = (Get-FileHash -LiteralPath "$dest.zip" -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$dest.zip.sha256","$hash  $name.zip`n")
    Write-Host "ZIP $dest.zip"
}
Write-Output $dest
