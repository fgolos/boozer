[CmdletBinding(DefaultParameterSetName='Time')]
param(
  [Parameter(Mandatory=$true,ParameterSetName='Archive')][string]$BackupPath,
  [Parameter(Mandatory=$true,ParameterSetName='Archive')][string]$TargetProjectId,
  [Parameter(Mandatory=$true,ParameterSetName='Archive')][string]$TargetBranchId,
  [Parameter(ParameterSetName='Archive')][switch]$ConfirmNewTarget,
  [Parameter(ParameterSetName='Archive')][switch]$AllowIncompleteAuth,
  [Parameter(Mandatory=$true,ParameterSetName='Time')]
  [Parameter(Mandatory=$true,ParameterSetName='Snapshot')]
  [Parameter(Mandatory=$true,ParameterSetName='ManagedArchive')][ValidateSet('dev','prod')][string]$Environment,
  [Parameter(Mandatory=$true,ParameterSetName='ManagedArchive')][string]$ArchivePath,
  [Parameter(Mandatory=$true,ParameterSetName='Refresh')][switch]$RefreshDev,
  [Parameter(ParameterSetName='ManagedArchive')]
  [Parameter(ParameterSetName='Refresh')][string]$EnvFile,
  [Parameter(Mandatory=$true,ParameterSetName='Time')][string]$Timestamp,
  [Parameter(Mandatory=$true,ParameterSetName='Snapshot')][ValidatePattern('^[a-z0-9-]+$')][string]$SnapshotId,
  [Parameter(ParameterSetName='Time')]
  [Parameter(ParameterSetName='Snapshot')]
  [Parameter(ParameterSetName='ManagedArchive')]
  [Parameter(ParameterSetName='Refresh')][switch]$ConfirmRestore,
  [Parameter(ParameterSetName='Time')]
  [Parameter(ParameterSetName='Snapshot')]
  [Parameter(ParameterSetName='ManagedArchive')][switch]$ConfirmProduction
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'backup-common.ps1')

if ($PSCmdlet.ParameterSetName -in @('ManagedArchive','Refresh')) {
  if (-not $ConfirmRestore) { throw 'Restore replaces live data. Pass -ConfirmRestore after reviewing the operation.' }
  if ($Environment -eq 'prod' -and -not $ConfirmProduction) { throw 'Production restore requires -ConfirmProduction.' }
  . (Join-Path $PSScriptRoot 'recovery-data.ps1')
  if (-not $EnvFile) { $EnvFile = Join-Path $PSScriptRoot '..\.env.local' }
  $targetEnvironment = if ($RefreshDev) { 'dev' } else { $Environment }
  $sourceEnvironment = if ($RefreshDev) { 'prod' } else { $Environment }
  $branchIds = @{ dev='br-soft-water-bg6s59qi'; prod='br-withered-boat-bg1x1qu8' }
  if ($RefreshDev) {
    $ArchivePath = & (Join-Path $PSScriptRoot 'backup.ps1') -SourceEnvironment prod -EnvFile $EnvFile -ConfirmProduction -PassThru
  }
  $sourceBackup = Get-BoozerBackup -Path $ArchivePath -Environment $sourceEnvironment
  if ($sourceBackup.Manifest.source_branch_id -ne $branchIds[$sourceEnvironment]) {
    throw 'Backup source branch does not match the selected environment.'
  }
  $safetyPath = & (Join-Path $PSScriptRoot 'backup.ps1') -SourceEnvironment $targetEnvironment -EnvFile $EnvFile -ConfirmProduction -PassThru
  $safetyBackup = Get-BoozerBackup -Path $safetyPath -Environment $targetEnvironment
  if ($safetyBackup.Manifest.source_branch_id -ne $branchIds[$targetEnvironment]) { throw 'Safety backup branch mismatch.' }
  $settings = Get-BoozerConnectionSettings -Environment $targetEnvironment -EnvFile $EnvFile
  $names = @('PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE','PGSSLMODE')
  $previous = @{}
  foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
  try {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $settings[$name], 'Process') }
    $mode = if ($RefreshDev) { 'refresh' } else { 'restore' }
    Invoke-BoozerDataRecovery -SourceDump $sourceBackup.Dump -SafetyDump $safetyBackup.Dump -Mode $mode -TargetBranchId $branchIds[$targetEnvironment]
  } finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
  }
  Write-Host "Safety backup: $safetyPath"
  if ($RefreshDev) {
    Write-Host "DEV application data refreshed from PROD backup: $ArchivePath"
    Write-Warning 'DEV drafts were removed; DEV Auth and MCP configuration were retained.'
  } else {
    Write-Host "$targetEnvironment database data restored from $ArchivePath."
    Write-Warning 'Existing schemas, roles and external service configuration were not restored. Verify Google login, PWA and MCP.'
  }
  return
}

