[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$BackupPath,
  [Parameter(Mandatory=$true)][string]$TargetBranchId,
  [Parameter(Mandatory=$true)][guid]$TargetOwnerId
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')

if ($TargetBranchId -notmatch '^br-[a-z0-9-]+$' -or
    $TargetBranchId -in @('br-withered-boat-bg1x1qu8','br-soft-water-bg6s59qi')) {
  throw 'A disposable Neon branch ID is required; the live DEV and Production branches are forbidden.'
}
if ($TargetOwnerId -ne [guid]'99999999-9999-4999-8999-999999999999') {
  throw 'The target must use the synthetic drill Auth identity.'
}
if ($env:PGHOST -notmatch '^ep-[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$' -or
    $env:PGHOST -match '-pooler\.c-' -or
    $env:PGUSER -ne 'neondb_owner' -or $env:PGDATABASE -ne 'boozer_migration_drill' -or
    -not $env:PGPASSWORD -or $env:PGPORT -ne '5432' -or $env:PGSSLMODE -ne 'require' -or
    $env:PGHOSTADDR -or $env:PGSERVICE -or $env:PGOPTIONS) {
  throw 'Provide an unpooled Neon drill connection via PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and PGSSLMODE; remove libpq overrides.'
}
foreach ($cmd in @('psql','pg_restore')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." }
}
$dir = (Resolve-Path -LiteralPath $BackupPath).Path
$manifest = Get-Content -LiteralPath (Join-Path $dir 'meta.json') -Raw | ConvertFrom-Json
if ($manifest.format_version -ne 2 -or $manifest.complete -ne $true -or
    $manifest.source_environment -ne 'prod' -or $manifest.source_project_ref -ne 'buvcwmdnvolbfvaypqti' -or
    $manifest.includes_import -ne $true) {
  throw 'A verified current Supabase Production backup with the import schema is required.'
}
$archivePath = Join-Path $dir 'public.full.dump'
$hash = $manifest.artifacts_sha256.'public.full.dump'
if ($hash -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash) {
  throw 'Archive SHA-256 verification failed.'
}
$archive = Get-BoozerArchiveDataList -Archive $archivePath
if (-not $archive.has_import) { throw 'The import schema is missing from the archive.' }

$expectedIdentity = "red-flower-26241035|$TargetBranchId|boozer_migration_drill|neondb_owner"
$identitySql = "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"
$identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$identitySql))
if ($identity.Count -ne 1 -or $identity[0].Trim() -ne $expectedIdentity) { throw 'Neon target identity mismatch.' }

$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("boozer-migration-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir | Out-Null
try {
  $list = Join-Path $tempDir 'data.list'
  $data = Join-Path $tempDir 'data.sql'
  $archive.entries | Set-Content -LiteralPath $list -Encoding ASCII
  Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--data-only','--no-owner','--no-privileges',"--use-list=$list","--file=$data",$archivePath)
  Assert-BoozerCopyColumns -Path $data
  Invoke-BoozerNative -Program 'psql' -Arguments @(
    '-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse','-v','SHOW_CONTEXT=never',
    "--set=drill_branch=$TargetBranchId","--set=drill_owner=$TargetOwnerId",
    '--single-transaction','--file',(Join-Path $PSScriptRoot 'neon-migration-drill-before.sql'),
    '--file',$data,'--file',(Join-Path $PSScriptRoot 'neon-migration-drill-after.sql')
  )
  Write-Host 'Disposable migration drill passed. This is not a Production migration procedure.'
} finally {
  foreach ($file in @('data.list','data.sql')) {
    $path = Join-Path $tempDir $file
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
  }
  if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Force }
}
