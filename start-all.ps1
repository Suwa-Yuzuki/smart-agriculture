$ErrorActionPreference = 'Stop'
$script:AppRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$script:NoBrowser = @($args) -contains '--no-browser'
$script:NoFirewall = @($args) -contains '--no-firewall'
$script:BackendDir = Join-Path $script:AppRoot 'backend'
$script:FrontendDir = Join-Path $script:AppRoot 'frontend'
$script:AccessLogPath = Join-Path $script:BackendDir 'logs\access.log'
$script:BackendOutLog = Join-Path $script:BackendDir 'logs\launcher-backend.out.log'
$script:BackendErrLog = Join-Path $script:BackendDir 'logs\launcher-backend.err.log'
$script:FrontendOutLog = Join-Path $script:FrontendDir 'logs\launcher-frontend.out.log'
$script:FrontendErrLog = Join-Path $script:FrontendDir 'logs\launcher-frontend.err.log'
$script:DefaultBackendPort = 3000
$script:DefaultFrontendPort = 5173
$script:BackendPort = $script:DefaultBackendPort
$script:FrontendPort = $script:DefaultFrontendPort
$script:BackendExisting = $false
$script:FrontendExisting = $false
$script:PortResolutionNotes = @()

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)

$script:ColorHeader = [System.Drawing.Color]::FromArgb(17, 61, 44)
$script:ColorHeaderDeep = [System.Drawing.Color]::FromArgb(11, 38, 28)
$script:ColorLogHeader = [System.Drawing.Color]::FromArgb(27, 43, 34)
$script:ColorLogBack = [System.Drawing.Color]::FromArgb(7, 15, 11)
$script:ColorLogText = [System.Drawing.Color]::FromArgb(207, 233, 213)
$script:ColorMuted = [System.Drawing.Color]::FromArgb(166, 199, 181)
$script:ColorWhite = [System.Drawing.Color]::White
$script:ColorStarting = [System.Drawing.Color]::FromArgb(255, 209, 102)
$script:ColorRunning = [System.Drawing.Color]::FromArgb(143, 227, 168)
$script:ColorWarning = [System.Drawing.Color]::FromArgb(255, 184, 107)
$script:ColorError = [System.Drawing.Color]::FromArgb(255, 122, 122)
$script:ColorInactive = [System.Drawing.Color]::FromArgb(136, 158, 145)

function Show-LauncherError {
    param(
        [string]$Message,
        [string]$Title = '智慧农业信息管理平台 2.1'
    )
    [void][System.Windows.Forms.MessageBox]::Show(
        $Message,
        $Title,
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error
    )
}

function Test-PortListening {
    param([int]$Port)
    try {
        foreach ($listener in [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()) {
            if ($listener.Port -eq $Port) { return $true }
        }
        return $false
    } catch {
        return $false
    }
}

function Test-PortBindable {
    param([int]$Port)
    $listener = $null
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
        $listener.Start()
        return $true
    } catch {
        return $false
    } finally {
        if ($listener) {
            try { $listener.Stop() } catch {}
        }
    }
}

function Get-FreeServicePort {
    param(
        [int]$StartPort,
        [int]$MaxOffset = 200
    )
    for ($candidate = $StartPort + 1; $candidate -le $StartPort + $MaxOffset; $candidate++) {
        if (-not (Test-PortListening -Port $candidate) -and (Test-PortBindable -Port $candidate)) {
            return $candidate
        }
    }
    return $null
}

function Get-HttpText {
    param(
        [string]$Url,
        [int]$TimeoutMs = 1500
    )
    $response = $null
    $reader = $null
    try {
        $request = [System.Net.HttpWebRequest]::Create($Url)
        $request.Method = 'GET'
        $request.Timeout = $TimeoutMs
        $request.ReadWriteTimeout = $TimeoutMs
        $request.KeepAlive = $false
        $request.Proxy = $null
        try {
            $response = $request.GetResponse()
        } catch [System.Net.WebException] {
            if ($_.Exception.Response) { $response = $_.Exception.Response } else { return $null }
        }
        $stream = $response.GetResponseStream()
        if (-not $stream) { return $null }
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
        return $reader.ReadToEnd()
    } catch {
        return $null
    } finally {
        if ($reader) { try { $reader.Dispose() } catch {} }
        if ($response) { try { $response.Close() } catch {} }
    }
}

function Test-OwnBackend {
    param([int]$Port)
    $text = Get-HttpText -Url "http://127.0.0.1:$Port/api/health" -TimeoutMs 1500
    if (-not $text) { return $false }
    if ($text -match '"app"\s*:\s*"smart-agriculture"') { return $true }
    try {
        $payload = $text | ConvertFrom-Json
        return ([bool]$payload.data -and $payload.data.status -eq 'ok' -and $payload.data.database -eq 'connected')
    } catch {
        return $false
    }
}

function Test-OwnFrontend {
    param([int]$Port)
    $text = Get-HttpText -Url "http://127.0.0.1:$Port/" -TimeoutMs 1500
    if (-not $text) { return $false }
    return ($text -match '智慧农业信息管理平台')
}

