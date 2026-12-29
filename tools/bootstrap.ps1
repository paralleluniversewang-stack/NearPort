# Windows x64, PowerShell 7, Node.js 22+. Tools live under this checkout.
#Requires -Version 7.0
[CmdletBinding()]
param([switch]$Offline)
. "$PSScriptRoot\env.ps1"
if(!$IsWindows -or ![Environment]::Is64BitProcess){throw 'Use 64-bit PowerShell 7 on Windows.'}
if(!(Get-Command npm.cmd -ErrorAction SilentlyContinue) -or [int]((node -p 'process.versions.node.split(".")[0]')) -lt 22){throw 'Node.js 22 or later with npm is required.'}
New-Item -ItemType Directory -Force -Path $deps | Out-Null
function Get-NearPortArchive([string]$Address,[string]$File,[string]$Algorithm,[string]$Hash,[string]$Output){
    $path=Join-Path $deps $File
    if(!(Test-Path -LiteralPath $path)){
        if($Offline -and (Test-Path -LiteralPath $Output)){return}
        if($Offline){throw "Missing cached archive $File"}
        Invoke-WebRequest -Uri $Address -OutFile $path -TimeoutSec 600
    }
    if((Get-FileHash -Algorithm $Algorithm -LiteralPath $path).Hash -ne $Hash){throw "Checksum mismatch for $File"}
    if(!(Test-Path -LiteralPath $Output)){
        New-Item -ItemType Directory -Path $Output -Force|Out-Null
        [IO.Compression.ZipFile]::ExtractToDirectory($path,$Output)
    }
}
Get-NearPortArchive 'https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-win-x64.zip' 'dotnet-sdk-10.0.405-win-x64.zip' 'SHA512' '0F6F74B00A3A610520F722AE54EF00FDD5039DF797EAE23F42ED705A0D7D156759CA4AEDBF888F5039D60D75E9A547E330E03E3F73A567A06C519FB09237C282' "$deps\sdk"
Get-NearPortArchive 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' 'webview.zip' 'SHA256' 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74' "$deps\webview"
if((& $dotnet --version) -ne '10.0.405'){throw 'The pinned .NET SDK is missing.'}
if(!$Offline -or !(Test-Path -LiteralPath "$root\node_modules")){
    $options=@('ci','--no-audit','--no-fund','--ignore-scripts')
    if($Offline){$options+='--offline'}
    & npm.cmd @options
    if($LASTEXITCODE -ne 0){throw 'Failed to restore locked UI dependencies'}
}
& "$PSScriptRoot\get-sodium.ps1" -Offline:$Offline
node .\tools\check-ui.cjs
if($LASTEXITCODE -ne 0){throw 'Interface checks failed'}
