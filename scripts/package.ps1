# Assemble from two explicit allowlists. Never copy a workspace recursively.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root 'artifacts/release'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

function New-CheckedArchive {
    param([string]$Name, [System.Collections.IDictionary]$Files)
    $dest = Join-Path $release $Name
    $temp = $dest + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
    try {
        $zip = [IO.Compression.ZipFile]::Open($temp, [IO.Compression.ZipArchiveMode]::Create)
        try {
            foreach ($key in $Files.Keys) {
                $source = Join-Path $root $Files[$key]
                $item = Get-Item -Force -LiteralPath $source
                if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                    throw "Regular file expected for $key"
                }
                $level = [IO.Compression.CompressionLevel]::Optimal
                if ($key -match '\.(exe|png|gif|ico)$') { $level = [IO.Compression.CompressionLevel]::NoCompression }
                $entry = $zip.CreateEntry($key, $level)
                $entry.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
                $output = $entry.Open()
                try {
                    $inputFile = [IO.File]::OpenRead($item.FullName)
                    try { $inputFile.CopyTo($output) } finally { $inputFile.Dispose() }
                } finally { $output.Dispose() }
            }
        } finally { $zip.Dispose() }

        $zip = [IO.Compression.ZipFile]::OpenRead($temp)
        try {
            if ($zip.Entries.Count -ne $Files.Count) { throw "Unexpected entry count in $Name" }
            foreach ($key in $Files.Keys) {
                $entry = $zip.GetEntry($key)
                if ($null -eq $entry) { throw "Missing $key in $Name" }
                $expected = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $root $Files[$key])).Hash
                $stream = $entry.Open()
                try { $actual = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash }
                finally { $stream.Dispose() }
                if ($expected -ne $actual) { throw "Content mismatch for $key in $Name" }
            }
        } finally { $zip.Dispose() }
        Move-Item -Force -LiteralPath $temp -Destination $dest
        Write-Host "Verified $Name ($($Files.Count) files)"
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash.ToLowerInvariant()
        return "$hash  $Name"
    } finally {
        if (Test-Path -LiteralPath $temp -PathType Leaf) { Remove-Item -LiteralPath $temp -Force }
    }
}

& node.exe (Join-Path $PSScriptRoot 'check-source.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Public source checks failed' }
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$exe = 'artifacts/win-x64/LumeHarbor.exe'
$file = Get-Item -LiteralPath (Join-Path $root $exe)
if ($file.VersionInfo.ProductVersion.Split('+')[0] -ne $version) { throw 'Build the matching version with publish.ps1' }

$source = [ordered]@{}
foreach ($name in (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'source-files.txt') -Encoding UTF8)) {
    $source.Add($name, $name)
}
$windows = [ordered]@{
    'LumeHarbor.exe' = $exe
    'LICENSE' = 'LICENSE'
    'THIRD-PARTY-NOTICES.txt' = 'docs/THIRD-PARTY-NOTICES.txt'
    'QUICKSTART.md' = 'docs/QUICKSTART.md'
    'CHANGELOG.md' = 'CHANGELOG.md'
    "docs/releases/v$version.md" = "docs/releases/v$version.md"
    'examples/release-digest/SKILL.md' = 'examples/release-digest/SKILL.md'
    'examples/release-digest/references/outline.md' = 'examples/release-digest/references/outline.md'
}
[void][IO.Directory]::CreateDirectory($release)
$hashes = @(
    New-CheckedArchive "LumeHarbor-v$version-win-x64.zip" $windows
    New-CheckedArchive "LumeHarbor-v$version-source.zip" $source
)
[IO.File]::WriteAllText((Join-Path $release 'SHA256SUMS.txt'), (($hashes -join [char]10) + [char]10), [Text.Encoding]::ASCII)
Write-Host "Ready in $release"
