param(
    [Parameter(Mandatory=$true)][string]$Output,
    [Parameter(Mandatory=$true)][string]$NodeLicense,
    [string]$MySQL = (Split-Path (Split-Path (Get-Command mysqld.exe).Source)),
    [string]$Node = (Get-Command node.exe).Source
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$out = [IO.Path]::GetFullPath($Output)
$app = Join-Path $out 'SmartAgriculture'
if (Test-Path $out) { throw "Choose a new output directory: $out" }
foreach ($binary in $Node, "$MySQL/bin/mysqld.exe") {
    if ((Get-AuthenticodeSignature $binary).Status -ne 'Valid') { throw "Invalid signature: $binary" }
}
if (!(Test-Path -LiteralPath $NodeLicense -PathType Leaf)) { throw 'Missing Node.js license' }
New-Item -ItemType Directory -Path "$app/runtime/mysql/bin","$app/runtime/mysql/lib","$app/backend","$out/frontend" | Out-Null
Copy-Item $Node "$app/runtime/node.exe"
Copy-Item $NodeLicense "$app/runtime/NODE-LICENSE"
Copy-Item "$MySQL/LICENSE","$MySQL/README","$MySQL/share" "$app/runtime/mysql" -Recurse
Copy-Item "$MySQL/lib/private" "$app/runtime/mysql/lib/" -Recurse
New-Item -ItemType Directory "$app/runtime/mysql/lib/plugin" | Out-Null
Copy-Item "$MySQL/lib/plugin/component_reference_cache.dll" "$app/runtime/mysql/lib/plugin/"
Copy-Item "$MySQL/bin/mysqld.exe" "$app/runtime/mysql/bin"
Get-ChildItem "$MySQL/bin" -Filter '*.dll' | Where-Object Name -NotMatch 'debug' |
    Copy-Item -Destination "$app/runtime/mysql/bin"
Copy-Item "$PSScriptRoot/Start.bat","$PSScriptRoot/README.txt" $app
Copy-Item "$PSScriptRoot/launch.cjs" "$app/backend/"
Copy-Item "$root/database/smart_agriculture_v2.sql" "$app/backend/init.sql"

# Only tracked source files in the allowlist are staged. No local environment or data.
foreach ($file in (git -C $root ls-files -- frontend backend)) {
    if ($file -match '(^|/)\.env' -or $file -match '^backend/(scripts/|server\.js)') { continue }
    if ($file -match '^frontend/') { $to = "$out/$file" } else { $to = "$app/$file" }
    [IO.Directory]::CreateDirectory((Split-Path $to)) | Out-Null
    Copy-Item -LiteralPath "$root/$file" -Destination $to
}
Push-Location "$out/frontend"
try {
    npm.cmd ci --prefer-offline --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Frontend installation failed' }
    $env:VITE_API_BASE_URL='/api'
    $env:VITE_SOCKET_URL=''
    $env:VITE_SOCKET_PATH='/socket.io'
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Vite build failed' }
    Copy-Item dist "$app/web" -Recurse
} finally { Pop-Location }
Push-Location "$app/backend"
try {
    npm.cmd ci --omit=dev --ignore-scripts --prefer-offline --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Backend installation failed' }
} finally { Pop-Location }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($app, "$out/SmartAgriculture-Windows-x64.zip", 'Optimal', $true)
Get-FileHash "$out/SmartAgriculture-Windows-x64.zip"
