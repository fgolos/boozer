$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ("boozer-environment-test-" + [guid]::NewGuid().ToString('N'))
$backupScript = Join-Path $PSScriptRoot '..\scripts\backup.ps1'
$restoreScript = Join-Path $PSScriptRoot '..\scripts\restore.ps1'

$env:PGHOST = 'ep-example.c-1.us-east-1.aws.neon.tech'
$env:PGPORT = '5432'
$env:PGUSER = 'neondb_owner'
$env:PGDATABASE = 'neondb'
$env:PGPASSWORD = 'synthetic'
$env:PGSSLMODE = 'require'
$env:PGHOSTADDR = ''
$env:PGSERVICE = ''
$env:PGOPTIONS = ''
$env:BOOZER_TEST_BRANCH = 'br-soft-water-bg6s59qi'
$global:boozerTestRestored = $false
$global:boozerExtraArchiveEntry = ''

function psql {
  $global:LASTEXITCODE = 0
  if (($args -join ' ') -match 'neon\.project_id') {
    return "red-flower-26241035|$env:BOOZER_TEST_BRANCH|neondb|neondb_owner"
  }
  return '0|0'
}

function pg_dump {
  $global:LASTEXITCODE = 0
  if ($args -contains '--version') { return 'pg_dump synthetic' }
  $global:boozerTestDumpPassword = $env:PGPASSWORD
  if ($args -contains '--no-privileges') { throw 'Dump must include grants.' }
  $file = @($args | Where-Object { $_ -like '--file=*' })
  if ($file.Count -ne 1) { throw 'Missing dump path.' }
  [IO.File]::WriteAllText($file[0].Substring(7), 'synthetic database archive')
}

function pg_restore {
  $global:LASTEXITCODE = 0
  if ($args -contains '--no-privileges') { throw 'Restore must include grants.' }
  if ($args -contains '--list') {
    $result = @(
      '1; 0 0 TABLE DATA public stores owner',
      '2; 0 0 TABLE DATA neon_auth user owner',
      '3; 826 24580 DEFAULT ACL neon_auth DEFAULT PRIVILEGES FOR TABLES neon_auth',
      '4; 826 16399 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES cloud_admin',
      '5; 826 16398 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES neondb_owner'
    )
    if ($global:boozerExtraArchiveEntry) { $result += $global:boozerExtraArchiveEntry }
    return $result
  }
  if ($args -contains '--single-transaction') {
    $listArg = @($args | Where-Object { $_ -like '--use-list=*' })
    if ($listArg.Count -ne 1) { throw 'Missing restore list.' }
    $list = [IO.File]::ReadAllText($listArg[0].Substring(11))
    if ($list -match 'DEFAULT ACL.*(neon_auth|cloud_admin)' -or
        $list -notmatch 'DEFAULT ACL.*neondb_owner') {
      throw 'Restore filtered the wrong default privileges.'
    }
    $global:boozerTestRestored = $true
  }
}

function Expect-Failure {
  param([scriptblock]$Action, [string]$Expected)
  try { & $Action } catch {
    if ($_.Exception.Message -notlike "*$Expected*") { throw }
    return
  }
  throw "Expected failure did not occur: $Expected"
}

