# Requires PowerShell 7 and Git.
param(
    [string] $Destination,
    [string] $ScratchDirectory
)

$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$gitDirectory = git -C $repository rev-parse --absolute-git-dir
if ($LASTEXITCODE -ne 0) { throw 'Could not locate the FrostTurn Git repository.' }

if (-not $Destination) {
    $Destination = Join-Path (Split-Path -Parent $repository) 'FrostTurn-handoff.zip'
}
if (-not $ScratchDirectory) { $ScratchDirectory = $gitDirectory }
$destinationPath = [System.IO.Path]::GetFullPath($Destination, (Get-Location).ProviderPath)
$destinationDirectory = Split-Path -Parent $destinationPath
if ([System.IO.Path]::GetExtension($destinationPath) -ne '.zip') { throw 'Use a .zip destination.' }
if (-not (Test-Path -LiteralPath $destinationDirectory -PathType Container)) { throw 'Create the destination folder first.' }

$scratch = (Resolve-Path -LiteralPath $ScratchDirectory).ProviderPath
$stage = Join-Path $scratch ('frostturn-export-' + [guid]::NewGuid().ToString('N'))
$bundle = Join-Path $stage 'FrostTurn.bundle'
$guide = Join-Path $stage 'HANDOFF.md'
$temporaryArchive = Join-Path $destinationDirectory ('.frostturn-export-' + [guid]::NewGuid().ToString('N') + '.zip')
New-Item -Path $stage -ItemType Directory | Out-Null

try {
    $workingChanges = git -C $repository status --porcelain --untracked-files=normal
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the Git working tree.' }
    if ($workingChanges) { throw 'Commit or preserve the working changes before exporting a handoff.' }
    $ref = git -C $repository symbolic-ref HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Check out the branch to hand off before exporting.' }
    git -C $repository bundle create $bundle HEAD $ref
    if ($LASTEXITCODE -ne 0) { throw 'Git could not create the history bundle.' }
    git -C $repository bundle verify $bundle
    if ($LASTEXITCODE -ne 0) { throw 'Git could not verify the history bundle.' }

    $committedGuide = git -C $repository show 'HEAD:HANDOFF.md'
    if ($LASTEXITCODE -ne 0) { throw 'Commit HANDOFF.md before exporting.' }
    Set-Content -LiteralPath $guide -Value $committedGuide -Encoding utf8
    Compress-Archive -LiteralPath $bundle, $guide -DestinationPath $temporaryArchive
    [System.IO.File]::Move($temporaryArchive, $destinationPath, $true)
    Write-Output $destinationPath
} finally {
    foreach ($file in @($bundle, $guide, $temporaryArchive)) {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $stage
}
