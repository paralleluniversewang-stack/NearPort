param([string[]]$Names=@('smoke','layout','contract','mobile','friends','sealed','hosted','bilingual'))
. "$PSScriptRoot\env.ps1"
$failed=@()
foreach($case in $Names){
    if($case -notin @('smoke','layout','contract','mobile','friends','sealed','hosted','bilingual')){throw 'Unknown test'}
    Write-Output "--- $case ---"
    node ".\qa\$case.cjs"
    if($LASTEXITCODE -ne 0){$failed+=$case}
}
if($failed.Count){throw "Failed: $($failed -join ', ')"}
Write-Output 'All selected public suites passed.'
