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
  [switch]$SkipPortableSql,
  [switch]$AllowLocalTest
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')

# Auto-load config file if it exists (before consuming env vars)
$configPath = Join-Path $PSScriptRoot '.backup-config.ps1'
if (-not (Test-Path -LiteralPath $configPath)) {
  $configPath = Join-Path (Split-Path $PSScriptRoot -Parent) '.backup-config.ps1'
}
if (Test-Path -LiteralPath $configPath) {
  . $configPath
}

# Explicit URI must not fall back to a configured source host.
if ($PSBoundParameters.ContainsKey('SourceConnectionString') -and $SourceConnectionString) {
  if ($PSBoundParameters.ContainsKey('SourceHost') -and $SourceHost) { throw 'Choose explicit URI or structured host, not both.' }
  $SourceHost = $null
  $SourceUser = $null
  $SourcePassword = $null
} else {
  if (-not $SourceHost) { $SourceHost = $env:SUPABASE_SOURCE_DB_HOST }
  if (-not $SourceUser) { $SourceUser = $env:SUPABASE_SOURCE_DB_USER }
  if (-not $SourcePassword) { $SourcePassword = $env:SUPABASE_SOURCE_DB_PASSWORD }
}
if (-not $SourceConnectionString) { $SourceConnectionString = $env:SUPABASE_SOURCE_DB_URL }
if (-not $PSBoundParameters.ContainsKey('SourcePort') -and $env:SUPABASE_SOURCE_DB_PORT) { $SourcePort = [int]$env:SUPABASE_SOURCE_DB_PORT }
if (-not $PSBoundParameters.ContainsKey('SourceDatabase') -and $env:SUPABASE_SOURCE_DB_NAME) { $SourceDatabase = $env:SUPABASE_SOURCE_DB_NAME }
if (-not $PSBoundParameters.ContainsKey('SourceSslMode') -and $env:SUPABASE_SOURCE_DB_SSLMODE) { $SourceSslMode = $env:SUPABASE_SOURCE_DB_SSLMODE }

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

$identity = Get-BoozerConnectionIdentity -DbHost $SourceHost -DbUser $SourceUser -DbName $SourceDatabase -ConnectionString $SourceConnectionString -AllowLocalTest:$AllowLocalTest
Require-Command -Name 'pg_restore'
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $OutputRoot "$Label-$timestamp-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -Path $backupDir -ItemType Directory | Out-Null
$customDumpPath = Join-Path $backupDir 'public.full.dump'
$metaPath = Join-Path $backupDir 'meta.json'

# The archive is the single snapshot. SQL references are derived from it, not
# from additional live dumps that could observe different database states.
Invoke-PgDump -ConnectionArgs $connectionArgs -AdditionalArgs @(
  '--schema=public','--schema=boozer_import','--format=custom','--no-owner','--no-privileges',"--file=$customDumpPath"
) -Password $SourcePassword -SslMode $SourceSslMode
$archive = Get-BoozerArchiveDataList -Archive $customDumpPath
# Read all archive blocks, not merely its table of contents.
$verifyFile = Join-Path $backupDir 'verify.tmp.sql'
try {
  Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--no-owner','--no-privileges',"--file=$verifyFile",$customDumpPath)
} finally { if (Test-Path -LiteralPath $verifyFile) { Remove-Item -LiteralPath $verifyFile -Force } }
$artifacts = @('public.full.dump')
if (-not $SkipPortableSql) {
  foreach ($part in @('schema','data')) {
    $file = "public.$part.sql"
    $path = Join-Path $backupDir $file
    Invoke-BoozerNative -Program 'pg_restore' -Arguments @("--$part-only",'--no-owner','--no-privileges',"--file=$path",$customDumpPath)
    $artifacts += $file
  }
}
$hashes = [ordered]@{}
foreach ($file in $artifacts) { $hashes[$file] = (Get-FileHash -LiteralPath (Join-Path $backupDir $file) -Algorithm SHA256).Hash.ToLowerInvariant() }
$meta = [ordered]@{
  format_version = 2
  created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
  source_environment = $identity.environment
  source_project_ref = $identity.project_ref
  includes_import = $archive.has_import
  artifacts_sha256 = $hashes
  pg_dump_version = (& pg_dump --version)
  complete = $true
}
$meta | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $metaPath -Encoding UTF8
Write-Host "Verified backup complete: $backupDir"
