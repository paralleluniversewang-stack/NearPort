[CmdletBinding()]
param([string]$Version='2.1.0')
. "$PSScriptRoot\env.ps1"
Add-Type -AssemblyName System.IO.Compression.FileSystem
if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Expected numeric version'}
$dest=Join-Path $root "dist\$Version"
if(Test-Path -LiteralPath $dest){throw 'This version already exists. Refusing to replace it.'}
$exe=Get-Item -LiteralPath "$build\Ship\NearPort.exe"
if($exe.VersionInfo.ProductVersion -ne $Version -or $exe.VersionInfo.FileVersion -ne "$Version.0"){throw 'Incorrect Windows version'}
if(@(Get-ChildItem -LiteralPath $exe.Directory.FullName -Force).Count -ne 1){throw 'Expected a standalone build'}
if((Get-AuthenticodeSignature -LiteralPath $exe.FullName).Status -ne 'NotSigned'){throw 'Check signing status and revise user instructions for signed builds.'}
node .\tools\audit.cjs
if($LASTEXITCODE -ne 0){throw 'Release payload check failed'}

$stage=Join-Path $build ('extracted\'+$Version+'-'+[DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff'))
if(Test-Path -LiteralPath $stage){throw 'Extraction directory already exists'}
$zipName="NearPort-$Version-Windows-x64.zip"
$stamp=[DateTimeOffset]::Parse('2026-12-29T12:00:00+08:00')
$utf=[Text.UTF8Encoding]::new($true)
function Get-NearPortTextBytes([string]$Path) {
    $body=[IO.File]::ReadAllText($Path).TrimStart([char]0xfeff).TrimEnd()+[Environment]::NewLine
    $body=$body -replace "\r?\n","`r`n"
    return ,([byte[]]($utf.GetPreamble()+$utf.GetBytes($body)))
}
$files=[ordered]@{
  'NearPort.exe'=[IO.File]::ReadAllBytes($exe.FullName)
  'Quickstart-en.png'=[IO.File]::ReadAllBytes("$build\share\Quickstart-en.png")
  'Quickstart-zh-CN.png'=[IO.File]::ReadAllBytes("$build\share\Quickstart-zh-CN.png")
  'Readme-en.txt'=Get-NearPortTextBytes "$root\docs\Quickstart.en.txt"
  'Readme-zh-CN.txt'=Get-NearPortTextBytes "$root\docs\Quickstart.zh-CN.txt"
  'Third-party-notices.txt'=Get-NearPortTextBytes "$build\bundle\notices.txt"
}
foreach($key in @('Readme-en.txt','Readme-zh-CN.txt')){
    if(!$utf.GetString($files[$key]).Contains($Version)){throw 'Guide has an old version.'}
}
$ms=[IO.MemoryStream]::new()
$encoding=[Text.UTF8Encoding]::new($false)
$archive=[IO.Compression.ZipArchive]::new($ms,[IO.Compression.ZipArchiveMode]::Create,$true,$encoding)
try{
    foreach($name in $files.Keys){
        $entry=$archive.CreateEntry('NearPort/'+$name,[IO.Compression.CompressionLevel]::Optimal)
        $entry.LastWriteTime=$stamp
        $stream=$entry.Open()
        try{$stream.Write($files[$name],0,$files[$name].Length)}finally{$stream.Dispose()}
    }
}finally{$archive.Dispose()}

$ms.Position=0
$zip=[IO.Compression.ZipArchive]::new($ms,[IO.Compression.ZipArchiveMode]::Read,$true)
try{
    if($zip.Entries.Count -ne $files.Count){throw 'Unexpected number of files in the archive'}
    foreach($name in $files.Keys){
        $entry=$zip.GetEntry('NearPort/'+$name)
        if(!$entry -or $entry.Length -ne $files[$name].Length){throw "Invalid entry $name"}
    }
    [IO.Compression.ZipFileExtensions]::ExtractToDirectory($zip,$stage)
}finally{$zip.Dispose()}
$unpacked=Join-Path $stage 'NearPort'
foreach($name in $files.Keys){
    $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($files[$name]))
    if((Get-FileHash -LiteralPath (Join-Path $unpacked $name)).Hash -ne $hash){throw "Extraction digest mismatch for $name"}
}
if((Get-FileHash -LiteralPath "$unpacked\NearPort.exe").Hash -ne [IO.File]::ReadAllText("$build\tested.sha256").Trim()){throw 'Executable differs from tested version'}

# The only public outputs are these explicitly selected files. Never copy a project directory.
New-Item -ItemType Directory -Path $dest -ErrorAction Stop|Out-Null
function Write-NearPortNewFile([string]$Name,[byte[]]$Bytes){
    $file=[IO.File]::Open((Join-Path $dest $Name),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$file.Write($Bytes,0,$Bytes.Length)}finally{$file.Dispose()}
}
try{
    $ms.Position=0
    $archiveHash=(Get-FileHash -InputStream $ms).Hash
    $ms.Position=0
    $out=[IO.File]::Open((Join-Path $dest $zipName),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$ms.CopyTo($out)}finally{$out.Dispose()}
}finally{$ms.Dispose()}
if($archiveHash -ne (Get-FileHash -LiteralPath "$dest\$zipName").Hash){throw 'Archive copy mismatch'}
Write-NearPortNewFile 'NearPort.exe' $files['NearPort.exe']
$lines=foreach($file in @($zipName,'NearPort.exe')){
    $digest=(Get-FileHash -LiteralPath (Join-Path $dest $file) -Algorithm SHA256).Hash
    "$digest  $file"
}
Write-NearPortNewFile 'SHA256.txt' ($encoding.GetBytes(($lines -join "`r`n")+"`r`n"))
[IO.File]::WriteAllText((Join-Path $build 'extracted-last.txt'),$unpacked)
Write-Output "Archive reopened and all six extracted files verified. $unpacked"
Write-Output $dest
Write-Output $lines
