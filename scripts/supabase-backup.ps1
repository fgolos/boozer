[CmdletBinding()]
param(
  [string]$SourceConnectionString = $env:SUPABASE_SOURCE_DB_URL,
  [string]$SourceHost = $env:SUPABASE_SOURCE_DB_HOST,
  [int]$SourcePort = $(if ($env:SUPABASE_SOURCE_DB_PORT) { [int]$env:SUPABASE_SOURCE_DB_PORT } else { 5432 }),
  [string]$SourceDatabase = $(if ($env:SUPABASE_SOURCE_DB_NAME) { $env:SUPABASE_SOURCE_DB_NAME } else { 'postgres' }),
  [string]$SourceUser = $env:SUPABASE_SOURCE_DB_USER,
  [string]$SourcePassword = $env:SUPABASE_SOURCE_DB_PASSWORD,
  [string]$SourceSslMode = $(if ($env:SUPABASE_SOURCE_DB_SSLMODE) { $env:SUPABASE_SOURCE_DB_SSLMODE } else { 'require' }),
  [string]$OutputRoot = "backups",
  [string]$Label = "prod",
  [switch]$SkipPortableSql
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
if (-not $SourceHost)     { $SourceHost     = $env:SUPABASE_SOURCE_DB_HOST }
if (-not $SourceUser)     { $SourceUser     = $env:SUPABASE_SOURCE_DB_USER }
if (-not $SourcePassword) { $SourcePassword = $env:SUPABASE_SOURCE_DB_PASSWORD }
if (-not $SourceConnectionString) { $SourceConnectionString = $env:SUPABASE_SOURCE_DB_URL }
if ($SourcePort -eq 0 -and $env:SUPABASE_SOURCE_DB_PORT) { $SourcePort = [int]$env:SUPABASE_SOURCE_DB_PORT }
if (-not $SourceDatabase -and $env:SUPABASE_SOURCE_DB_NAME) { $SourceDatabase = $env:SUPABASE_SOURCE_DB_NAME }
if (-not $SourceSslMode -and $env:SUPABASE_SOURCE_DB_SSLMODE) { $SourceSslMode = $env:SUPABASE_SOURCE_DB_SSLMODE }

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
    [string]$ToolName = 'pg_dump'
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
      Write-Warning "Could not resolve direct Supabase host '$dbHost' through the local resolver used by $ToolName. This usually means the direct IPv6-only host is not usable from this machine or network. Use the Session pooler connection string from Supabase Connect instead."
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
    Write-Warning "Could not parse hostname from the connection string. If the password contains reserved URL characters, URL-encode it first or pass -SourceHost/-SourceUser/-SourcePassword instead."
    return
  }

  Show-HostHints -HostName $hostMatch.Groups['host'].Value -SslMode 'require' -ToolName 'pg_dump'
}

function Invoke-PgDump {
  param(
    [Parameter(Mandatory = $true)][string[]]$ConnectionArgs,
    [Parameter(Mandatory = $true)][string[]]$AdditionalArgs,
    [string]$Password,
    [string]$SslMode
  )

  $previousPassword = $env:PGPASSWORD
  $previousSslMode = $env:PGSSLMODE
  $previousPgOptions = $env:PGOPTIONS

  $exitCode = 0
  try {
    if ($null -ne $Password) {
      $env:PGPASSWORD = $Password
    }

    if (-not [string]::IsNullOrWhiteSpace($SslMode)) {
      $env:PGSSLMODE = $SslMode
    }

    $env:PGOPTIONS = '-c client_min_messages=warning'

    & pg_dump @ConnectionArgs @AdditionalArgs
    $exitCode = $LASTEXITCODE
  } finally {
    $env:PGPASSWORD = $previousPassword
    $env:PGSSLMODE = $previousSslMode
    $env:PGOPTIONS = $previousPgOptions
  }

  if ($exitCode -ne 0) {
    throw "pg_dump failed with exit code $exitCode"
  }
}

$useStructuredConnection = -not [string]::IsNullOrWhiteSpace($SourceHost)

if (-not $useStructuredConnection -and [string]::IsNullOrWhiteSpace($SourceConnectionString)) {
  throw "Source connection details missing. Pass -SourceConnectionString or set -SourceHost/-SourceUser/-SourcePassword."
}

if ($useStructuredConnection) {
  if ([string]::IsNullOrWhiteSpace($SourceUser) -or [string]::IsNullOrWhiteSpace($SourcePassword)) {
    throw "Structured source connection requires -SourceUser and -SourcePassword."
  }

  Show-HostHints -HostName $SourceHost -SslMode $SourceSslMode -ToolName 'pg_dump'
} else {
  Show-ConnectionHints -ConnectionString $SourceConnectionString
}

Require-Command -Name "pg_dump"

$connectionArgs = if ($useStructuredConnection) {
  @(
    "--host=$SourceHost",
    "--port=$SourcePort",
    "--username=$SourceUser",
    "--dbname=$SourceDatabase"
  )
} else {
  @("--dbname=$SourceConnectionString")
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDirName = "$Label-$timestamp"
$backupDir = Join-Path $OutputRoot $backupDirName

New-Item -Path $backupDir -ItemType Directory -Force | Out-Null

$customDumpPath = Join-Path $backupDir "public.full.dump"
$schemaSqlPath = Join-Path $backupDir "public.schema.sql"
$dataSqlPath = Join-Path $backupDir "public.data.sql"
$metaPath = Join-Path $backupDir "meta.json"

$meta = [ordered]@{
  created_at_utc = (Get-Date).ToUniversalTime().ToString("o")
  label = $Label
  output_directory = $backupDir
  schema_scope = "public + boozer_import (when present)"
  includes_portable_sql = (-not $SkipPortableSql)
  tool_versions = [ordered]@{
    pg_dump = (& pg_dump --version)
  }
}

$meta | ConvertTo-Json -Depth 4 | Set-Content -Path $metaPath -Encoding UTF8

Write-Host "Creating custom-format backup: $customDumpPath"
Invoke-PgDump `
  -ConnectionArgs $connectionArgs `
  -AdditionalArgs @(
    "--schema=public",
    "--schema=boozer_import",
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--file=$customDumpPath"
  ) `
  -Password $SourcePassword `
  -SslMode $SourceSslMode

Write-Host "Creating schema-only SQL backup: $schemaSqlPath"
Invoke-PgDump `
  -ConnectionArgs $connectionArgs `
  -AdditionalArgs @(
    "--schema=public",
    "--schema=boozer_import",
    "--schema-only",
    "--no-owner",
    "--no-privileges",
    "--file=$schemaSqlPath"
  ) `
  -Password $SourcePassword `
  -SslMode $SourceSslMode

if (-not $SkipPortableSql) {
  Write-Host "Creating data-only SQL backup: $dataSqlPath"
  Invoke-PgDump `
    -ConnectionArgs $connectionArgs `
    -AdditionalArgs @(
      "--schema=public",
    "--schema=boozer_import",
      "--data-only",
      "--no-owner",
      "--no-privileges",
      "--file=$dataSqlPath"
    ) `
    -Password $SourcePassword `
    -SslMode $SourceSslMode
}

Write-Host ""
Write-Host "Backup complete."
Write-Host "Directory: $backupDir"
Write-Host "Artifacts:"
Write-Host "  - public.full.dump (recommended for restores)"
Write-Host "  - public.schema.sql"
if (-not $SkipPortableSql) {
  Write-Host "  - public.data.sql"
}
Write-Host "  - meta.json"
