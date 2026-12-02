[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,
  [string]$TargetConnectionString = $env:SUPABASE_TARGET_DB_URL,
  [string]$TargetHost = $env:SUPABASE_TARGET_DB_HOST,
  [int]$TargetPort = $(if ($env:SUPABASE_TARGET_DB_PORT) { [int]$env:SUPABASE_TARGET_DB_PORT } else { 5432 }),
  [string]$TargetDatabase = $(if ($env:SUPABASE_TARGET_DB_NAME) { $env:SUPABASE_TARGET_DB_NAME } else { 'postgres' }),
  [string]$TargetUser = $env:SUPABASE_TARGET_DB_USER,
  [string]$TargetPassword = $env:SUPABASE_TARGET_DB_PASSWORD,
  [string]$TargetSslMode = $(if ($env:SUPABASE_TARGET_DB_SSLMODE) { $env:SUPABASE_TARGET_DB_SSLMODE } else { 'require' }),
  [ValidateSet('full', 'data-only')]
  [string]$Mode = 'full',
  [string]$RemapFromAuthUserId,
  [string]$RemapToAuthUserId = $env:SUPABASE_TARGET_AUTH_USER_ID,
  [switch]$Force,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

# Auto-load config file if it exists (before consuming env vars)
$configPath = Join-Path $PSScriptRoot '.backup-config.ps1'
if (-not (Test-Path -LiteralPath $configPath)) {
  $configPath = Join-Path (Split-Path $PSScriptRoot -Parent) '.backup-config.ps1'
}
if (Test-Path -LiteralPath $configPath) {
  . $configPath
}

# Apply env vars to any params that were not passed explicitly
if (-not $TargetHost)     { $TargetHost     = $env:SUPABASE_TARGET_DB_HOST }
if (-not $TargetUser)     { $TargetUser     = $env:SUPABASE_TARGET_DB_USER }
if (-not $TargetPassword) { $TargetPassword = $env:SUPABASE_TARGET_DB_PASSWORD }
if (-not $TargetConnectionString) { $TargetConnectionString = $env:SUPABASE_TARGET_DB_URL }
if (-not $RemapFromAuthUserId) { $RemapFromAuthUserId = $env:SUPABASE_SOURCE_AUTH_USER_ID }
if (-not $RemapToAuthUserId) { $RemapToAuthUserId = $env:SUPABASE_TARGET_AUTH_USER_ID }
if ($TargetPort -eq 0 -and $env:SUPABASE_TARGET_DB_PORT) { $TargetPort = [int]$env:SUPABASE_TARGET_DB_PORT }
if (-not $TargetDatabase -and $env:SUPABASE_TARGET_DB_NAME) { $TargetDatabase = $env:SUPABASE_TARGET_DB_NAME }
if (-not $TargetSslMode -and $env:SUPABASE_TARGET_DB_SSLMODE) { $TargetSslMode = $env:SUPABASE_TARGET_DB_SSLMODE }

function Require-Command {
  param([Parameter(Mandatory = $true)][string]$Name)

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Required command '$Name' was not found in PATH. Install PostgreSQL client tools and try again."
  }
}

function Show-HostHints {
  param(
    [Parameter(Mandatory = $true)][string]$HostName,
    [string]$SslMode = 'require',
    [string]$ToolName = 'pg_restore/psql'
  )

  if ([string]::IsNullOrWhiteSpace($SslMode)) {
    Write-Warning "Connection string does not specify sslmode=require. Supabase Postgres connections should use SSL."
  }

  $dbHost = $HostName.Trim('[', ']')
  if ([string]::IsNullOrWhiteSpace($dbHost)) {
    return
  }

  try {
    $addresses = [System.Net.Dns]::GetHostAddresses($dbHost)
  } catch {
    if ($dbHost -like 'db.*.supabase.co') {
      Write-Warning "Could not resolve direct Supabase host '$dbHost' through the local resolver used by pg_restore/psql. This usually means the direct IPv6-only host is not usable from this machine or network. Use the Session pooler connection string from Supabase Connect instead."
    }
    return
  }

  $hasIpv4 = @($addresses | Where-Object {
    $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork
  }).Count -gt 0
  $hasIpv6 = @($addresses | Where-Object {
    $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetworkV6
  }).Count -gt 0

  if ($dbHost -like 'db.*.supabase.co' -and -not $hasIpv4 -and $hasIpv6) {
    Write-Warning "Supabase direct host '$dbHost' resolves only to IPv6. If this machine or network does not support IPv6 end-to-end, use the Session pooler connection string from Supabase Connect instead."
  }
}

