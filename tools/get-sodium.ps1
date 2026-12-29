param([switch]$Offline)
. "$PSScriptRoot\env.ps1"
$download=Join-Path $build 'deps'
$registry=@{
    'libsodium'='t5py6C4TgC4k003YJi95NC0jFmLDTTfE37Wlmy/nURgKMArNHdse2VFHxtmy1dBzMcl0CONJNJ8WtysesjrWUQ=='
    'libsodium-wrappers'='TxEwZrW4c8j2kITM46RDRgxuhurFXoqI9PrPox1P0nhy4t0WzLqpbXyDU6SslDe0OoInKNXaMaW4y0DBA+f87w=='
}
foreach($name in $registry.Keys){
    $local=Join-Path $download $name
    $archive=Join-Path $download "$name-0.9.0.tgz"
    New-Item -ItemType Directory -Path $local -Force | Out-Null
    if(!(Test-Path -LiteralPath $archive)){if($Offline){throw "Missing $archive"};Invoke-WebRequest -Uri "https://registry.npmjs.org/$name/-/$name-0.9.0.tgz" -OutFile $archive -TimeoutSec 90}
    $digest=[Convert]::ToBase64String([Security.Cryptography.SHA512]::HashData([IO.File]::ReadAllBytes($archive)))
    if($digest -cne $registry[$name]){throw "Checksum mismatch $name"}
    if(!(Test-Path -LiteralPath "$local\package\package.json")){
        & tar.exe -xzf $archive -C $local
        if($LASTEXITCODE){throw 'Unpack problem'}
    }
    Write-Output "$name verified"
}
& "$PSScriptRoot\restore.ps1" -Offline:$Offline
$pkg=Join-Path $deps 'nuget\libsodium\1.0.23\libsodium.1.0.23.nupkg'
if((Get-FileHash -LiteralPath $pkg).Hash -ne 'A0D6370AA78C7FC5B6C9E791CF74AAA9CDEF2788E3CA0A9B4C1DB43785EC1ECE'){throw 'Unexpected libsodium package digest'}
if(!$Offline){Invoke-NearPortBuild nuget verify $pkg --all}
if((Get-FileHash -LiteralPath "$deps\nuget\libsodium\1.0.23\runtimes\win-x64\native\libsodium.dll").Hash -ne '96D67B19CE1D28857FEFF5B58F59B817FFDCA723D95D7338B39B765510E06DE6'){throw 'Unexpected native libsodium digest'}
Get-FileHash -LiteralPath $pkg,"$deps\nuget\libsodium\1.0.23\runtimes\win-x64\native\libsodium.dll" | ForEach-Object {"$($_.Hash) $($_.Path)"}