if ($PSCmdlet.ParameterSetName -in @('Time','Snapshot')) {
  if (-not $ConfirmRestore) { throw 'Restore replaces live data. Pass -ConfirmRestore after reviewing the recovery point.' }
  if ($Environment -eq 'prod' -and -not $ConfirmProduction) { throw 'Production restore requires -ConfirmProduction.' }
  if ($Timestamp) {
    $time = [DateTimeOffset]::MinValue
    if ($Timestamp -notmatch '^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$' -or
        -not [DateTimeOffset]::TryParse($Timestamp, [ref]$time) -or $time -ge [DateTimeOffset]::UtcNow) {
      throw 'Timestamp must be an ISO date/time with timezone in the past.'
    }
  }
  $projectId = 'red-flower-26241035'
  Invoke-BoozerNative -Program 'npx' -Arguments @('--yes','neonctl','branches','list','--project-id',$projectId) | Out-Null
  $token = (Get-Content "$env:USERPROFILE\.config\neon\credentials.json" -Raw | ConvertFrom-Json).access_token
  if (-not $token) { throw 'Neon CLI login is required.' }
  $headers = @{ Authorization = "Bearer $token"; 'Content-Type' = 'application/json' }
  $api = "https://console.neon.tech/api/v2/projects/$projectId"
  $branchName = if ($Environment -eq 'prod') { 'main' } else { 'dev' }
  $targets = @((Invoke-RestMethod "$api/branches" -Headers $headers).branches | Where-Object name -eq $branchName)
  if ($targets.Count -ne 1) { throw "Expected exactly one '$branchName' branch." }
  $target = $targets[0]
  $backupName = "$branchName-before-restore-$((Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss'))"
  if ($SnapshotId) {
    $snapshots = @((Invoke-RestMethod "$api/snapshots" -Headers $headers).snapshots | Where-Object id -eq $SnapshotId)
    if ($snapshots.Count -ne 1) { throw "Snapshot '$SnapshotId' not found." }
    $snapshot = $snapshots[0]
    if ($snapshot.source_branch_id -ne $target.id) { throw 'Snapshot must belong to the target branch; cross-environment restore is forbidden.' }
    $body = @{ finalize_restore = $true; target_branch_id = $target.id } | ConvertTo-Json
    $result = Invoke-RestMethod -Method Post "$api/snapshots/$SnapshotId/restore" -Headers $headers -Body $body
  } else {
    $body = @{ source_branch_id = $target.id; source_timestamp = $Timestamp; preserve_under_name = $backupName } | ConvertTo-Json
    $result = Invoke-RestMethod -Method Post "$api/branches/$($target.id)/restore" -Headers $headers -Body $body
  }
  foreach ($operation in $result.operations) {
    $deadline = [DateTime]::UtcNow.AddMinutes(5)
    do {
      $state = (Invoke-RestMethod "$api/operations/$($operation.id)" -Headers $headers).operation
      if ($state.status -eq 'finished') { break }
      if ($state.status -notin @('scheduling','running')) { throw "Restore operation $($operation.id) failed: $($state.status)." }
      if ([DateTime]::UtcNow -ge $deadline) { throw 'Restore is still running. Inspect Neon Console before doing anything else; do not retry blindly.' }
      Start-Sleep -Seconds 2
    } while ($true)
  }
  if (-not $result.branch.id) { throw 'Neon did not return the restored branch. Inspect the Console; do not retry blindly.' }
  $restored = (Invoke-RestMethod "$api/branches/$($result.branch.id)" -Headers $headers).branch
  if ($restored.current_state -ne 'ready') { throw 'Restored branch is not ready. Inspect Neon Console.' }
  Write-Host "Neon restore completed: $($restored.name) ($($restored.id))."
  if ($SnapshotId) {
    Write-Host 'Neon preserves the previous branch automatically; inspect it in Branches.'
    Write-Warning 'Snapshot finalization may change branch IDs. Recheck Auth/Data API URLs and the backup branch mapping before further backups.'
  } else {
    Write-Host "Previous state kept as '$backupName'. Child branches may now belong to that preserved branch."
  }
  Write-Warning 'Verify Google sign-in, PWA and MCP before resuming use. Database recovery alone does not verify external settings.'
  return
}

