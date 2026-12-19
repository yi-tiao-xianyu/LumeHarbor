$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-BuildStep {
    param([string]$FileName, [string[]]$StepArguments)
    & $FileName @StepArguments
    if ($LASTEXITCODE -ne 0) { throw "$FileName failed ($LASTEXITCODE)" }
}
if (-not (Test-Path -LiteralPath 'node_modules/.bin/esbuild.cmd')) { Invoke-BuildStep 'npm.cmd' @('ci','--ignore-scripts','--no-audit','--no-fund') }
Invoke-BuildStep 'npm.cmd' @('run','build')
Invoke-BuildStep 'dotnet' @('publish','app/LumeHarbor.csproj','-c','Release','-r','win-x64','--self-contained','true','-p:PublishSingleFile=true','-p:IncludeNativeLibrariesForSelfExtract=true','-p:EnableCompressionInSingleFile=true','-p:DebugType=None','-p:RuntimeFrameworkVersion=10.0.10','-o','artifacts/publish')
$destination=Join-Path $PSScriptRoot "artifacts/win-x64"
New-Item -ItemType Directory -Force -Path $destination | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "artifacts/publish/LumeHarbor.exe") -Destination (Join-Path $destination "LumeHarbor.exe") -Force

