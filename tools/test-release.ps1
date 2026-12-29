param([string]$Version='2.1.0')
. "$PSScriptRoot\env.ps1"
if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Expected numeric version'}
$dest=Join-Path $root "dist\$Version"
$manifest=Get-Content -LiteralPath "$dest\SHA256.txt" -Encoding utf8
$expected=@("NearPort-$Version-Windows-x64.zip",'NearPort.exe')
if($manifest.Count -ne $expected.Count){throw 'Unexpected manifest'}
foreach($name in $expected){
    $hash=(Get-FileHash -LiteralPath (Join-Path $dest $name)).Hash
    if($manifest -cnotcontains "$hash  $name"){throw "Mismatched digest for $name"}
}
node .\tools\audit.cjs "$dest\NearPort.exe"
if($LASTEXITCODE -ne 0){throw 'Missing or inconsistent assembly'}
$bin=Join-Path $build 'checks'
Invoke-NearPortBuild restore .\qa\PublishedChecks.csproj --source "$deps\nuget" -v quiet
Invoke-NearPortBuild build .\qa\PublishedChecks.csproj -c Release --no-restore -o $bin '-p:UseSharedCompilation=false' -v quiet
Invoke-NearPortBuild "$bin\PublishedChecks.dll" "$root\src\obj\Release\net10.0-windows\win-x64\NearPort.dll" $bin