function Show-ConnectionHints {
  param([Parameter(Mandatory = $true)][string]$ConnectionString)

  if ($ConnectionString -notmatch '(^|[?&])sslmode=') {
    Write-Warning "Connection string does not specify sslmode=require. Supabase Postgres connections should use SSL."
  }

  $hostMatch = [regex]::Match(
    $ConnectionString,
    '^[a-z]+://(?:[^@/]+@)?(?<host>\[[^\]]+\]|[^:/?]+)'
  )

  if (-not $hostMatch.Success) {
    Write-Warning "Could not parse hostname from the connection string. If the password contains reserved URL characters, URL-encode it first or pass -TargetHost/-TargetUser/-TargetPassword instead."
    return
  }

  Show-HostHints -HostName $hostMatch.Groups['host'].Value -SslMode 'require' -ToolName 'pg_restore/psql'
}

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$Program,
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [string]$Password,
    [string]$SslMode
  )

  if ($DryRun) {
    Write-Host "$Program " + ($Arguments -join ' ')
    return
  }

  $previousPassword = $env:PGPASSWORD
  $previousSslMode = $env:PGSSLMODE
  $previousPgOptions = $env:PGOPTIONS

  try {
    if ($null -ne $Password) {
      $env:PGPASSWORD = $Password
    }

    if (-not [string]::IsNullOrWhiteSpace($SslMode)) {
      $env:PGSSLMODE = $SslMode
    }

    $env:PGOPTIONS = '-c client_min_messages=warning'

    # Add --quiet for psql to suppress command output
    $args = @($Arguments)
    if ($Program -match 'psql(\.exe)?$') {
      $args = @('--quiet') + $args
    }

    & $Program @args
  } finally {
    $env:PGPASSWORD = $previousPassword
    $env:PGSSLMODE = $previousSslMode
    $env:PGOPTIONS = $previousPgOptions
  }

  if ($LASTEXITCODE -ne 0) {
    throw "$Program failed with exit code $LASTEXITCODE"
  }
}
$useStructuredConnection = -not [string]::IsNullOrWhiteSpace($TargetHost)

if (-not $useStructuredConnection -and [string]::IsNullOrWhiteSpace($TargetConnectionString)) {
  throw "Target connection details missing. Pass -TargetConnectionString or set -TargetHost/-TargetUser/-TargetPassword."
}

if ($useStructuredConnection) {
  if ([string]::IsNullOrWhiteSpace($TargetUser) -or [string]::IsNullOrWhiteSpace($TargetPassword)) {
    throw "Structured target connection requires -TargetUser and -TargetPassword."
  }

  Show-HostHints -HostName $TargetHost -SslMode $TargetSslMode -ToolName 'pg_restore/psql'
} else {
  Show-ConnectionHints -ConnectionString $TargetConnectionString
}

if (-not (Test-Path -LiteralPath $BackupPath)) {
  throw "BackupPath does not exist: $BackupPath"
}

Require-Command -Name "pg_restore"
Require-Command -Name "psql"

$connectionArgs = if ($useStructuredConnection) {
  @(
    "--host=$TargetHost",
    "--port=$TargetPort",
    "--username=$TargetUser",
    "--dbname=$TargetDatabase"
  )
} else {
  @("--dbname=$TargetConnectionString")
}

$resolvedBackupPath = (Resolve-Path -LiteralPath $BackupPath).Path
$customDumpPath = $null
$schemaSqlPath = $null
$dataSqlPath = $null

$item = Get-Item -LiteralPath $resolvedBackupPath
if ($item.PSIsContainer) {
  $customCandidate = Join-Path $resolvedBackupPath "public.full.dump"
  $schemaCandidate = Join-Path $resolvedBackupPath "public.schema.sql"
  $dataCandidate = Join-Path $resolvedBackupPath "public.data.sql"

  if (Test-Path -LiteralPath $customCandidate) {
    $customDumpPath = $customCandidate
  }

  if (Test-Path -LiteralPath $schemaCandidate) {
    $schemaSqlPath = $schemaCandidate
  }

  if (Test-Path -LiteralPath $dataCandidate) {
    $dataSqlPath = $dataCandidate
  }
} else {
  if ($resolvedBackupPath.EndsWith('.dump')) {
    $customDumpPath = $resolvedBackupPath
  } elseif ($resolvedBackupPath.EndsWith('.sql')) {
    $schemaSqlPath = $resolvedBackupPath
  }
}

if (-not $customDumpPath -and -not $schemaSqlPath) {
  throw "No usable backup artifact found. Provide a folder containing public.full.dump/public.schema.sql or a .dump/.sql file."
}

if ($Mode -eq 'data-only' -and -not $customDumpPath -and -not $dataSqlPath) {
  throw "Data-only mode requires public.full.dump or public.data.sql."
}


