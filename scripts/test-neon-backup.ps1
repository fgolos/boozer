[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$DrillBranchId)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')
$backupScript = Join-Path $PSScriptRoot 'neon-backup.ps1'
$root = Join-Path ([IO.Path]::GetTempPath()) ("boozer-backup-test-" + [guid]::NewGuid().ToString('N'))
$originalHost = $env:PGHOST

function Expect-Failure {
  param([scriptblock]$Action, [string]$Expected)
  $failed = $false
  try { & $Action } catch {
    if ($_.Exception.Message -notlike "*$Expected*") { throw }
    $failed = $true
  }
  if (-not $failed) { throw "Expected failure did not occur: $Expected" }
}

try {
  & $backupScript -SourceEnvironment drill -SourceBranchId $DrillBranchId -OutputRoot $root
  $directories = @(Get-ChildItem -LiteralPath $root -Directory)
  if ($directories.Count -ne 1) { throw 'Expected exactly one completed backup.' }
  $backup = $directories[0].FullName
  $manifest = Get-Content -Raw -LiteralPath (Join-Path $backup 'meta.json') | ConvertFrom-Json
  $archivePath = Join-Path $backup 'application.dump'
  if ($manifest.complete -ne $true -or $manifest.source_environment -ne 'drill' -or
      $manifest.source_branch_id -ne $DrillBranchId -or
      (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.archive_sha256) {
    throw 'Backup manifest or hash mismatch.'
  }
  $archive = Get-BoozerArchiveDataList -Archive $archivePath
  if (-not $archive.has_import -or $archive.entries.Count -ne 8) { throw 'Backup coverage mismatch.' }

  Expect-Failure { & $backupScript -SourceEnvironment dev -SourceBranchId $DrillBranchId -OutputRoot $root } 'environment and branch'
  Expect-Failure { & $backupScript -SourceEnvironment drill -SourceBranchId 'br-wrong-test-branch' -OutputRoot $root } 'identity mismatch'
  $env:PGHOST = $originalHost -replace '\.c-', '-pooler.c-'
  Expect-Failure { & $backupScript -SourceEnvironment drill -SourceBranchId $DrillBranchId -OutputRoot $root } 'unpooled'
  Write-Host 'PASS: backup archive, checksum, coverage, environment, branch and unpooled connection guards.'
} finally {
  $env:PGHOST = $originalHost
  if (Test-Path -LiteralPath $root) {
    foreach ($directory in @(Get-ChildItem -LiteralPath $root -Directory)) {
      foreach ($name in @('application.dump','meta.json')) {
        $file = Join-Path $directory.FullName $name
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
      }
      Remove-Item -LiteralPath $directory.FullName -Force
    }
    Remove-Item -LiteralPath $root -Force
  }
}
