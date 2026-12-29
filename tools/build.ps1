param([switch]$Probe,[switch]$Publish)
. "$PSScriptRoot\env.ps1"
node .\tools\check-ui.cjs
if($LASTEXITCODE -ne 0){throw 'UI translations are out of sync'}
node .\tools\bundle.cjs
if($LASTEXITCODE -ne 0){throw 'UI build failed'}
Get-ChildItem -LiteralPath '.\src\ui' -File -Filter '*.js' | ForEach-Object {node --check $_.FullName; if($LASTEXITCODE -ne 0){throw 'UI syntax error'}}
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /r:System.Drawing.dll /out:build\Icon.exe tools\Icon.cs
if($LASTEXITCODE -ne 0){throw 'Icon compiler failed'}
& .\build\Icon.exe .\build\app.ico
$label=if($Probe){'Probe'}elseif($Publish){'Ship'}else{'Dev'}
$app=Join-Path $build $label
$action=if($Publish){'publish'}else{'build'}
$flags=@('-c','Release','--no-restore','-o',$app,'-p:UseSharedCompilation=false','-p:BuildInParallel=false','-v','quiet')
if($Probe){$flags+='-p:Probe=true'}
Invoke-NearPortBuild $action .\src\NearPort.csproj @flags
$libs=@('lib_manual\netcoreapp3.0\Microsoft.Web.WebView2.Core.dll','lib_manual\netcoreapp3.0\Microsoft.Web.WebView2.WinForms.dll','runtimes\win-x64\native\WebView2Loader.dll')
foreach($lib in $libs){
    $sig=Get-AuthenticodeSignature -LiteralPath "$deps\webview\$lib"
    if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*'){throw ('Unexpected signature for '+$lib)}
}
if(!$Publish -and !(Test-Path -LiteralPath "$app\WebView2Loader.dll")){throw 'Missing WebView2 loader'}
if($Publish -and (Test-Path -LiteralPath "$app\WebView2Loader.dll")){throw 'Loader was not bundled'}
Get-Item -LiteralPath "$app\NearPort.exe" | ForEach-Object {"$($_.FullName)  $($_.Length) bytes"}
