#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$url = 'http://127.0.0.71:18971'
$forward = '127.0.0.71:18971:127.0.0.1:8971'
$hostFolders = @(Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE 'Documents\云服务器访问凭据') -Directory -Filter '国内腾讯云-*')
if ($hostFolders.Count -ne 1) { throw '请先在授权电脑上配置上海服务器连接。' }
$key = Join-Path $hostFolders[0].FullName 'tencent_vps'
$address = $hostFolders[0].Name.Split('-')[-1]
if ($address -notmatch '^\d+\.\d+\.\d+\.\d+$' -or !(Test-Path -LiteralPath $key -PathType Leaf)) { throw '没有找到上海连接配置。' }
$destination = 'ubuntu@'+$address
$ssh = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'
$options = @('-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes',
    '-o','UpdateHostKeys=no','-o','ConnectTimeout=10','-o','ForwardAgent=no','-i',$key)

function Get-StudioTunnel {
    $listeners = @(Get-NetTCPConnection -LocalAddress '127.0.0.71' -LocalPort 18971 -State Listen -ErrorAction SilentlyContinue)
    if (!$listeners.Count) { return $null }
    $proc = Get-CimInstance Win32_Process -Filter ("ProcessId="+$listeners[0].OwningProcess)
    if ($listeners.Count -ne 1 -or $proc.ExecutablePath -ne $ssh -or !$proc.CommandLine.Contains($forward) -or !$proc.CommandLine.Contains($destination)) {
        throw '专用端口被其他程序占用，未打开网页。'
    }
    return $proc.ProcessId
}

$existing = Get-StudioTunnel
Write-Host '正在连接上海私有工作室。首次使用请设置站主邮箱和密码，切勿把密码发到聊天。'
Write-Host '邮箱是登录名。请依次输入邮箱、12 至 128 位密码、重复密码，每项按回车。输入时不会显示字符。'
& $ssh @options -tt $destination 'sudo -n /opt/pose-studio/deploy/studio/private-service.sh connect'
if ($LASTEXITCODE) { throw '上海服务未启动。请查看上方提示，原有作品不受影响。' }
$started = $null
$handler = [Net.Http.HttpClientHandler]::new()
$handler.UseProxy = $false
$handler.AllowAutoRedirect = $false
$client = [Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(5)
try {
    if (!$existing) {
        $info = [Diagnostics.ProcessStartInfo]::new($ssh)
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $allArgs = $options + @('-T','-n','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=60',
            '-o','ServerAliveCountMax=2','-L',$forward,$destination,
            'exec sleep $(( $(cat /opt/pose-studio/pilot-until) - $(date +%s) ))')
        $info.Arguments = ($allArgs | ForEach-Object { '"' + $_ + '"' }) -join ' '
        $started = [Diagnostics.Process]::Start($info)
    }
    $ready = $false
    for ($attempt = 0; $attempt -lt 18; $attempt++) {
        Start-Sleep -Milliseconds 700
        if ($started -and $started.HasExited) { throw '加密连接已退出，请检查本机端口和网络。' }
        $pidNow = Get-StudioTunnel
        if (!$pidNow) { continue }
        if ($started -and $pidNow -ne $started.Id) { throw '加密连接进程与本机端口不符。' }
        try { $me = $client.GetStringAsync($url+'/api/me').GetAwaiter().GetResult() | ConvertFrom-Json }
        catch { continue }
        if ($me.region -ne 'cn' -or !$me.ownerOnly) { throw '服务身份不符，未打开网页。' }
        $ready = $true
        break
    }
    if (!$ready) { throw '工作室暂时不可用，请检查试用期限和流量基线。' }
    Write-Host ("已连接上海工作室 " + $url)
    Start-Process -FilePath ($url+'/#studio')
} catch {
    if ($started -and !$started.HasExited) { $started.Kill() }
    throw
} finally {
    $client.Dispose()
}