function Resolve-ServicePorts {
    $script:BackendPort = $script:DefaultBackendPort
    $script:FrontendPort = $script:DefaultFrontendPort
    $script:BackendExisting = $false
    $script:FrontendExisting = $false
    $script:PortResolutionNotes = @()

    $backendOwn = Test-OwnBackend -Port $script:DefaultBackendPort
    $frontendOwn = Test-OwnFrontend -Port $script:DefaultFrontendPort

    if ($backendOwn) {
        $script:BackendExisting = $true
    } elseif (Test-PortListening -Port $script:DefaultBackendPort) {
        $next = Get-FreeServicePort -StartPort $script:DefaultBackendPort
        if (-not $next) {
            throw "后端默认端口 $($script:DefaultBackendPort) 被占用，且在后续 200 个端口中没有可用端口。请先释放端口后重试。"
        }
        $script:BackendPort = $next
        $script:PortResolutionNotes += "后端端口 $($script:DefaultBackendPort) 被其他程序占用，已自动改用端口 $next。"
    }

    if ($frontendOwn -and $backendOwn) {
        $script:FrontendExisting = $true
    } else {
        if ($frontendOwn) {
            $next = Get-FreeServicePort -StartPort $script:DefaultFrontendPort
            if (-not $next) {
                throw "前端默认端口 $($script:DefaultFrontendPort) 被旧前端占用，且在后续 200 个端口中没有可用端口。请先释放端口后重试。"
            }
            $script:FrontendPort = $next
            $script:PortResolutionNotes += "端口 $($script:DefaultFrontendPort) 上有旧前端仍在运行，但后端无法复用，本次前端自动改用端口 $next。"
        } elseif (Test-PortListening -Port $script:DefaultFrontendPort) {
            $next = Get-FreeServicePort -StartPort $script:DefaultFrontendPort
            if (-not $next) {
                throw "前端默认端口 $($script:DefaultFrontendPort) 被占用，且在后续 200 个端口中没有可用端口。请先释放端口后重试。"
            }
            $script:FrontendPort = $next
            $script:PortResolutionNotes += "前端端口 $($script:DefaultFrontendPort) 被其他程序占用，已自动改用端口 $next。"
        }
    }
}

