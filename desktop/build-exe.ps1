$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $PSScriptRoot "Breaworlds2.cs"
$outExe = Join-Path $root "Breaworlds 2.exe"

$cscCandidates = @(
  "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
  "$env:SystemRoot\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
  Write-Error "Microsoft .NET Framework csc.exe was not found on this machine."
  exit 1
}

& $csc /nologo /target:winexe /optimize+ /out:"$outExe" "$src"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Write-Host "Built $outExe"
