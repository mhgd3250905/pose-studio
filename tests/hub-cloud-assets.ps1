#requires -Version 7.0
param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Output,[switch]$Resume)
$ErrorActionPreference='Stop'
$cli=(Resolve-Path "$Root/pose.cmd").Path
if(Test-Path "$Root/hub/catalog.json"){throw 'Bundled catalogue not allowed'}
$dir=if($Resume){(Resolve-Path $Output).Path}else{(New-Item -Path $Output -ItemType Directory).FullName}
Set-Location -LiteralPath $dir
$env:POSE_HUB_CACHE="$dir/cache"
$env:POSE_STUDIO_PROPS_DIR="$dir/props"
$env:POSE_HUB=$null
$env:POSE_CLI_SESSION='asset-'+[guid]::NewGuid().ToString('N')
$env:PATH="$env:SystemRoot\System32;$env:SystemRoot"
$env:PLAYWRIGHT_BROWSERS_PATH="$dir/no-browser-cache"
$events=[Collections.Generic.List[object]]::new()
if($Resume){foreach($e in (Get-Content log.json -Raw|ConvertFrom-Json)){$events.Add($e)}}
function Invoke-AssetCli([string[]]$options) {
    for($n=1;$n -le 3;$n++){
        $raw=& $cli @options 2>&1
        if(!$LASTEXITCODE -or $options[0] -ne 'hub' -or "$raw" -notmatch 'timeout|fetch failed'){break}
        Add-Content retries.txt "attempt $n $options"
    }
    if($LASTEXITCODE){throw "Failed $options $raw"}
    $response=$raw |ConvertFrom-Json -Depth 100
    if(!$response.ok){throw "Bad status $options"}
    if($options[0] -eq 'hub'){
        if($options -contains '--offline' -and $response.network.requests.Count){throw 'Offline network activity'}
        if($idx -and $idx.catalogSha256 -ne $response.catalogSha256){throw 'Channel changed'}
        $events.Add([ordered]@{command=$options;catalog=$response.catalogSha256;network=$response.network;cached=$response.cached;version=$response.version})
        $events|ConvertTo-Json -Depth 10 |Set-Content log.json
    }
    $response
}
function Get-AssetFile($id,$format,$dest,[switch]$Offline){
    if($Resume -and (Test-Path -LiteralPath $dest)){
        $found=(Invoke-AssetCli @('hub','inspect',$id,'--offline')).asset
        if((Get-FileHash $dest).Hash -ne $found.files.$format.sha256){throw 'Existing file changed'}
        return @{sha256=$found.files.$format.sha256;dependencies=$found.dependencies}
    }
    $params=@('hub','pull',$id,'--format',$format,'--out',$dest)
    if($Offline){$params+='--offline'}
    $res=Invoke-AssetCli $params
    if(($Offline -and !$res.cached) -or (Get-FileHash $dest).Hash -ne $res.sha256){throw "Bad file $id"}
    $res
}
function Get-SceneObject($id,[switch]$Offline){
    $data=Get-AssetFile $id 'glb' "$id.glb" -Offline:$Offline
    $model=Invoke-AssetCli @('import-glb',"$id.glb")
    if($data.sha256 -ne $model.sha256){throw "Bad import $id"}
    @{id=$id;type='glb';src=$model.src}
}
$idx=Invoke-AssetCli @('hub','sync')
if($idx.sourceMode -ne 'signed' -or (!$Resume -and $idx.network.requests.Count -ne 2) -or $idx.total -lt 654){throw 'Unexpected channel'}
$queries=@{'塞百问'='sandwich-stack';'早餐麦芬'='muffin-all';'短发卫衣男'='hoodie-v5-sketch';'木椅'='wood-chair';'握把'='grip-32';'EP948'='ep948-studio';'三角撑'='sanjiaocheng'}
foreach($term in $queries.Keys){
    $hits=Invoke-AssetCli @('hub','search',$term,'--limit','32','--offline')
    if($hits.items.id -notcontains $queries[$term]){throw "Not found $term"}
    if($term -eq '三角撑' -and $hits.items.version -notcontains 'v31c7a5378d62a007'){throw 'Grounded pose missing'}
}
$stack=Get-AssetFile sandwich-stack world stack.json
$ep=Get-AssetFile ep948-studio world ep.json
if($stack.dependencies.Count -ne 19 -or $ep.dependencies.Count -ne 8){throw 'Wrong dependency count'}
$seat=(Invoke-AssetCli @('hub','inspect','wood-chair','--offline')).asset.contacts.seat
if($seat.y -ne .45){throw 'Wrong seat height'}
$chair=Get-SceneObject wood-chair -Offline
$grip=Get-SceneObject grip-32
$food=Get-SceneObject muffin-all
$figure=Get-SceneObject hoodie-v5-sketch
$null=Get-AssetFile sandwich-deluxe glb sandwich.glb
$null=Get-AssetFile 'sanjiaocheng@v31c7a5378d62a007' apply triangle.json
$again=Get-AssetFile sandwich-stack world stack-offline.json -Offline
if($again.sha256 -ne $stack.sha256 -or $again.dependencies.Count -ne 19){throw 'Offline stack mismatch'}
$null=Get-AssetFile 'sanjiaocheng@v31c7a5378d62a007' apply triangle-offline.json -Offline
$null=Get-AssetFile muffin-all glb muffin-offline.glb -Offline
$null=Get-AssetFile hoodie-v5-sketch glb figure-offline.glb -Offline
$null=Get-AssetFile ep948-studio world ep-offline.json -Offline
function Save-AssetScene($name,$spec,$ratio='1:1'){
    $spec |ConvertTo-Json -Depth 80|Set-Content "$name.json"
    $res=Invoke-AssetCli @('apply',"$name.json",'--spec-out',"$name-saved.json",'--out',"$name.png",'--keep-cam','--no-frame','--ratio',$ratio)
    $res|Select-Object analysis,rom,camera,world,jointPositions,hands,outputs|ConvertTo-Json -Depth 80|Set-Content "$name-info.json"
    $res
}
function New-PoseCamera($p,$t,$f=32){@{state=@{p=$p;t=$t;f=$f}}}
try {
    $chair.position=@(0,0,-.045)
    $grip.grip='right'
    $grip.color='#2B5261'
    $sit=@{base='base-sit';pelvisOffset=@(0,-.3926,0);world=@{background='#e4ebea';objects=@($chair,$grip)}
        camera=New-PoseCamera @(-2.15,1.1,2.15) @(0,.65,.10) 34}
    $s=Save-AssetScene seat $sit
    $tri=Get-Content triangle-offline.json -Raw|ConvertFrom-Json -AsHashtable
    $tri.world=@{background='#E9E4DB';objects=@()}
    $tri.camera=New-PoseCamera @(-.10,.65,2.72) @(-.05,.27,-.13) 31
    $t=Save-AssetScene freeze $tri
    $studio=Get-Content ep-offline.json -Raw|ConvertFrom-Json -AsHashtable
    $sit.world=$studio
    $sit.camera=New-PoseCamera @(-2.15,1.17,3.15) @(.08,.79,0) 33
    $epScene=Save-AssetScene studio $sit '16:9'
    $parts=(Get-Content stack-offline.json -Raw|ConvertFrom-Json -AsHashtable).objects
    foreach($item in $parts){$item.parent='sandwich'}
    $food.position=@(.23,.045,0)
    $food.scale=@(2.25,2.25,2.25)
    $figure.position=@(.60,.045,-.07)
    $figure.scale=@(.28,.28,.28)
    $show=@{base='bboy-stand';world=@{origin=@(3,0,0);background='#F4EDE1';objects=@(
        @{id='stand';type='box';size=@(1.24,.045,.42);position=@(.11,.0225,0);color='#A0C6C4'},
        @{id='sandwich';type='group';position=@(-.16,.045,0);scale=@(2.6,2.6,2.6)},
        $food,$figure
    )+$parts};camera=New-PoseCamera @(2.68,.82,1.60) @(3.10,.205,0) 28}
    $display=Save-AssetScene breakfast $show '16:9'
    $null=Invoke-AssetCli @('stop')
    $reopen=Invoke-AssetCli @('apply','breakfast-saved.json','--out','reopen.png','--keep-cam','--no-frame','--ratio','16:9')
    if(($display.world|ConvertTo-Json -Depth 50) -ne ($reopen.world|ConvertTo-Json -Depth 50)){throw 'World changed on restart'}
    $gripInfo=$s.world.objects|Where-Object id -eq grip-32
    if($s.hands.right -ne 'grip' -or $gripInfo.min[1] -lt $seat.y){throw 'Grip or seat conflict'}
    if($t.rom.overCount -ne 0 -or $t.analysis.contacts -notcontains '头' -or $t.analysis.contacts -notcontains '左手' -or $t.analysis.contacts -notcontains '右手'){throw 'Freeze drift'}
    if($display.world.objects.Count -ne 23 -or $epScene.world.objects.Count -ne 8){throw 'Missing objects'}
    if((Get-FileHash breakfast.png).Hash -ne (Get-FileHash reopen.png).Hash){throw 'Render changed on restart'}
    if([math]::Abs($s.analysis.minY_cm) -gt .1 -or [math]::Abs($t.analysis.minY_cm) -gt .1 -or !$t.analysis.insideSupport){throw 'Support drift'}
    $req=@($events | ForEach-Object {$_.network.requests}|Where-Object {$_.path -like '/files/*'})
    [ordered]@{catalog=$idx.catalogSha256;total=$idx.total;files=$req.Count;fileBytes=($req|Measure-Object -Property bytes -Sum).Sum
        offlineReads=@($events|Where-Object {$_.command -contains '--offline' -and $_.command -contains 'pull'}).Count
        objects=$display.world.objects.Count;reopened=$true;identicalImage=((Get-FileHash breakfast.png).Hash -eq (Get-FileHash reopen.png).Hash)
        seatHeight=$seat.y;seatFloorCm=$s.analysis.minY_cm;pelvis=$s.jointPositions.pelvis;gripCenter=$gripInfo.position;wrist=$s.jointPositions.rightHand
        rightHand=$s.hands.right;gripAboveSeatMM=([math]::Round(($gripInfo.min[1]-$seat.y)*1000,2))
        studioObjects=$epScene.world.objects.Count;freeze=$t.analysis;romOver=$t.rom.overCount}|ConvertTo-Json -Depth 12|Tee-Object -FilePath receipt.json
} finally {& $cli stop|Out-Null}