function Get-ListeningAddresses {
    param([int]$Port)
    try {
        $addresses = New-Object System.Collections.Generic.List[string]
        foreach ($listener in [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()) {
            if ($listener.Port -eq $Port -and $listener.Address) {
                $value = $listener.Address.ToString()
                if (-not $addresses.Contains($value)) { [void]$addresses.Add($value) }
            }
        }
        return $addresses.ToArray()
    } catch {
        return @()
    }
}

function Test-LanListening {
    param([int]$Port)
    $addresses = Get-ListeningAddresses -Port $Port
    return ($addresses -contains '0.0.0.0' -or $addresses -contains '::')
}

function Test-WebsiteTabOpen {
    try {
        $browserNames = @(
            'msedge', 'chrome', 'firefox', 'iexplore', 'opera', 'brave',
            'vivaldi', 'chromium', '360se', '360chrome', 'qqbrowser',
            'sogouexplorer', 'maxthon', 'ucbrowser'
        )
        $windows = Get-Process -Name $browserNames -ErrorAction SilentlyContinue | Where-Object {
            $_.MainWindowTitle -and (
                $_.MainWindowTitle -like '*智慧农业信息管理平台*' -or
                $_.MainWindowTitle -like '*Smart Agriculture*'
            )
        }
        if ($windows) { return $true }
    } catch {
        # Fall through to the Vite connection check.
    }
    try {
        foreach ($connection in [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpConnections()) {
            if (
                $connection.LocalEndPoint.Port -eq $script:FrontendPort -and
                $connection.State -eq [System.Net.NetworkInformation.TcpState]::Established
            ) {
                return $true
            }
        }
    } catch {
        # No active connection information available.
    }
    return $false
}

function Get-LanIPv4 {
    try {
        $configs = Get-NetIPConfiguration -ErrorAction Stop | Where-Object {
            $_.IPv4DefaultGateway -and $_.IPv4Address
        }
        foreach ($config in $configs) {
            foreach ($address in $config.IPv4Address) {
                $ip = $address.IPAddress
                if ($ip -and -not $ip.StartsWith('127.') -and -not $ip.StartsWith('169.254.')) {
                    return $ip
                }
            }
        }
    } catch {
        # Fall back to DNS resolution below.
    }
    try {
        $addresses = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName())
        foreach ($address in $addresses) {
            if ($address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
                $ip = $address.IPAddressToString
                if ($ip -and -not $ip.StartsWith('127.') -and -not $ip.StartsWith('169.254.')) {
                    return $ip
                }
            }
        }
    } catch {
        # No LAN address available.
    }
    return $null
}

function Get-BackendCorsOrigins {
    $origins = New-Object System.Collections.Generic.List[string]
    $envFile = Join-Path $script:BackendDir '.env'
    if (Test-Path -LiteralPath $envFile) {
        $line = Get-Content -LiteralPath $envFile -Encoding UTF8 -ErrorAction SilentlyContinue |
            Where-Object { $_ -match '^CORS_ORIGIN=' } |
            Select-Object -Last 1
        if ($line) {
            $value = $line.Substring($line.IndexOf('=') + 1)
            foreach ($part in $value.Split(',')) {
                $item = $part.Trim()
                if ($item) { [void]$origins.Add($item) }
            }
        }
    }
    foreach ($item in @("http://localhost:$($script:FrontendPort)", "http://127.0.0.1:$($script:FrontendPort)")) {
        [void]$origins.Add($item)
    }
    if ($script:LanIp) {
        [void]$origins.Add("http://$($script:LanIp):$($script:FrontendPort)")
    }
    return (($origins | Select-Object -Unique) -join ',')
}

function Test-LanFirewallRule {
    $ruleName = "name=SmartAgriculture2.0-LAN-$($script:FrontendPort)"
    try {
        $output = & netsh.exe advfirewall firewall show rule $ruleName 2>$null
        if ($LASTEXITCODE -ne 0) { return $false }
        return -not (($output -join "`n") -match 'Enabled:\s+No')
    } catch {
        return $false
    }
}

function Add-LanFirewallRuleElevated {
    $argumentList = @(
        'advfirewall', 'firewall', 'add', 'rule',
        "name=SmartAgriculture2.0-LAN-$($script:FrontendPort)",
        'dir=in', 'action=allow', 'protocol=TCP', "localport=$($script:FrontendPort)",
        'profile=private,domain', 'remoteip=localsubnet', 'enable=yes'
    )
    try {
        Start-Process -FilePath 'netsh.exe' -Verb RunAs -WindowStyle Hidden `
            -ArgumentList $argumentList -Wait -ErrorAction Stop | Out-Null
    } catch {
        return $false
    }
    return (Test-LanFirewallRule)
}

function Confirm-LanFirewallRule {
    param([switch]$Prompt)
    if (Test-LanFirewallRule) { return $true }
    if (-not $script:LanIp) { return $false }
    if ($Prompt) {
        $answer = [System.Windows.Forms.MessageBox]::Show(
            "同一网络下的设备访问网站，需要 Windows 防火墙放行 TCP $($script:FrontendPort)（仅本地子网）。`r`n`r`n是否现在请求管理员权限添加这条规则？",
            '局域网访问配置',
            [System.Windows.Forms.MessageBoxButtons]::YesNo,
            [System.Windows.Forms.MessageBoxIcon]::Question
        )
        if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { return $false }
    }
    return (Add-LanFirewallRuleElevated)
}

function Update-LanFirewallLabel {
    if (-not $script:FirewallLabel) { return }
    if (-not $script:LanIp) {
        $script:FirewallLabel.Text = '未检测到可用的局域网 IP。'
        $script:FirewallLabel.ForeColor = $script:ColorMuted
    } elseif (Test-LanFirewallRule) {
        $script:FirewallLabel.Text = ('局域网防火墙：TCP {0} 已放行（专用/域网络，仅本地子网）。' -f $script:FrontendPort)
        $script:FirewallLabel.ForeColor = $script:ColorRunning
    } else {
        $script:FirewallLabel.Text = ('局域网防火墙：TCP {0} 未放行；点击“局域网访问”可请求管理员授权。' -f $script:FrontendPort)
        $script:FirewallLabel.ForeColor = $script:ColorWarning
    }
}

function Update-AutoOpenCheck {
    if ($script:Closing -or -not $script:ReadyHandled) { return }
    if ($script:NoBrowser -or -not $script:AutoOpenPending -or $script:AutoOpenChecked) { return }
    if (-not $script:AutoOpenCheckAt) {
        if (Test-WebsiteTabOpen) {
            $script:AutoOpenChecked = $true
            $script:AutoOpenPending = $false
        } else {
            $script:AutoOpenCheckAt = (Get-Date).AddSeconds(2)
        }
        return
    }
    if ((Get-Date) -lt $script:AutoOpenCheckAt) { return }
    $script:AutoOpenChecked = $true
    $script:AutoOpenPending = $false
    if (-not (Test-WebsiteTabOpen)) {
        try { Start-Process -FilePath $script:LocalUserUrl | Out-Null } catch {}
    }
}

function Set-StatusLabel {
    param(
        [System.Windows.Forms.Label]$Label,
        [string]$Text,
        [System.Drawing.Color]$Color
    )
    if ($Label.Text -ne $Text) { $Label.Text = $Text }
    if ($Label.ForeColor -ne $Color) { $Label.ForeColor = $Color }
}

function Test-ProcessExited {
    param($Process)
    if (-not $Process) { return $true }
    try {
        return $Process.HasExited
    } catch {
        return $true
    }
}

function Stop-ProcessTree {
    param([int]$ProcessId)
    if (-not $ProcessId) { return }
    try {
        & taskkill.exe /PID $ProcessId /T /F 2>$null | Out-Null
    } catch {
        try { Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue } catch {}
    }
}

function Stop-ManagedServices {
    if ($script:BackendManaged -and $script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess)) {
        Stop-ProcessTree -ProcessId $script:BackendProcess.Id
    }
    if ($script:FrontendManaged -and $script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess)) {
        Stop-ProcessTree -ProcessId $script:FrontendProcess.Id
    }
    $script:BackendManaged = $false
    $script:FrontendManaged = $false
}

function Show-ProcessFailure {
    param(
        [string]$Name,
        [string]$OutLog,
        [string]$ErrLog
    )
    $parts = @()
    foreach ($path in @($OutLog, $ErrLog)) {
        if (Test-Path -LiteralPath $path) {
            $tail = Get-Content -LiteralPath $path -Tail 8 -Encoding UTF8 -ErrorAction SilentlyContinue
            if ($tail) { $parts += $tail }
        }
    }
    $detail = ($parts -join "`r`n").Trim()
    if ($detail.Length -gt 1800) { $detail = $detail.Substring($detail.Length - 1800) }
    if (-not $detail) { $detail = '没有可用的启动日志。' }
    Show-LauncherError -Message "$Name 启动失败。请检查 MySQL、端口占用和依赖安装情况。`r`n`r`n$detail" -Title '服务启动失败'
}

function Initialize-AccessLog {
    if ($script:LogInitialized) { return }
    $script:LogOffset = 0
    try {
        if (Test-Path -LiteralPath $script:AccessLogPath) {
            $script:LogOffset = (Get-Item -LiteralPath $script:AccessLogPath).Length
        }
    } catch {
        $script:LogOffset = 0
    }
    $script:LogHasData = $false
    $script:LogInitialized = $true
    if ($script:LogBox) {
        $script:LogBox.Text = "等待本次启动的接口访问日志...`r`n文件日志按客户端 IP 保存在项目目录的 访问日志\ 文件夹中。"
    }
}

function Update-AccessLog {
    if (-not (Test-Path -LiteralPath $script:AccessLogPath)) { return }
    if (-not $script:LogInitialized) {
        Initialize-AccessLog
        return
    }
    try {
        $fs = [System.IO.File]::Open($script:AccessLogPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            if ($fs.Length -lt $script:LogOffset) { $script:LogOffset = 0 }
            if ($fs.Length -eq $script:LogOffset) { return }
            [void]$fs.Seek($script:LogOffset, [System.IO.SeekOrigin]::Begin)
            $reader = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8)
            $chunk = $reader.ReadToEnd()
            $script:LogOffset = $fs.Length
            if ($chunk) {
                if (-not $script:LogHasData) {
                    $script:LogBox.Text = ''
                    $script:LogHasData = $true
                }
                $script:LogBox.AppendText($chunk)
                if ($script:LogBox.TextLength -gt 350000) {
                    $script:LogBox.Select(0, 80000)
                    $script:LogBox.SelectedText = ''
                }
                $script:LogBox.SelectionStart = $script:LogBox.TextLength
                $script:LogBox.ScrollToCaret()
            }
        } finally {
            if ($reader) { $reader.Dispose() }
            $fs.Dispose()
        }
    } catch {
        # Ignore transient file-share/page-boundary errors.
    }
}

function Update-ServiceStatus {
    if ($script:Closing -or $script:ServicesStopped) { return }
    if ($script:ReadyHandled) {
        Update-AutoOpenCheck
        $script:ReadyCheckCounter = [int]$script:ReadyCheckCounter + 1
        if ($script:ReadyCheckCounter -lt 5) { return }
        $script:ReadyCheckCounter = 0
    }
    $backendUp = Test-PortListening -Port $script:BackendPort
    $frontendUp = Test-PortListening -Port $script:FrontendPort
    $backendPortText = if ($script:BackendPort -ne $script:DefaultBackendPort) { "，端口 $($script:BackendPort)" } else { '' }
    $frontendPortText = if ($script:FrontendPort -ne $script:DefaultFrontendPort) { "，端口 $($script:FrontendPort)" } else { '' }

    if ($script:BackendFailShown) {
        Set-StatusLabel $script:BackendStatusLabel '● 后端：启动失败' $script:ColorError
    } elseif ($backendUp) {
        if ($script:BackendManaged) {
            Set-StatusLabel $script:BackendStatusLabel "● 后端：运行中（本次启动$backendPortText）" $script:ColorRunning
        } else {
            Set-StatusLabel $script:BackendStatusLabel "● 后端：运行中（已有服务$backendPortText）" $script:ColorRunning
        }
    } elseif ($script:BackendProcess -and (Test-ProcessExited $script:BackendProcess)) {
        $script:BackendFailShown = $true
        Set-StatusLabel $script:BackendStatusLabel '● 后端：启动失败' $script:ColorError
        Show-ProcessFailure -Name '后端' -OutLog $script:BackendOutLog -ErrLog $script:BackendErrLog
    } elseif ($script:BackendManaged) {
        Set-StatusLabel $script:BackendStatusLabel "● 后端：启动中$backendPortText..." $script:ColorStarting
    } else {
        Set-StatusLabel $script:BackendStatusLabel "● 后端：未运行$backendPortText" $script:ColorWarning
    }

    if ($script:FrontendFailShown) {
        Set-StatusLabel $script:FrontendStatusLabel '● 前端：启动失败' $script:ColorError
    } elseif ($frontendUp) {
        if (Test-LanListening -Port $script:FrontendPort) {
            Set-StatusLabel $script:FrontendStatusLabel "● 前端：运行中（支持局域网$frontendPortText）" $script:ColorRunning
        } else {
            Set-StatusLabel $script:FrontendStatusLabel "● 前端：运行中（仅本机$frontendPortText）" $script:ColorWarning
        }
    } elseif ($script:FrontendProcess -and (Test-ProcessExited $script:FrontendProcess)) {
        $script:FrontendFailShown = $true
        Set-StatusLabel $script:FrontendStatusLabel '● 前端：启动失败' $script:ColorError
        Show-ProcessFailure -Name '前端' -OutLog $script:FrontendOutLog -ErrLog $script:FrontendErrLog
    } elseif ($script:FrontendManaged) {
        Set-StatusLabel $script:FrontendStatusLabel "● 前端：启动中$frontendPortText..." $script:ColorStarting
    } else {
        Set-StatusLabel $script:FrontendStatusLabel "● 前端：未运行$frontendPortText" $script:ColorWarning
    }

    if ($backendUp -and $frontendUp -and -not $script:ReadyHandled) {
        $script:ReadyHandled = $true
        $script:ReadyCheckCounter = 0
        if (Test-LanListening -Port $script:FrontendPort) {
            $script:LanUrlLabel.Text = if ($script:LanIp) {
                "局域网访问   http://$($script:LanIp):$($script:FrontendPort)/login  （同一网络设备可访问）"
            } else {
                '局域网访问   未检测到可用的局域网 IP'
            }
        } else {
            $script:LanUrlLabel.Text = '局域网访问   当前前端仅监听本机，局域网设备暂不可访问'
            $script:LanUrlLabel.ForeColor = $script:ColorWarning
        }
        Set-ActionButtonEnabled -Button $script:OpenLanButton -Enabled ([bool]$script:LanIp -and (Test-LanListening -Port $script:FrontendPort))
        if (-not $script:FirewallChecked) {
            $script:FirewallChecked = $true
            if (-not $script:NoFirewall -and (Test-LanListening -Port $script:FrontendPort)) {
                [void](Confirm-LanFirewallRule -Prompt)
            }
            Update-LanFirewallLabel
        }
        try {
            if ($script:RefreshTimer) { $script:RefreshTimer.Interval = 1000 }
        } catch {
            # Keep the current refresh interval if the timer is not ready yet.
        }
    }

    $startingService = (
        ($script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess) -and -not $backendUp) -or
        ($script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess) -and -not $frontendUp)
    )
    $canStart = (-not $startingService) -and (-not ($backendUp -and $frontendUp))
    Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $canStart
    if ($script:StopServicesButton) {
        $canStop = [bool](
            ($script:BackendManaged -and $script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess)) -or
            ($script:FrontendManaged -and $script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess))
        )
        Set-ActionButtonEnabled -Button $script:StopServicesButton -Enabled $canStop
    }
}

function Start-ProjectServices {
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $nodeCommand) { $nodeCommand = Get-Command node -ErrorAction SilentlyContinue }
    $npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npmCommand) { $npmCommand = Get-Command npm -ErrorAction SilentlyContinue }
    if (-not $nodeCommand -or -not $npmCommand) {
        throw '未找到 Node.js 或 npm，请先安装 Node.js 18 或更高版本。'
    }
    $nodePath = $nodeCommand.Source
    $viteBin = Join-Path $script:FrontendDir 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $viteBin)) {
        throw '未找到前端 Vite 依赖，请先运行 npm install。'
    }

    New-Item -ItemType Directory -Force -Path (Join-Path $script:BackendDir 'logs') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $script:FrontendDir 'logs') | Out-Null

    $script:ServicesStopped = $false
    $script:ReadyHandled = $false
    $script:BackendFailShown = $false
    $script:FrontendFailShown = $false
    $script:AutoOpenPending = -not $script:NoBrowser
    $script:AutoOpenChecked = $false
    $script:AutoOpenCheckAt = $null
    $script:ReadyCheckCounter = 0
    if ($script:StartServicesButton) {
        Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $false
    }
    try {
        if ($script:RefreshTimer) { $script:RefreshTimer.Interval = 500 }
    } catch {
        # The timer will start after the services are launched.
    }

    $backendPortText = if ($script:BackendPort -ne $script:DefaultBackendPort) { "，端口 $($script:BackendPort)" } else { '' }
    $frontendPortText = if ($script:FrontendPort -ne $script:DefaultFrontendPort) { "，端口 $($script:FrontendPort)" } else { '' }

    if (Test-PortListening -Port $script:BackendPort) {
        if (-not ($script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess))) {
            $script:BackendManaged = $false
            $script:BackendProcess = $null
        }
        Set-StatusLabel $script:BackendStatusLabel "● 后端：运行中（已有服务$backendPortText）" $script:ColorRunning
    } else {
        if ($script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess)) {
            Set-StatusLabel $script:BackendStatusLabel '● 后端：启动中...' $script:ColorStarting
        } else {
            $env:CORS_ORIGIN = Get-BackendCorsOrigins
            $previousPort = $env:PORT
            try {
                $env:PORT = [string]$script:BackendPort
                $script:BackendProcess = Start-Process -FilePath $nodePath -ArgumentList @('server.js') `
                    -WorkingDirectory $script:BackendDir -WindowStyle Hidden -PassThru `
                    -RedirectStandardOutput $script:BackendOutLog -RedirectStandardError $script:BackendErrLog
            } finally {
                if ($null -eq $previousPort) {
                    Remove-Item Env:PORT -ErrorAction SilentlyContinue
                } else {
                    $env:PORT = $previousPort
                }
            }
            $script:BackendManaged = $true
            Set-StatusLabel $script:BackendStatusLabel '● 后端：启动中...' $script:ColorStarting
        }
    }

    if (Test-PortListening -Port $script:FrontendPort) {
        if (-not ($script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess))) {
            $script:FrontendManaged = $false
            $script:FrontendProcess = $null
        }
        if (Test-LanListening -Port $script:FrontendPort) {
            Set-StatusLabel $script:FrontendStatusLabel "● 前端：运行中（支持局域网$frontendPortText）" $script:ColorRunning
        } else {
            Set-StatusLabel $script:FrontendStatusLabel "● 前端：运行中（仅本机$frontendPortText）" $script:ColorWarning
        }
    } else {
        if ($script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess)) {
            Set-StatusLabel $script:FrontendStatusLabel '● 前端：启动中...' $script:ColorStarting
        } else {
            $env:SMART_AGRI_BACKEND_PORT = [string]$script:BackendPort
            $script:FrontendProcess = Start-Process -FilePath $nodePath `
                -ArgumentList @('node_modules\vite\bin\vite.js', '--host', '0.0.0.0', '--port', [string]$script:FrontendPort) `
                -WorkingDirectory $script:FrontendDir -WindowStyle Hidden -PassThru `
                -RedirectStandardOutput $script:FrontendOutLog -RedirectStandardError $script:FrontendErrLog
            $script:FrontendManaged = $true
            Set-StatusLabel $script:FrontendStatusLabel '● 前端：启动中...' $script:ColorStarting
        }
    }

    $canStop = [bool](
        ($script:BackendManaged -and $script:BackendProcess -and -not (Test-ProcessExited $script:BackendProcess)) -or
        ($script:FrontendManaged -and $script:FrontendProcess -and -not (Test-ProcessExited $script:FrontendProcess))
    )
    Set-ActionButtonEnabled -Button $script:StopServicesButton -Enabled $canStop
    if ($script:BackendManaged -or $script:FrontendManaged) {
        $note = '本窗口托管本次启动的服务：关闭窗口会停止它们；绿色“运行中”表示服务可用。'
    } else {
        $note = '检测到已有服务正在运行；本窗口仅显示状态与接口日志，关闭窗口不会停止已有服务。'
    }
    if ($script:PortResolutionNotes.Count -gt 0) {
        $note = "$($script:PortResolutionNotes -join ' ') $note"
    }
    $script:ManagedNoteLabel.Text = $note
}

