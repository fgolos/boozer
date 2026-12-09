[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$BackupPath,
  [Parameter(Mandatory=$true)][string]$DrillBranchId,
  [Parameter(Mandatory=$true)][string]$SafetyBackupRoot
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')
if ($DrillBranchId -notmatch '^br-[a-z0-9-]+$' -or
    $DrillBranchId -in @('br-withered-boat-bg1x1qu8','br-soft-water-bg6s59qi')) {
  throw 'A disposable branch is required; live DEV and Production are forbidden.'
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
    $manifest.source_branch_id -ne $DrillBranchId -or $manifest.database -ne 'neondb') {
  throw 'A complete backup from this same disposable branch is required.'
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
if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "red-flower-26241035|$DrillBranchId|neondb|neondb_owner") {
  throw 'Neon target identity mismatch.'
}

$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("boozer-recovery-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir | Out-Null
try {
  $list = Join-Path $tempDir 'data.list'
  $data = Join-Path $tempDir 'data.sql'
  $stagedData = Join-Path $tempDir 'staged.sql'
  $archive.entries | Set-Content -LiteralPath $list -Encoding ASCII
  Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--data-only','--no-owner','--no-privileges',"--use-list=$list","--file=$data",$archivePath)
  Assert-BoozerCopyColumns -Path $data
  $inCopy = $false
  $writer = New-Object IO.StreamWriter($stagedData, $false, (New-Object Text.UTF8Encoding($false)))
  try {
    foreach ($line in [IO.File]::ReadLines($data)) {
      if ($inCopy) {
        if ($line -eq '\.') { $inCopy = $false }
      } elseif ($line -match '^COPY (public|boozer_import)\.([a-z_]+) \(([^)]+)\) FROM stdin;$') {
        $table = "$($Matches[1]).$($Matches[2])"
        $inCopy = $true
        if ($table -eq 'public.profiles') { $line = $line.Replace('COPY public.profiles ', 'COPY pg_temp.restore_profiles ') }
        if ($table -eq 'boozer_import.owner_binding') { $line = $line.Replace('COPY boozer_import.owner_binding ', 'COPY pg_temp.restore_binding ') }
      }
      $writer.WriteLine($line)
    }
  } finally { $writer.Dispose() }

  & (Join-Path $PSScriptRoot 'neon-backup.ps1') -SourceEnvironment drill -SourceBranchId $DrillBranchId -OutputRoot $SafetyBackupRoot
  Invoke-BoozerNative -Program 'psql' -Arguments @(
    '-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse','-v','SHOW_CONTEXT=never',
    "--set=restore_branch=$DrillBranchId",
    '--single-transaction','--file',(Join-Path $PSScriptRoot 'neon-restore-drill-before.sql'),
    '--file',$stagedData,'--file',(Join-Path $PSScriptRoot 'neon-restore-drill-after.sql')
  )
  Write-Host 'Disposable same-branch application restore passed. Auth and external configuration were not restored.'
} finally {
  foreach ($name in @('data.list','data.sql','staged.sql')) {
    $path = Join-Path $tempDir $name
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
  }
  if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Force }
}