$global:boozerTestPosts = 0
$global:boozerTestOperationStatus = 'finished'
$global:boozerTestSnapshotBranch = 'br-soft-water-bg6s59qi'
$global:boozerTestSnapshotId = 'snap-synthetic'
$global:boozerTestCliExit = 0
$global:boozerTestMissingAuthConfig = $false
function npx { $global:LASTEXITCODE = $global:boozerTestCliExit }
function Get-Content {
  if ($args[0] -eq "$env:USERPROFILE\.config\neon\credentials.json") {
    return '{"access_token":"synthetic"}'
  }
  Microsoft.PowerShell.Management\Get-Content @args
}
function Invoke-RestMethod {
  param([string]$Uri, [string]$Method, $Headers, [string]$Body)
  if ($Uri -match '/auth/domains$') {
    return @{ domains = @([pscustomobject]@{ domain = 'dev.example.invalid'; auth_provider = 'better_auth' }) }
  }
  if ($Uri -match '/auth/plugins$') {
    if ($global:boozerTestMissingAuthConfig) { return @{ oauth_providers = @() } }
    return @{
      oauth_providers = @([pscustomobject]@{ id = 'google-fixture'; type = 'google'; client_secret = 'do-not-save' })
      allow_localhost = $true
      oauth_provider = @{ enabled = $true; mcp = [pscustomobject]@{ resource = 'https://dev.example.invalid'; secret = 'do-not-save' }; resources = @() }
      email_and_password = @{ enabled = $false }
      organization = @{ enabled = $false }
      magic_link = @{ enabled = $false }
      phone_number = @{ enabled = $false }
      logs_export = @{ enabled = $false }
    }
  }
  if ($Uri -match '/auth$') {
    if ($Uri -notmatch "/branches/$env:BOOZER_TEST_BRANCH/auth$") { throw 'Wrong Auth source branch.' }
    return @{ auth_provider = 'better_auth'; name = 'Fixture'; base_url = 'https://auth.example.invalid'; secret = 'do-not-save' }
  }
  if ($Method -eq 'Post') {
    $global:boozerTestPosts++
    $global:boozerTestBody = $Body | ConvertFrom-Json
    return @{ branch = @{ id = 'br-soft-water-bg6s59qi' }; operations = @(@{ id = 'op-synthetic' }) }
  }
  if ($Uri -match '/operations/') { return @{ operation = @{ status = $global:boozerTestOperationStatus } } }
  if ($Uri -match '/snapshots$') {
    return @{ snapshots = @(@{ id = $global:boozerTestSnapshotId; source_branch_id = $global:boozerTestSnapshotBranch }) }
  }
  if ($Uri -match '/snapshots/') { throw 'Unexpected snapshot endpoint' }
  if ($Uri -match '/branches$') {
    return @{ branches = @(@{ name = 'dev'; id = 'br-soft-water-bg6s59qi' }) }
  }
  return @{ branch = @{ name = 'dev'; id = 'br-soft-water-bg6s59qi'; current_state = 'ready' } }
}