function New-HeaderButton {
    param([string]$Text, [int]$Width = 108)
    $button = New-Object System.Windows.Forms.Button
    $button.Text = $Text
    $button.Width = $Width
    $button.Height = 34
    $button.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $button.FlatAppearance.BorderSize = 1
    $button.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(121, 185, 148)
    $button.BackColor = [System.Drawing.Color]::FromArgb(37, 105, 76)
    $button.ForeColor = [System.Drawing.Color]::White
    $button.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Regular)
    $button.Cursor = [System.Windows.Forms.Cursors]::Hand
    return $button
}

function Set-ActionButtonEnabled {
    param(
        [System.Windows.Forms.Button]$Button,
        [bool]$Enabled
    )
    if (-not $Button) { return }
    if ($Button.Enabled -eq $Enabled) { return }
    $Button.Enabled = $Enabled
    if ($Enabled) {
        $Button.BackColor = [System.Drawing.Color]::FromArgb(37, 105, 76)
        $Button.ForeColor = [System.Drawing.Color]::White
    } else {
        $Button.BackColor = [System.Drawing.Color]::FromArgb(27, 62, 47)
        $Button.ForeColor = [System.Drawing.Color]::FromArgb(112, 140, 124)
    }
}

try {
    $script:LanIp = Get-LanIPv4
    Resolve-ServicePorts
    $script:LocalUserUrl = "http://127.0.0.1:$($script:FrontendPort)/login"
    $script:LocalAdminUrl = "http://127.0.0.1:$($script:FrontendPort)/admin/login"
    $script:LocalApiUrl = "http://127.0.0.1:$($script:BackendPort)/api/health"
    $script:LanUserUrl = if ($script:LanIp) { "http://$($script:LanIp):$($script:FrontendPort)/login" } else { $null }
    $script:LanAdminUrl = if ($script:LanIp) { "http://$($script:LanIp):$($script:FrontendPort)/admin/login" } else { $null }

    $script:LogOffset = 0
    $script:LogInitialized = $false
    $script:LogHasData = $false
    $script:Closing = $false
    $script:ServicesStopped = $false
    $script:FirewallChecked = $false
    $script:ReadyHandled = $false
    $script:ReadyCheckCounter = 0
    $script:AutoOpenPending = -not $script:NoBrowser
    $script:AutoOpenChecked = $false
    $script:AutoOpenCheckAt = $null
    $script:BackendManaged = $false
    $script:FrontendManaged = $false
    $script:BackendProcess = $null
    $script:FrontendProcess = $null
    $script:BackendFailShown = $false
    $script:FrontendFailShown = $false

    $form = New-Object System.Windows.Forms.Form
    $script:Form = $form
    $form.Text = '智慧农业信息管理平台 2.1 · 启动控制台'
    $form.ClientSize = New-Object System.Drawing.Size(1280, 820)
    $form.MinimumSize = New-Object System.Drawing.Size(1180, 700)
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.BackColor = [System.Drawing.Color]::FromArgb(8, 13, 10)
    $form.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Regular)

    $layout = New-Object System.Windows.Forms.TableLayoutPanel
    $layout.Dock = [System.Windows.Forms.DockStyle]::Fill
    $layout.ColumnCount = 1
    $layout.RowCount = 3
    $layout.BackColor = $form.BackColor
    $layout.Margin = New-Object System.Windows.Forms.Padding(0)
    $layout.Padding = New-Object System.Windows.Forms.Padding(0)

    $rowHeader = New-Object System.Windows.Forms.RowStyle
    $rowHeader.SizeType = [System.Windows.Forms.SizeType]::Absolute
    $rowHeader.Height = 250
    $rowLogHeader = New-Object System.Windows.Forms.RowStyle
    $rowLogHeader.SizeType = [System.Windows.Forms.SizeType]::Absolute
    $rowLogHeader.Height = 38
    $rowLog = New-Object System.Windows.Forms.RowStyle
    $rowLog.SizeType = [System.Windows.Forms.SizeType]::Percent
    $rowLog.Height = 100
    [void]$layout.RowStyles.Add($rowHeader)
    [void]$layout.RowStyles.Add($rowLogHeader)
    [void]$layout.RowStyles.Add($rowLog)

    $header = New-Object System.Windows.Forms.Panel
    $header.Dock = [System.Windows.Forms.DockStyle]::Fill
    $header.Size = New-Object System.Drawing.Size(1280, 250)
    $header.BackColor = $script:ColorHeader
    $header.Margin = New-Object System.Windows.Forms.Padding(0)

    $title = New-Object System.Windows.Forms.Label
    $title.Text = '智慧农业信息管理平台 2.1'
    $title.AutoSize = $true
    $title.Location = New-Object System.Drawing.Point(28, 16)
    $title.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 21, [System.Drawing.FontStyle]::Bold)
    $title.ForeColor = $script:ColorWhite
    $title.BackColor = [System.Drawing.Color]::Transparent

    $subtitle = New-Object System.Windows.Forms.Label
    $subtitle.Text = '一键启动控制台 · 顶部状态固定 · 接口访问日志按 IP 归档'
    $subtitle.AutoSize = $true
    $subtitle.Location = New-Object System.Drawing.Point(31, 56)
    $subtitle.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 10, [System.Drawing.FontStyle]::Regular)
    $subtitle.ForeColor = $script:ColorMuted
    $subtitle.BackColor = [System.Drawing.Color]::Transparent

    $script:BackendStatusLabel = New-Object System.Windows.Forms.Label
    $script:BackendStatusLabel.AutoSize = $true
    $script:BackendStatusLabel.Location = New-Object System.Drawing.Point(31, 94)
    $script:BackendStatusLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 10, [System.Drawing.FontStyle]::Bold)
    $script:BackendStatusLabel.ForeColor = $script:ColorStarting
    $script:BackendStatusLabel.BackColor = [System.Drawing.Color]::Transparent
    $script:BackendStatusLabel.Text = '● 后端：正在检查...'

    $script:FrontendStatusLabel = New-Object System.Windows.Forms.Label
    $script:FrontendStatusLabel.AutoSize = $true
    $script:FrontendStatusLabel.Location = New-Object System.Drawing.Point(31, 122)
    $script:FrontendStatusLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 10, [System.Drawing.FontStyle]::Bold)
    $script:FrontendStatusLabel.ForeColor = $script:ColorStarting
    $script:FrontendStatusLabel.BackColor = [System.Drawing.Color]::Transparent
    $script:FrontendStatusLabel.Text = '● 前端：正在检查...'

    $localUrlLabel = New-Object System.Windows.Forms.Label
    $localUrlLabel.Text = "本机访问   用户端 $($script:LocalUserUrl)    管理端 $($script:LocalAdminUrl)"
    $localUrlLabel.AutoSize = $true
    $localUrlLabel.Location = New-Object System.Drawing.Point(31, 157)
    $localUrlLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Regular)
    $localUrlLabel.ForeColor = [System.Drawing.Color]::FromArgb(222, 239, 227)
    $localUrlLabel.BackColor = [System.Drawing.Color]::Transparent

    $script:LanUrlLabel = New-Object System.Windows.Forms.Label
    $script:LanUrlLabel.Text = if ($script:LanIp) {
        "局域网访问   http://$($script:LanIp):$($script:FrontendPort)/login  （同一网络设备可访问）"
    } else {
        '局域网访问   未检测到可用的局域网 IP'
    }
    $script:LanUrlLabel.AutoSize = $true
    $script:LanUrlLabel.Location = New-Object System.Drawing.Point(31, 183)
    $script:LanUrlLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Bold)
    $script:LanUrlLabel.ForeColor = [System.Drawing.Color]::FromArgb(255, 222, 153)
    $script:LanUrlLabel.BackColor = [System.Drawing.Color]::Transparent

    $script:ManagedNoteLabel = New-Object System.Windows.Forms.Label
    $script:ManagedNoteLabel.AutoSize = $true
    $script:ManagedNoteLabel.Location = New-Object System.Drawing.Point(31, 211)
    $script:ManagedNoteLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 8, [System.Drawing.FontStyle]::Regular)
    $script:ManagedNoteLabel.ForeColor = $script:ColorMuted
    $script:ManagedNoteLabel.BackColor = [System.Drawing.Color]::Transparent
    $script:ManagedNoteLabel.Text = '正在检查服务状态...'

    $script:FirewallLabel = New-Object System.Windows.Forms.Label
    $script:FirewallLabel.Text = '正在检查局域网防火墙...'
    $script:FirewallLabel.AutoSize = $true
    $script:FirewallLabel.Location = New-Object System.Drawing.Point(31, 229)
    $script:FirewallLabel.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 8, [System.Drawing.FontStyle]::Regular)
    $script:FirewallLabel.ForeColor = [System.Drawing.Color]::FromArgb(137, 172, 152)
    $script:FirewallLabel.BackColor = [System.Drawing.Color]::Transparent

    $script:OpenUserButton = New-HeaderButton -Text '打开用户端' -Width 108
    $script:OpenAdminButton = New-HeaderButton -Text '打开管理端' -Width 108
    $script:OpenLanButton = New-HeaderButton -Text '局域网访问' -Width 104
    $script:StartServicesButton = New-HeaderButton -Text '启动服务' -Width 94
    $script:StopServicesButton = New-HeaderButton -Text '停止服务' -Width 94
    Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $false
    Set-ActionButtonEnabled -Button $script:StopServicesButton -Enabled $false
    Set-ActionButtonEnabled -Button $script:OpenLanButton -Enabled $false

    $buttons = New-Object System.Windows.Forms.FlowLayoutPanel
    $buttons.FlowDirection = [System.Windows.Forms.FlowDirection]::LeftToRight
    $buttons.WrapContents = $false
    $buttons.AutoSize = $true
    $buttons.BackColor = [System.Drawing.Color]::Transparent
    $buttons.Location = New-Object System.Drawing.Point(716, 22)
    $buttons.Anchor = [System.Windows.Forms.AnchorStyles]::Top -bor [System.Windows.Forms.AnchorStyles]::Right
    [void]$buttons.Controls.Add($script:OpenUserButton)
    [void]$buttons.Controls.Add($script:OpenAdminButton)
    [void]$buttons.Controls.Add($script:OpenLanButton)
    [void]$buttons.Controls.Add($script:StartServicesButton)
    [void]$buttons.Controls.Add($script:StopServicesButton)

    $header.Controls.Add($title)
    $header.Controls.Add($subtitle)
    $header.Controls.Add($script:BackendStatusLabel)
    $header.Controls.Add($script:FrontendStatusLabel)
    $header.Controls.Add($localUrlLabel)
    $header.Controls.Add($script:LanUrlLabel)
    $header.Controls.Add($script:ManagedNoteLabel)
    $header.Controls.Add($script:FirewallLabel)
    $header.Controls.Add($buttons)

    $logHeader = New-Object System.Windows.Forms.Panel
    $logHeader.Dock = [System.Windows.Forms.DockStyle]::Fill
    $logHeader.Size = New-Object System.Drawing.Size(1280, 38)
    $logHeader.BackColor = $script:ColorLogHeader
    $logHeader.Margin = New-Object System.Windows.Forms.Padding(0)

    $logTitle = New-Object System.Windows.Forms.Label
    $logTitle.Text = '接口访问日志（实时）'
    $logTitle.AutoSize = $true
    $logTitle.Location = New-Object System.Drawing.Point(10, 7)
    $logTitle.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 10, [System.Drawing.FontStyle]::Bold)
    $logTitle.ForeColor = $script:ColorWhite
    $logTitle.BackColor = [System.Drawing.Color]::Transparent

    $logSource = New-Object System.Windows.Forms.Label
    $logSource.Text = '本次启动实时显示 · 文件归档：访问日志\本机 与 各 IP 文件夹'
    $logSource.AutoSize = $false
    $logSource.Dock = [System.Windows.Forms.DockStyle]::Right
    $logSource.Width = 520
    $logSource.Height = 38
    $logSource.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
    $logSource.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 8, [System.Drawing.FontStyle]::Regular)
    $logSource.ForeColor = $script:ColorMuted
    $logSource.BackColor = [System.Drawing.Color]::Transparent

    $script:LogBox = New-Object System.Windows.Forms.RichTextBox
    $script:LogBox.Dock = [System.Windows.Forms.DockStyle]::Fill
    $script:LogBox.BackColor = $script:ColorLogBack
    $script:LogBox.ForeColor = $script:ColorLogText
    $script:LogBox.Font = [System.Drawing.Font]::new('Consolas', 10, [System.Drawing.FontStyle]::Regular)
    $script:LogBox.BorderStyle = [System.Windows.Forms.BorderStyle]::None
    $script:LogBox.ReadOnly = $true
    $script:LogBox.WordWrap = $true
    $script:LogBox.DetectUrls = $false
    $script:LogBox.HideSelection = $false
    $script:LogBox.ScrollBars = [System.Windows.Forms.RichTextBoxScrollBars]::ForcedVertical
    $script:LogBox.Margin = New-Object System.Windows.Forms.Padding(0)
    $script:LogBox.Text = "等待接口访问日志...`r`n打开登录页或访问接口后，日志会在这里实时追加，顶部状态区保持固定。"

    $logHeader.Controls.Add($logTitle)
    $logHeader.Controls.Add($logSource)

    [void]$layout.Controls.Add($header, 0, 0)
    [void]$layout.Controls.Add($logHeader, 0, 1)
    [void]$layout.Controls.Add($script:LogBox, 0, 2)
    $form.Controls.Add($layout)

    $script:OpenUserButton.Add_Click({
        try { Start-Process -FilePath $script:LocalUserUrl | Out-Null } catch {}
    })
    $script:OpenAdminButton.Add_Click({
        try { Start-Process -FilePath $script:LocalAdminUrl | Out-Null } catch {}
    })
    $script:OpenLanButton.Add_Click({
        if ($script:LanUserUrl) {
        if (Test-LanListening -Port $script:FrontendPort) {
                if (-not $script:NoFirewall -and -not (Test-LanFirewallRule)) {
                    [void](Confirm-LanFirewallRule -Prompt)
                }
                Update-LanFirewallLabel
            }
            try { Start-Process -FilePath $script:LanUserUrl | Out-Null } catch {}
        }
    })
    $script:StartServicesButton.Add_Click({
        try {
            Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $false
            Set-ActionButtonEnabled -Button $script:StopServicesButton -Enabled $false
            $script:ManagedNoteLabel.Text = '正在启动后端与前端服务...'
            Start-ProjectServices
        } catch {
            Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $true
            Show-LauncherError -Message $_.Exception.Message -Title '启动服务失败'
        }
    })
    $script:StopServicesButton.Add_Click({
        if (-not $script:BackendManaged -and -not $script:FrontendManaged) {
            [void][System.Windows.Forms.MessageBox]::Show(
                '当前服务不是由本次启动器启动，启动器不会停止它。',
                '停止服务',
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Information
            )
            return
        }
        $script:ServicesStopped = $true
        $script:AutoOpenPending = $false
        Stop-ManagedServices
        $script:BackendProcess = $null
        $script:FrontendProcess = $null
        $script:ReadyHandled = $false
        $script:BackendFailShown = $false
        $script:FrontendFailShown = $false
        Set-ActionButtonEnabled -Button $script:StopServicesButton -Enabled $false
        Set-ActionButtonEnabled -Button $script:StartServicesButton -Enabled $true
        $backendStillUp = Test-PortListening -Port $script:BackendPort
        $frontendStillUp = Test-PortListening -Port $script:FrontendPort
        if ($backendStillUp) {
            Set-StatusLabel $script:BackendStatusLabel '● 后端：运行中（已有服务）' $script:ColorRunning
        } else {
            Set-StatusLabel $script:BackendStatusLabel '● 后端：已停止' $script:ColorInactive
        }
        if ($frontendStillUp) {
        if (Test-LanListening -Port $script:FrontendPort) {
                Set-StatusLabel $script:FrontendStatusLabel '● 前端：运行中（已有服务）' $script:ColorRunning
            } else {
                Set-StatusLabel $script:FrontendStatusLabel '● 前端：运行中（已有服务，仅本机）' $script:ColorWarning
            }
        } else {
            Set-StatusLabel $script:FrontendStatusLabel '● 前端：已停止' $script:ColorInactive
        }
        Set-ActionButtonEnabled -Button $script:OpenLanButton -Enabled ([bool]$script:LanIp -and $frontendStillUp -and (Test-LanListening -Port $script:FrontendPort))
        if ($backendStillUp -or $frontendStillUp) {
            $script:ManagedNoteLabel.Text = '本次启动的服务已停止；仍有外部服务在运行，可点击“启动服务”补启动缺少的服务。'
        } else {
            $script:ManagedNoteLabel.Text = '服务已停止；可点击“启动服务”重新启动。'
        }
    })

    $form.Add_FormClosing({
        $script:Closing = $true
        try {
            if ($script:RefreshTimer) { $script:RefreshTimer.Stop() }
        } catch {
            # Best effort on exit.
        }
        try {
            Stop-ManagedServices
        } catch {
            # Best effort on exit.
        }
        try {
            if ($script:LogBox) { $script:LogBox.Clear() }
        } catch {
            # The log panel may already be disposing.
        }
    })

    $script:RefreshTimer = New-Object System.Windows.Forms.Timer
    $script:RefreshTimer.Interval = 500
    $script:RefreshTimer.Add_Tick({
        try {
            Update-ServiceStatus
            Update-AccessLog
        } catch {
            # Keep the dashboard alive; service status will refresh on the next tick.
        }
    })

    Initialize-AccessLog
    Start-ProjectServices
    $script:RefreshTimer.Start()

    [void][System.Windows.Forms.Application]::Run($form)
} catch {
    try { $script:RefreshTimer.Stop() } catch {}
    try { Stop-ManagedServices } catch {}
    Show-LauncherError -Message $_.Exception.Message -Title '启动失败'
    exit 1
}
