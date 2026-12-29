param([switch]$Offline)
. "$PSScriptRoot\env.ps1"
$feed=if($Offline){"$deps\nuget"}else{'https://api.nuget.org/v3/index.json'}
$lock=if(Test-Path -LiteralPath '.\src\packages.lock.json'){'--locked-mode'}else{'--use-lock-file'}
Invoke-NearPortBuild restore .\src\NearPort.csproj --source $feed $lock --disable-parallel '-p:NuGetAudit=false' '-p:UseSharedCompilation=false'
