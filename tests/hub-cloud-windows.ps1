#requires -Version 7.0
param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Root).Path
if(Test-Path "$root/hub/catalog.json"){ throw 'Cloud test must not contain bundled assets' }
$dir=(New-Item -Path $Output -ItemType Directory).FullName
Set-Location -LiteralPath $dir
$cli=Join-Path $root 'pose.cmd'
$env:POSE_HUB_CACHE="$dir/cache"
$env:POSE_STUDIO_PROPS_DIR="$dir/props"
$env:POSE_HUB=$null
$env:PLAYWRIGHT_BROWSERS_PATH="$dir/no-browser-cache"
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
$log=[Collections.Generic.List[object]]::new()
function Invoke-PoseTest([string[]]$options){
  $raw=& $cli @options
  if($LASTEXITCODE){ throw "failed $options" }
  $res=$raw | ConvertFrom-Json -Depth 100
  if (!$res.ok) {throw "bad response from $options"}
  $log.Add([ordered]@{cmd=($options -join ' ');catalog=$res.catalogSha256;network=$res.network;status=$res.sourceMode;cached=$res.cached})
  $log | ConvertTo-Json -Depth 10 | Set-Content log.json
  $res
}
$idx=Invoke-PoseTest @('hub','sync')
if($idx.sourceMode -ne 'signed' -or $idx.network.requests.Count -ne 2 -or $idx.total -lt 601){throw 'Unexpected channel'}
$search=Invoke-PoseTest @('hub','search','拿哑铃练二头')
if($search.items.id -notcontains 'h-db-hammer-curl'){throw 'missing search result'}
$null=Invoke-PoseTest @('hub','inspect','h-squat')
$null=Invoke-PoseTest @('hub','pull','h-squat','--format','reference','--out','ref.json')
$null=Invoke-PoseTest @('hub','pull','h-db-hammer-curl','--format','animate','--out','curl.json')
$null=Invoke-PoseTest @('hub','pull','wood-chair','--out','chair.glb')
$model=Invoke-PoseTest @('import-glb','chair.glb')
$seq=Get-Content -Raw -LiteralPath curl.json | ConvertFrom-Json -Depth 90
$seq.look | Add-Member -NotePropertyName wardrobe -NotePropertyValue @{look='flow-sprint';colors=@{top='cobalt'}}
$seq.camera.state.p=@(-1.23,1.26,3.75)
$seq.camera.state.t=@(0.18,0.88,0)
$obj=$model.object
$obj | Add-Member -NotePropertyName position -NotePropertyValue @(0.84,0,-0.2)
$seq.world.objects+=@($obj)
$seq|ConvertTo-Json -Depth 90 | Set-Content -LiteralPath edit.json -Encoding utf8NoBOM
$first=Invoke-PoseTest @('animate','edit.json','--mp4','curl.mp4','--fps','12','--ratio','16:9','--no-daemon')
& "$root/runtime/ffmpeg.exe" -v error -xerror -i curl.mp4 -f null -
if($LASTEXITCODE){throw 'decode failed'}
$second=Invoke-PoseTest @('hub','pull','h-db-hammer-curl','--format','animate','--out','again.json','--offline')
if(!$second.cached -or $second.network.requests.Count -ne 0 -or (Get-FileHash curl.json).Hash -ne (Get-FileHash again.json).Hash){throw 'offline mismatch'}
$null=Invoke-PoseTest @('animate','edit.json','--strip','review.png','--no-daemon')
$miss=& $cli hub pull breaking-airflare --offline --out unused.json 2>&1
if(!$LASTEXITCODE -or "$miss" -notmatch '离线'){throw 'uncached asset should fail offline'}
$requests=@($log|ForEach-Object {$_.network.requests}|Where-Object {$_})
if(@($requests | Where-Object {$_.path -like '/files/*'}).Count -ne 3){throw 'unexpected bulk download'}
[pscustomobject]@{total=$idx.total; sha=$idx.catalogSha256; downloaded=3; bytes=($requests|Measure-Object -Property bytes -Sum).Sum; offline=$second.cached;mp4=(Get-Item curl.mp4).Length} | ConvertTo-Json | Tee-Object -FilePath receipt.json
