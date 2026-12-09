[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('dev','prod','drill')][string]$SourceEnvironment,
  [Parameter(Mandatory=$true)][string]$SourceBranchId,
  [string]$OutputRoot = 'backups'
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')

$liveBranches = @{
  dev = 'br-soft-water-bg6s59qi'
  prod = 'br-withered-boat-bg1x1qu8'
}
if ($SourceBranchId -notmatch '^br-[a-z0-9-]+$' -or
    ($SourceEnvironment -eq 'drill' -and $SourceBranchId -in $liveBranches.Values) -or
    ($SourceEnvironment -ne 'drill' -and $SourceBranchId -ne $liveBranches[$SourceEnvironment])) {
  throw 'Source environment and branch do not match.'
}
if ($env:PGHOST -notmatch '^ep-[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$' -or
    $env:PGHOST -match '-pooler\.c-' -or
    $env:PGUSER -ne 'neondb_owner' -or $env:PGDATABASE -ne 'neondb' -or
    -not $env:PGPASSWORD -or $env:PGPORT -ne '5432' -or $env:PGSSLMODE -ne 'require' -or
    $env:PGHOSTADDR -or $env:PGSERVICE -or $env:PGOPTIONS) {
  throw 'Provide an unpooled Neon connection via PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and PGSSLMODE; remove libpq overrides.'
}
foreach ($cmd in @('psql','pg_dump','pg_restore')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." }
}

$identitySql = "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"
$identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$identitySql))
if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "red-flower-26241035|$SourceBranchId|neondb|neondb_owner") {
  throw 'Neon source identity mismatch.'
}

$timestamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
$backupDir = Join-Path $OutputRoot "neon-$SourceEnvironment-$timestamp-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $backupDir | Out-Null
$archivePath = Join-Path $backupDir 'application.dump'
$manifestPath = Join-Path $backupDir 'meta.json'

Invoke-BoozerNative -Program 'pg_dump' -Arguments @(
  '--schema=public','--schema=boozer_import','--format=custom','--no-owner','--no-privileges',"--file=$archivePath"
)
$archive = Get-BoozerArchiveDataList -Archive $archivePath
if (-not $archive.has_import) { throw 'Application archive lacks the private import tables.' }
$nullDevice = if ($env:OS -eq 'Windows_NT') { 'NUL' } else { '/dev/null' }
Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--no-owner','--no-privileges',"--file=$nullDevice",$archivePath)
$manifest = [ordered]@{
  format_version = 1
  created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
  source_environment = $SourceEnvironment
  source_project_id = 'red-flower-26241035'
  source_branch_id = $SourceBranchId
  database = 'neondb'
  included_schemas = @('public','boozer_import')
  excludes = @('neon_auth','boozer_mcp','roles','external configuration')
  archive_sha256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
  pg_dump_version = (& pg_dump --version)
  complete = $true
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
Write-Host "Application backup verified: $backupDir"
Write-Host 'Auth, MCP bindings, roles and external configuration are not backed up.'
