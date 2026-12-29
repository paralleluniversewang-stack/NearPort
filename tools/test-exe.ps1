param([string]$Binary='build\Ship\NearPort.exe',[switch]$Only,[switch]$FromZip)
. "$PSScriptRoot\env.ps1"
$original=(Get-Item -LiteralPath $Binary).FullName
$base=Join-Path $build ('verify\run-'+[DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff'))
$launch=Join-Path $base '新用户 · New PC'
$temp=Join-Path $base '系统临时目录'
$unpack=Join-Path $base '运行组件'
New-Item -ItemType Directory -Force -Path $launch,$temp,$unpack|Out-Null
$sha=(Get-FileHash -LiteralPath $original).Hash
$count=1
if($FromZip){
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $v=(Get-Item -LiteralPath $original).VersionInfo.ProductVersion
    if($v -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid version'}
    $file=Join-Path $root "dist\$v\NearPort-$v-Windows-x64.zip"
    $zip=[IO.Compression.ZipFile]::OpenRead($file)
    try{
        $expected=@('NearPort/NearPort.exe','NearPort/Readme-en.txt','NearPort/Readme-zh-CN.txt','NearPort/Quickstart-en.png','NearPort/Quickstart-zh-CN.png','NearPort/Third-party-notices.txt')
        if($zip.Entries.Count -ne $expected.Count){throw 'Unexpected zip entries'}
        foreach($name in $expected){if(!$zip.GetEntry($name)){throw 'Unexpected package manifest'}}
        [IO.Compression.ZipFileExtensions]::ExtractToDirectory($zip,$launch)
    }finally{$zip.Dispose()}
    $launch=Join-Path $launch 'NearPort'
    $count=$expected.Count
    $Only=$true
}
$exe=Join-Path $launch 'NearPort.exe'
if(!$FromZip){Copy-Item -LiteralPath $original -Destination $exe}
if((Get-FileHash -LiteralPath $exe).Hash -ne $sha){throw 'Refusing to run mismatched binary'}
$env:TEMP=$temp
$env:TMP=$temp
$env:DOTNET_BUNDLE_EXTRACT_BASE_DIR=$unpack
$env:DOTNET_ROOT=$null
function Invoke-LocalVerification([string]$Title,[switch]$Chinese){
    $flag=if($Chinese){'--自检'}else{'--self-test'}
    $pattern=if($Chinese){'自检-*.txt'}else{'Check-*.txt'}
    $expectedLog=if($Chinese){'本机自检通过*双端密钥核验*可见常用入口 0 个*'}else{'Local check passed*matching keys*Pinned items 0.*'}
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $p=Start-Process -FilePath $exe -WorkingDirectory $launch -ArgumentList $flag -WindowStyle Hidden -PassThru
    if(!$p.WaitForExit(88000)){throw 'Health check timeout'}
    $clock.Stop()
    $log=Get-ChildItem -LiteralPath $temp -Recurse -File -Filter $pattern |Sort-Object LastWriteTimeUtc -Descending|Select-Object -First 1
    if(!$log){throw "No log in isolated temp. Exit $($p.ExitCode). $base"}
    $reply=Get-Content -Raw -LiteralPath $log.FullName
    Write-Output "$Title $($clock.ElapsedMilliseconds) ms · $($p.ExitCode)"
    Write-Output $reply.Trim()
    if($p.ExitCode -ne 0 -or $reply -notlike $expectedLog){throw "Failed executable check. $base"}
}
if($FromZip){Invoke-LocalVerification 'Extracted from final ZIP'}else{Invoke-LocalVerification 'Standalone'}
if(@(Get-ChildItem -LiteralPath $launch -Force).Count -ne $count){throw 'Startup wrote data beside the program'}
$crypto=Get-ChildItem -LiteralPath $unpack -Recurse -File -Filter libsodium.dll|Select-Object -First 1
if(!$crypto -or (Get-FileHash -LiteralPath $crypto.FullName).Hash -ne '96D67B19CE1D28857FEFF5B58F59B817FFDCA723D95D7338B39B765510E06DE6'){throw 'Unexpected extracted encryption library'}
$loader=Get-ChildItem -LiteralPath $unpack -Recurse -File -Filter WebView2Loader.dll|Select-Object -First 1
if(!$loader -or (Get-FileHash -LiteralPath $loader.FullName).Hash -ne '462B36FD1BE6CA9F7563466A89E57C41EF4A4DEF3E0A84FA885D203AEA4A3AAF'){throw 'The extracted loader did not match the approved build.'}
if((Get-AuthenticodeSignature -LiteralPath $loader.FullName).Status -ne 'Valid'){throw 'Invalid Microsoft loader signature'}
if(!$Only){
    [IO.File]::WriteAllText((Join-Path $base '诱饵.txt'),'合成的本机入口测试样本')
    [IO.File]::WriteAllText((Join-Path $launch '本机入口.json'),'["诱饵.txt"]')
    [IO.File]::WriteAllText((Join-Path $launch 'appsettings.json'),'unrelated file, not JSON')
    Invoke-LocalVerification 'Unrelated adjacent files' -Chinese
    if(@(Get-ChildItem -LiteralPath $launch -Force).Count -ne 3){throw 'Unexpected files next to app'}
}
if((Get-FileHash -LiteralPath $exe).Hash -ne $sha){throw 'Unexpected change'}
[IO.File]::WriteAllText((Join-Path $build 'tested.sha256'),$sha)
Write-Output "Isolated app verified $sha"
