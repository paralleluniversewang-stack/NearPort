$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$build=Join-Path $root 'build'
$deps=Join-Path $build 'deps'
$env:DOTNET_ROOT=Join-Path $deps 'sdk'
$dotnet=Join-Path $env:DOTNET_ROOT 'dotnet.exe'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE='false'
$env:DOTNET_CLI_HOME=Join-Path $build 'cli'
$env:NUGET_PACKAGES=Join-Path $deps 'nuget'
$env:NUGET_HTTP_CACHE_PATH=Join-Path $deps 'nuget-http'
$env:NUGET_XMLDOC_MODE='skip'
$env:DOTNET_NOLOGO='1'
$env:DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE='1'
$env:MSBUILDDISABLENODEREUSE='1'
$env:DOTNET_CLI_USE_MSBUILD_SERVER='0'
$env:DOTNET_SKIP_FIRST_TIME_EXPERIENCE='1'
$env:DOTNET_ADD_GLOBAL_TOOLS_TO_PATH='0'
$env:DOTNET_MULTILEVEL_LOOKUP='0'
function Invoke-NearPortBuild {
    & $dotnet @args
    if($LASTEXITCODE -ne 0){throw 'dotnet step failed'}
}