# The legacy restore does not remap or restore private import state safely.
# Fail closed before any destructive operation if source OR target contains it.
if ($customDumpPath -and -not $DryRun) {
  $archiveToc = & pg_restore -l $customDumpPath
  if ($LASTEXITCODE -ne 0) { throw "Cannot inspect backup archive." }
  if ($archiveToc -match '\bboozer_import\b') {
    throw "Backup includes boozer_import. Use the import-aware recovery procedure in docs/SUPABASE_BACKUP_RUNBOOK.md; legacy restore is blocked."
  }
}
foreach ($sqlCandidate in @($schemaSqlPath, $dataSqlPath)) {
  if ($sqlCandidate -and (Select-String -LiteralPath $sqlCandidate -Pattern '\bboozer_import\b' -Quiet)) {
    throw "SQL backup includes boozer_import. Legacy restore is blocked."
  }
}
$importGuardSql = @'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'boozer_import') THEN
    RAISE EXCEPTION 'Target has boozer_import. Legacy restore is blocked.';
  END IF;
END
$$;
'@
$guardArgs = $connectionArgs + @("--set", "ON_ERROR_STOP=1", "--command", $importGuardSql)
Invoke-Checked -Program "psql" -Arguments $guardArgs -Password $TargetPassword -SslMode $TargetSslMode

if (-not $Force -and -not $DryRun) {
  $confirm = Read-Host "Type RESTORE to continue"
  if ($confirm -ne 'RESTORE') {
    throw "Restore cancelled."
  }
}

Write-Host "Starting restore in mode: $Mode"

# Determine restore strategy
$isCombinedMode = -not [string]::IsNullOrWhiteSpace($RemapFromAuthUserId) -and -not [string]::IsNullOrWhiteSpace($RemapToAuthUserId)

