[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$BackupPath,
  [Parameter(Mandatory=$true)][string]$SourceBranchId,
  [Parameter(Mandatory=$true)][string]$TargetBranchId,
  [Parameter(Mandatory=$true)][string]$SafetyBackupRoot
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')
$liveBranches = @('br-withered-boat-bg1x1qu8','br-soft-water-bg6s59qi')
if ($SourceBranchId -notmatch '^br-[a-z0-9-]+$' -or
    $TargetBranchId -notmatch '^br-[a-z0-9-]+$' -or
    $SourceBranchId -in $liveBranches -or $TargetBranchId -in $liveBranches -or
    $SourceBranchId -eq $TargetBranchId) {
  throw 'Separate disposable source and target branches are required; live DEV and Production are forbidden.'
}
if ($env:PGHOST -notmatch '^ep-[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$' -or
    $env:PGHOST -match '-pooler\.c-' -or
    $env:PGUSER -ne 'neondb_owner' -or $env:PGDATABASE -ne 'neondb' -or
    -not $env:PGPASSWORD -or $env:PGPORT -ne '5432' -or $env:PGSSLMODE -ne 'require' -or
    $env:PGHOSTADDR -or $env:PGSERVICE -or $env:PGOPTIONS) {
  throw 'Provide an unpooled Neon drill connection via PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and PGSSLMODE; remove libpq overrides.'
}
foreach ($cmd in @('psql','pg_dump','pg_restore')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." }
}

$dir = (Resolve-Path -LiteralPath $BackupPath).Path
$manifest = Get-Content -Raw -LiteralPath (Join-Path $dir 'meta.json') | ConvertFrom-Json
if ($manifest.format_version -ne 1 -or $manifest.complete -ne $true -or
    $manifest.source_environment -ne 'drill' -or $manifest.source_project_id -ne 'red-flower-26241035' -or
    $manifest.source_branch_id -ne $SourceBranchId -or $manifest.database -ne 'neondb') {
  throw 'A complete backup from the specified disposable source branch is required.'
}
$archivePath = Join-Path $dir 'application.dump'
if ($manifest.archive_sha256 -notmatch '^[a-f0-9]{64}$' -or
    (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.archive_sha256) {
  throw 'Archive SHA-256 verification failed.'
}
$archive = Get-BoozerArchiveDataList -Archive $archivePath
if (-not $archive.has_import) { throw 'Backup lacks private import tables.' }
$identitySql = "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"
$identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$identitySql))
if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "red-flower-26241035|$TargetBranchId|neondb|neondb_owner") {
  throw 'Neon target identity mismatch.'
}

$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("boozer-refresh-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir | Out-Null
try {
  function Write-RefreshStage {
    param([string]$ArchiveFile, [hashtable]$ArchiveList, [string]$Prefix)
    $list = Join-Path $tempDir "$Prefix.list"
    $data = Join-Path $tempDir "$Prefix.sql"
    $stagedData = Join-Path $tempDir "$Prefix-staged.sql"
    $ArchiveList.entries | Set-Content -LiteralPath $list -Encoding ASCII
    Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--data-only','--no-owner','--no-privileges',"--use-list=$list","--file=$data",$ArchiveFile)
    Assert-BoozerCopyColumns -Path $data
    $inCopy = $false
    $writer = New-Object IO.StreamWriter($stagedData, $false, (New-Object Text.UTF8Encoding($false)))
    try {
      foreach ($line in [IO.File]::ReadLines($data)) {
        if ($inCopy) {
          if ($line -eq '\.') { $inCopy = $false }
        } elseif ($line -match '^COPY (public|boozer_import)\.([a-z_]+) \(([^)]+)\) FROM stdin;$') {
          $inCopy = $true
          $line = $line.Replace("COPY $($Matches[1]).$($Matches[2]) ", "COPY pg_temp.${Prefix}_$($Matches[2]) ")
        }
        $writer.WriteLine($line)
      }
    } finally { $writer.Dispose() }
  }

  Write-RefreshStage -ArchiveFile $archivePath -ArchiveList $archive -Prefix 'refresh'
  $safetyGroup = Join-Path $SafetyBackupRoot ("refresh-" + [guid]::NewGuid().ToString('N'))
  & (Join-Path $PSScriptRoot 'neon-backup.ps1') -SourceEnvironment drill -SourceBranchId $TargetBranchId -OutputRoot $safetyGroup
  $safetyDirs = @(Get-ChildItem -LiteralPath $safetyGroup -Directory)
  if ($safetyDirs.Count -ne 1) { throw 'Expected exactly one safety backup.' }
  $safetyPath = Join-Path $safetyDirs[0].FullName 'application.dump'
  $safetyManifest = Get-Content -Raw -LiteralPath (Join-Path $safetyDirs[0].FullName 'meta.json') | ConvertFrom-Json
  if ($safetyManifest.complete -ne $true -or $safetyManifest.source_environment -ne 'drill' -or
      $safetyManifest.source_project_id -ne 'red-flower-26241035' -or
      $safetyManifest.source_branch_id -ne $TargetBranchId -or $safetyManifest.database -ne 'neondb' -or
      $safetyManifest.archive_sha256 -notmatch '^[a-f0-9]{64}$' -or
      (Get-FileHash -LiteralPath $safetyPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $safetyManifest.archive_sha256) {
    throw 'Safety backup manifest or checksum mismatch.'
  }
  $safetyArchive = Get-BoozerArchiveDataList -Archive $safetyPath
  if (-not $safetyArchive.has_import) { throw 'Safety backup lacks private import tables.' }
  Write-RefreshStage -ArchiveFile $safetyPath -ArchiveList $safetyArchive -Prefix 'safety'
  Invoke-BoozerNative -Program 'psql' -Arguments @(
    '-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse','-v','SHOW_CONTEXT=never',
    "--set=refresh_branch=$TargetBranchId",
    '--single-transaction','--file',(Join-Path $PSScriptRoot 'neon-refresh-drill-before.sql'),
    '--file',(Join-Path $tempDir 'refresh-staged.sql'),
    '--file',(Join-Path $tempDir 'safety-staged.sql'),
    '--file',(Join-Path $PSScriptRoot 'neon-refresh-drill-after.sql')
  )
  Write-Host 'Disposable data-only refresh drill passed. This is not an operational DEV refresh procedure.'
} finally {
  foreach ($name in @('refresh.list','refresh.sql','refresh-staged.sql','safety.list','safety.sql','safety-staged.sql')) {
    $path = Join-Path $tempDir $name
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
  }
  if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Force }
}