$liveBranches = @('br-soft-water-bg6s59qi','br-withered-boat-bg1x1qu8')
if (-not $ConfirmNewTarget -or $TargetBranchId -notmatch '^br-[a-z0-9-]+$' -or
    $TargetBranchId -in $liveBranches -or $TargetProjectId -notmatch '^[a-z0-9-]+$') {
  throw 'Restore requires -ConfirmNewTarget and a non-live Neon branch.'
}
if (-not $AllowIncompleteAuth) {
  throw 'This experimental restore does not recover managed Auth or login. Use -AllowIncompleteAuth only for an isolated diagnostic restore.'
}
Assert-BoozerDatabaseConnection
foreach ($cmd in @('psql','pg_restore')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." }
}

$resolvedBackup = (Resolve-Path -LiteralPath $BackupPath).Path
$dumpPath = Join-Path $resolvedBackup 'database.dump'
$manifestPath = Join-Path $resolvedBackup 'manifest.json'
if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $dumpPath)) {
  throw 'Backup package is missing required files.'
}
$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
if ($manifest.format_version -ne 1 -or $manifest.complete -ne $true -or $manifest.database -ne 'neondb' -or
    $manifest.database_sha256 -notmatch '^[a-f0-9]{64}$' -or
    (Get-FileHash -LiteralPath $dumpPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.database_sha256) {
  throw 'Backup manifest or database checksum is invalid.'
}
if ($null -ne $manifest.auth_config_sha256) {
  $authConfigPath = Join-Path $resolvedBackup 'auth-config.json'
  if ($manifest.auth_config_sha256 -notmatch '^[a-f0-9]{64}$' -or
      -not (Test-Path -LiteralPath $authConfigPath) -or
      (Get-FileHash -LiteralPath $authConfigPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.auth_config_sha256) {
    throw 'Backup Auth configuration checksum is invalid.'
  }
}
$toc = @(Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--list',$dumpPath))
if (-not ($toc -match 'TABLE DATA neon_auth ') -or -not ($toc -match 'TABLE DATA public ')) {
  throw 'Database archive is missing expected application or Neon Auth tables.'
}

$identitySql = "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"
$identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$identitySql))
if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "$TargetProjectId|$TargetBranchId|neondb|neondb_owner") {
  throw 'Neon target identity mismatch.'
}
$emptyCheckSql = "select (select count(*) from information_schema.schemata where schema_name not in ('public','information_schema') and left(schema_name,3) <> 'pg_')||'|'||(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname <> 'information_schema' and left(n.nspname,3) <> 'pg_' and c.relkind in ('r','p','v','m','S'))"
$emptyCheck = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$emptyCheckSql))
if ($emptyCheck.Count -ne 1 -or $emptyCheck[0].Trim() -ne '0|0') {
  throw 'Target must be a new empty Neon database.'
}

$foreignDefaults = '^\d+;\s+\d+\s+\d+\s+DEFAULT ACL\s+.*\s+(neon_auth|cloud_admin)$'
$restoreList = @($toc | Where-Object { $_ -notmatch $foreignDefaults })
$listPath = Join-Path ([IO.Path]::GetTempPath()) ("boozer-restore-" + [guid]::NewGuid().ToString('N') + '.list')
try {
  [IO.File]::WriteAllLines($listPath, [string[]]$restoreList)
  Invoke-BoozerNative -Program 'pg_restore' -Arguments @(
    '--no-owner','--exit-on-error','--single-transaction',
    "--use-list=$listPath","--dbname=$env:PGDATABASE",$dumpPath
  )
} finally {
  if (Test-Path -LiteralPath $listPath) { Remove-Item -LiteralPath $listPath -Force }
}
if ($restoreList.Count -ne $toc.Count) {
  Write-Warning 'Neon-managed role default privileges were omitted; review Auth and platform configuration before use.'
}
Write-Host "Database restored to new branch $TargetBranchId."
Write-Warning 'Restored Neon Auth objects are owned by the restoring role. Managed Auth access and login are not restored by this script.'
Write-Host 'Configure and verify Neon Auth, Google OAuth, MCP and Vercel settings manually before routing traffic.'