try {
  New-Item -ItemType Directory -Path $root | Out-Null
  $shell = if ($env:OS -eq 'Windows_NT') { Join-Path $PSHOME 'powershell.exe' } else { Join-Path $PSHOME 'pwsh' }
  if (-not (Test-Path -LiteralPath $shell)) { $shell = Join-Path $PSHOME 'pwsh.exe' }
  $ErrorActionPreference = 'Continue'
  try { $guardOutput = & $shell -NoProfile -File $backupScript -SourceEnvironment prod 2>&1 | Out-String }
  finally { $ErrorActionPreference = 'Stop' }
  if ($LASTEXITCODE -eq 0 -or $guardOutput -notmatch 'Production backup requires -ConfirmProduction') {
    throw "Backup CLI failed before its production guard: $guardOutput"
  }
  $env:BOOZER_NEON_DEV_PGHOST = 'ep-example.c-1.us-east-1.aws.neon.tech'
  $env:BOOZER_NEON_DEV_PGPASSWORD = 'synthetic'
  $env:BOOZER_NEON_PROD_PGHOST = ''
  $env:BOOZER_NEON_PROD_PGPASSWORD = ''
  $env:PGHOST = 'original-host'
  $emptyEnv = Join-Path $root 'absent.env'
  Expect-Failure { & $backupScript -SourceEnvironment prod -OutputRoot $root -EnvFile $emptyEnv } 'requires -ConfirmProduction'
  Expect-Failure { & $backupScript -SourceEnvironment prod -OutputRoot $root -EnvFile $emptyEnv -ConfirmProduction } 'BOOZER_NEON_PROD_PGHOST'
  & $backupScript -SourceEnvironment dev -OutputRoot $root -EnvFile $emptyEnv
  if ($env:PGHOST -ne 'original-host') { throw 'Backup did not restore the previous environment.' }
  $env:PGHOST = 'ep-example.c-1.us-east-1.aws.neon.tech'
  $backups = @(Get-ChildItem -LiteralPath $root -Directory)
  if ($backups.Count -ne 1) { throw 'Expected one backup directory.' }
  $backup = $backups[0].FullName
  $manifest = Get-Content -Raw -LiteralPath (Join-Path $backup 'manifest.json') | ConvertFrom-Json
  if ($manifest.complete -ne $true -or $manifest.source_environment -ne 'dev') {
    throw 'Backup manifest is incorrect.'
  }
  $authPath = Join-Path $backup 'auth-config.json'
  $savedAuth = Get-Content -Raw -LiteralPath $authPath | ConvertFrom-Json
  if ($savedAuth.oauth_providers[0].type -ne 'google' -or
      $savedAuth.domains[0].domain -ne 'dev.example.invalid' -or
      $savedAuth.oauth_provider.mcp.resource -ne 'https://dev.example.invalid' -or
      (Get-Content -Raw -LiteralPath $authPath) -match 'do-not-save' -or
      (Get-FileHash -LiteralPath $authPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.auth_config_sha256) {
    throw 'Auth configuration backup is incorrect or contains secrets.'
  }
  $global:boozerTestMissingAuthConfig = $true
  $before = @(Get-ChildItem -LiteralPath $root -Directory).Count
  Expect-Failure { & $backupScript -SourceEnvironment dev -OutputRoot $root -EnvFile $emptyEnv } 'Auth configuration response'
  if (@(Get-ChildItem -LiteralPath $root -Directory).Count -ne $before) {
    throw 'Incomplete Auth configuration created a backup.'
  }
  $global:boozerTestMissingAuthConfig = $false
  . (Join-Path $PSScriptRoot '..\scripts\backup-common.ps1')
  . (Join-Path $PSScriptRoot '..\scripts\recovery-data.ps1')
  $checked = Get-BoozerBackup -Path $backup -Environment dev
  if ($checked.Dump -ne (Join-Path $backup 'database.dump')) { throw 'Validated the wrong backup.' }
  Expect-Failure { Get-BoozerBackup -Path $backup -Environment prod } 'wrong-environment'
  $tables = @('public.stores','neon_auth.user')
  $global:boozerExtraArchiveEntry = '6; 0 0 SEQUENCE SET public unexpected_seq owner'
  Expect-Failure { Write-BoozerStagedData -Dump $checked.Dump -Tables $tables -TableOrder $tables -Prefix 'test' -Directory $root -Mode restore } 'sequence or large-object'
  $global:boozerExtraArchiveEntry = '6; 0 0 TABLE DATA public unexpected owner'
  Expect-Failure { Write-BoozerStagedData -Dump $checked.Dump -Tables $tables -TableOrder $tables -Prefix 'test' -Directory $root -Mode restore } 'Unexpected backup table'
  $global:boozerExtraArchiveEntry = ''
  Expect-Failure { & $restoreScript -Environment dev -ArchivePath $backup } 'ConfirmRestore'
  Expect-Failure { & $restoreScript -Environment prod -ArchivePath $backup -ConfirmRestore } 'ConfirmProduction'
  Expect-Failure { & $restoreScript -RefreshDev } 'ConfirmRestore'
  Expect-Failure { & $restoreScript -Environment prod -ArchivePath $backup -ConfirmRestore -ConfirmProduction } 'wrong-environment'
  $manifest.source_branch_id = 'br-wrong-source'
  $manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $backup 'manifest.json') -Encoding UTF8
  Expect-Failure { & $restoreScript -Environment dev -ArchivePath $backup -ConfirmRestore } 'source branch'
  $manifest.source_branch_id = 'br-soft-water-bg6s59qi'
  $manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $backup 'manifest.json') -Encoding UTF8
  Expect-Failure { & $restoreScript -BackupPath $backup -TargetProjectId 'red-flower-26241035' `
    -TargetBranchId 'br-soft-water-bg6s59qi' -ConfirmNewTarget } 'non-live'
  $env:BOOZER_TEST_BRANCH = 'br-synthetic-recovery'
  Expect-Failure { & $restoreScript -BackupPath $backup -TargetProjectId 'red-flower-26241035' `
    -TargetBranchId $env:BOOZER_TEST_BRANCH -ConfirmNewTarget } 'does not recover managed Auth'
  if ($global:boozerTestRestored) { throw 'Incomplete restore ran without explicit authorization.' }
  & $restoreScript -BackupPath $backup -TargetProjectId 'red-flower-26241035' `
    -TargetBranchId $env:BOOZER_TEST_BRANCH -ConfirmNewTarget -AllowIncompleteAuth
  if (-not $global:boozerTestRestored) { throw 'Restore was not invoked.' }

  [IO.File]::AppendAllText($authPath, 'tampered')
  Expect-Failure { Get-BoozerBackup -Path $backup -Environment dev } 'Auth configuration checksum'
  $global:boozerTestRestored = $false
  Expect-Failure { & $restoreScript -BackupPath $backup -TargetProjectId 'red-flower-26241035' `
    -TargetBranchId $env:BOOZER_TEST_BRANCH -ConfirmNewTarget -AllowIncompleteAuth } 'Auth configuration checksum'
  if ($global:boozerTestRestored) { throw 'Backup with tampered Auth configuration was restored.' }
  $savedAuth | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $authPath -Encoding UTF8
  $manifest.auth_config_sha256 = (Get-FileHash -LiteralPath $authPath -Algorithm SHA256).Hash.ToLowerInvariant()
  $manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $backup 'manifest.json') -Encoding UTF8

  [IO.File]::AppendAllText((Join-Path $backup 'database.dump'), 'tampered')
  $global:boozerTestRestored = $false
  Expect-Failure { & $restoreScript -BackupPath $backup -TargetProjectId 'red-flower-26241035' `
    -TargetBranchId $env:BOOZER_TEST_BRANCH -ConfirmNewTarget -AllowIncompleteAuth } 'checksum'
  if ($global:boozerTestRestored) { throw 'Tampered backup was restored.' }

  $env:BOOZER_TEST_BRANCH = 'br-soft-water-bg6s59qi'
  $env:BOOZER_NEON_DEV_PGHOST = ''
  $env:BOOZER_NEON_DEV_PGPASSWORD = ''
  $envFile = Join-Path $root 'synthetic.env'
  @(
    'BOOZER_NEON_DEV_PGHOST="ep-example.c-1.us-east-1.aws.neon.tech" # direct host'
    "BOOZER_NEON_DEV_PGPASSWORD='synthetic#password'"
  ) | Set-Content -LiteralPath $envFile
  $passedBackup = & $backupScript -SourceEnvironment dev -OutputRoot $root -EnvFile $envFile -PassThru
  if (-not (Test-Path -LiteralPath (Join-Path $passedBackup 'manifest.json'))) { throw 'Backup did not return its output directory.' }
  if ($global:boozerTestDumpPassword -ne 'synthetic#password') { throw 'Backup did not preserve the quoted password from .env.local.' }
  if ($env:PGPASSWORD -ne 'synthetic') { throw 'Backup leaked the configured password into the calling environment.' }
  $env:BOOZER_TEST_BRANCH = 'br-wrong-environment'
  $before = @(Get-ChildItem -LiteralPath $root -Directory).Count
  Expect-Failure { & $backupScript -SourceEnvironment dev -OutputRoot $root -EnvFile $envFile } 'identity mismatch'
  if (@(Get-ChildItem -LiteralPath $root -Directory).Count -ne $before) { throw 'Wrong environment created a backup directory.' }

  Expect-Failure { & $restoreScript -Environment dev -Timestamp '2020-01-01T00:00:00Z' } 'ConfirmRestore'
  Expect-Failure { & $restoreScript -Environment prod -Timestamp '2020-01-01T00:00:00Z' -ConfirmRestore } 'ConfirmProduction'
  Expect-Failure { & $restoreScript -Environment dev -Timestamp 'not-a-time' -ConfirmRestore } 'Timestamp'
  Expect-Failure { & $restoreScript -Environment dev -Timestamp '2999-01-01T00:00:00Z' -ConfirmRestore } 'Timestamp'
  $global:boozerTestCliExit = 9
  Expect-Failure { & $restoreScript -Environment dev -Timestamp '2020-01-01T00:00:00Z' -ConfirmRestore } 'npx failed'
  if ($global:boozerTestPosts -ne 0) { throw 'Failed preflight sent a restore request.' }
  $global:boozerTestCliExit = 0
  & $restoreScript -Environment dev -Timestamp '2020-01-01T00:00:00Z' -ConfirmRestore
  if ($global:boozerTestPosts -ne 1 -or $global:boozerTestBody.source_branch_id -ne 'br-soft-water-bg6s59qi' -or
      $global:boozerTestBody.preserve_under_name -notlike 'dev-before-restore-*') {
    throw 'Native restore did not preserve the correct environment.'
  }
  $global:boozerTestSnapshotBranch = 'br-withered-boat-bg1x1qu8'
  Expect-Failure { & $restoreScript -Environment dev -SnapshotId 'snap-synthetic' -ConfirmRestore } 'cross-environment'
  if ($global:boozerTestPosts -ne 1) { throw 'Cross-environment snapshot was restored.' }
  $global:boozerTestSnapshotBranch = 'br-soft-water-bg6s59qi'
  Expect-Failure { & $restoreScript -Environment dev -SnapshotId 'snap-missing' -ConfirmRestore } 'not found'
  if ($global:boozerTestPosts -ne 1) { throw 'Missing snapshot was restored.' }
  & $restoreScript -Environment dev -SnapshotId 'snap-synthetic' -ConfirmRestore
  if ($global:boozerTestPosts -ne 2 -or $global:boozerTestBody.finalize_restore -ne $true -or
      $global:boozerTestBody.target_branch_id -ne 'br-soft-water-bg6s59qi') {
    throw 'Snapshot restore did not target DEV.'
  }
  $global:boozerTestOperationStatus = 'failed'
  Expect-Failure { & $restoreScript -Environment dev -Timestamp '2020-01-01T00:00:00Z' -ConfirmRestore } 'failed'
  if ($global:boozerTestPosts -ne 3) { throw 'Failed restore was automatically retried.' }
  Write-Host 'PASS: backup/config loading, archive and refresh guards/checksum, native restore/snapshot isolation and explicit failures (mocked services).'
} finally {
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