if ($customDumpPath -and $isCombinedMode) {
  # Combined mode: preserve all users, remap one user's data
  [Guid]$parsedFromId = [Guid]::Empty
  if (-not [Guid]::TryParse($RemapFromAuthUserId, [ref]$parsedFromId)) {
    throw "RemapFromAuthUserId must be a valid UUID. Received: $RemapFromAuthUserId"
  }
  [Guid]$parsedToId = [Guid]::Empty
  if (-not [Guid]::TryParse($RemapToAuthUserId, [ref]$parsedToId)) {
    throw "RemapToAuthUserId must be a valid UUID. Received: $RemapToAuthUserId"
  }

  Write-Host "Restore mode: combined (preserve all users, remap $RemapFromAuthUserId -> $RemapToAuthUserId)"

  # Reset schema
  Write-Host "Resetting schema..."
  $resetArgs = $connectionArgs + @(
    "--set", "ON_ERROR_STOP=1",
    "--command", "SET client_min_messages TO warning; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"
  )
  Invoke-Checked -Program "psql" -Arguments $resetArgs -Password $TargetPassword -SslMode $TargetSslMode

  # Restore pre-data (schema structures)
  Write-Host "Restoring schema structures..."
  $preDataArgs = $connectionArgs + @(
    "--no-owner", "--no-privileges", "--clean", "--if-exists", "--section=pre-data", $customDumpPath
  )
  Invoke-Checked -Program "pg_restore" -Arguments $preDataArgs -Password $TargetPassword -SslMode $TargetSslMode

  # Restore data
  Write-Host "Restoring data..."
  $dataArgs = $connectionArgs + @(
    "--no-owner", "--no-privileges", "--clean", "--if-exists", "--section=data", $customDumpPath
  )
  Invoke-Checked -Program "pg_restore" -Arguments $dataArgs -Password $TargetPassword -SslMode $TargetSslMode

  # Process post-data constraints, filtering out profiles_id_fkey
  Write-Host "Processing table constraints..."
  $tocPath = Join-Path $env:TEMP ("pg_restore_toc_{0}.list" -f ([guid]::NewGuid().ToString('N')))
  $filteredTocPath = Join-Path $env:TEMP ("pg_restore_toc_filtered_{0}.list" -f ([guid]::NewGuid().ToString('N')))
  try {
    if (-not $DryRun) {
      & pg_restore -l $customDumpPath | Set-Content -LiteralPath $tocPath -Encoding ASCII
      if ($LASTEXITCODE -ne 0) { throw "pg_restore -l failed with exit code $LASTEXITCODE" }
      Get-Content -LiteralPath $tocPath | Where-Object { $_ -notmatch '\bprofiles_id_fkey\b' } |
        Set-Content -LiteralPath $filteredTocPath -Encoding ASCII
    }
    $postDataArgs = $connectionArgs + @(
      "--no-owner", "--no-privileges", "--clean", "--if-exists", "--section=post-data",
      "-L", $filteredTocPath, $customDumpPath
    )
    Invoke-Checked -Program "pg_restore" -Arguments $postDataArgs -Password $TargetPassword -SslMode $TargetSslMode

    # Apply combined remap: stub all other users, remap target user's data
    Write-Host "Creating stub auth.users and remapping your account..."
    $combinedSql = @'
-- Create stub auth.users rows for all profiles EXCEPT the one being remapped.
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, is_super_admin
)
SELECT
  p.id,
  '00000000-0000-0000-0000-000000000000'::uuid,
  'authenticated', 'authenticated',
  'devstub+' || left(p.id::text, 8) || '@dev.local',
  '',
  NOW(), NOW(), NOW(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  FALSE
FROM public.profiles p
WHERE p.id <> '__FROM_UUID__'::uuid
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = '__TO_UUID__'::uuid) THEN
    RAISE EXCEPTION 'Target auth.users id % does not exist in DEV. Log in at least once before restoring.', '__TO_UUID__';
  END IF;
END
$$;

-- Ensure a profile row exists for the DEV UUID.
INSERT INTO public.profiles (id)
VALUES ('__TO_UUID__'::uuid)
ON CONFLICT (id) DO NOTHING;

-- Remap all user_id columns from the PROD UUID to the DEV UUID.
UPDATE public.stores           SET user_id = '__TO_UUID__'::uuid WHERE user_id = '__FROM_UUID__'::uuid;
UPDATE public.items            SET user_id = '__TO_UUID__'::uuid WHERE user_id = '__FROM_UUID__'::uuid;
UPDATE public.purchases        SET user_id = '__TO_UUID__'::uuid WHERE user_id = '__FROM_UUID__'::uuid;
UPDATE public.wishlist_entries SET user_id = '__TO_UUID__'::uuid WHERE user_id = '__FROM_UUID__'::uuid;

-- Remove the PROD profile row now that data belongs to the DEV profile.
DELETE FROM public.profiles WHERE id = '__FROM_UUID__'::uuid;

-- Recreate the FK constraint.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE c.conname = 'profiles_id_fkey' AND n.nspname = 'public' AND t.relname = 'profiles'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_fkey
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END
$$;

ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_id_fkey;

-- Restore grants.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
'@
    $combinedSql = $combinedSql.Replace('__FROM_UUID__', $RemapFromAuthUserId).Replace('__TO_UUID__', $RemapToAuthUserId)
    $combinedSqlPath = Join-Path $env:TEMP ("pg_combined_{0}.sql" -f ([guid]::NewGuid().ToString('N')))
    try {
      Set-Content -LiteralPath $combinedSqlPath -Value $combinedSql -Encoding UTF8
      $combinedArgs = $connectionArgs + @(
        "--set", "ON_ERROR_STOP=1",
        "--single-transaction",
        "--file", $combinedSqlPath
      )
      Invoke-Checked -Program "psql" -Arguments $combinedArgs -Password $TargetPassword -SslMode $TargetSslMode
    } finally {
      if (Test-Path -LiteralPath $combinedSqlPath) { Remove-Item -LiteralPath $combinedSqlPath -Force -ErrorAction SilentlyContinue }
    }
  } finally {
    if (Test-Path -LiteralPath $tocPath) { Remove-Item -LiteralPath $tocPath -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $filteredTocPath) { Remove-Item -LiteralPath $filteredTocPath -Force -ErrorAction SilentlyContinue }
  }

  Write-Host "Restore complete (combined mode)."
  exit 0
}

if ($customDumpPath) {
  # Simple restore (no remap)
  $restoreArgs = @(
    "--no-owner",
    "--no-privileges",
    "--single-transaction"
  )

  if ($Mode -eq 'full') {
    $restoreArgs += @("--clean", "--if-exists")
  } else {
    $restoreArgs += @("--data-only")
  }

  $restoreArgs = $connectionArgs + $restoreArgs + $customDumpPath
  Invoke-Checked -Program "pg_restore" -Arguments $restoreArgs -Password $TargetPassword -SslMode $TargetSslMode

  Write-Host "Restore complete from custom dump: $customDumpPath"
  exit 0
}

if ($Mode -eq 'full' -and $schemaSqlPath) {
  $schemaArgs = $connectionArgs + @(
    "--set", "ON_ERROR_STOP=1",
    "--single-transaction",
    "--file", $schemaSqlPath
  )
  Invoke-Checked -Program "psql" -Arguments $schemaArgs -Password $TargetPassword -SslMode $TargetSslMode
}

if ($dataSqlPath) {
  $dataArgs = $connectionArgs + @(
    "--set", "ON_ERROR_STOP=1",
    "--single-transaction",
    "--file", $dataSqlPath
  )
  Invoke-Checked -Program "psql" -Arguments $dataArgs -Password $TargetPassword -SslMode $TargetSslMode
} elseif ($Mode -eq 'data-only') {
  throw "No data artifact found (public.data.sql)."
}

Write-Host "Restore complete from SQL artifacts."
