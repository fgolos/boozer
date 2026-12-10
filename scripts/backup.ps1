[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('dev','prod')][string]$SourceEnvironment,
  [string]$OutputRoot = 'backups',
  [string]$EnvFile,
  [switch]$ConfirmProduction,
  [switch]$PassThru
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'backup-common.ps1')
if (-not $EnvFile) { $EnvFile = Join-Path $PSScriptRoot '..\.env.local' }

$projectId = 'red-flower-26241035'
$liveBranches = @{
  dev = 'br-soft-water-bg6s59qi'
  prod = 'br-withered-boat-bg1x1qu8'
}
$SourceBranchId = $liveBranches[$SourceEnvironment]
if ($SourceEnvironment -eq 'prod' -and -not $ConfirmProduction) {
  throw 'Production backup requires -ConfirmProduction.'
}
$settings = Get-BoozerConnectionSettings -Environment $SourceEnvironment -EnvFile $EnvFile

$names = @('PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE','PGSSLMODE')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $settings[$name], 'Process') }
  Assert-BoozerDatabaseConnection
  foreach ($cmd in @('psql','pg_dump','pg_restore','npx')) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." }
  }

  $identitySql = "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"
  $identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',$identitySql))
  if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "$projectId|$SourceBranchId|neondb|neondb_owner") {
    throw 'Neon source identity mismatch.'
  }

  Invoke-BoozerNative -Program 'npx' -Arguments @('--yes','neonctl','branches','list','--project-id',$projectId) | Out-Null
  $token = (Get-Content "$env:USERPROFILE\.config\neon\credentials.json" -Raw | ConvertFrom-Json).access_token
  if (-not $token) { throw 'Neon CLI login is required to back up Auth configuration.' }
  $headers = @{ Authorization = "Bearer $token" }
  $authApi = "https://console.neon.tech/api/v2/projects/$projectId/branches/$SourceBranchId/auth"
  $auth = Invoke-RestMethod -Uri $authApi -Headers $headers
  $domains = Invoke-RestMethod -Uri "$authApi/domains" -Headers $headers
  $plugins = Invoke-RestMethod -Uri "$authApi/plugins" -Headers $headers
  if ($auth.auth_provider -ne 'better_auth' -or
      $null -eq $domains.domains -or $null -eq $plugins.oauth_providers -or
      $null -eq $plugins.oauth_provider -or $null -eq $plugins.allow_localhost) {
    throw 'Neon Auth configuration response is incomplete or unsupported.'
  }
  $authConfig = [ordered]@{
    format_version = 1
    auth_provider = $auth.auth_provider
    name = $auth.name
    base_url = $auth.base_url
    domains = @($domains.domains | ForEach-Object { $_ | Select-Object domain,auth_provider })
    oauth_providers = @($plugins.oauth_providers | ForEach-Object { $_ | Select-Object id,type })
    allow_localhost = $plugins.allow_localhost
    oauth_provider = [ordered]@{
      enabled = $plugins.oauth_provider.enabled
      login_page = $plugins.oauth_provider.login_page
      consent_page = $plugins.oauth_provider.consent_page
      mcp = $plugins.oauth_provider.mcp | Select-Object resource,dynamic_registration,client_id_metadata_documents
      resources = @($plugins.oauth_provider.resources | ForEach-Object { $_ | Select-Object identifier })
    }
    email_and_password = $plugins.email_and_password | Select-Object enabled,email_verification_method,require_email_verification,auto_sign_in_after_verification,send_verification_email_on_sign_up,send_verification_email_on_sign_in,disable_sign_up,revoke_sessions_on_password_reset
    organization = $plugins.organization | Select-Object enabled,organization_limit,membership_limit,creator_role,send_invitation_email
    magic_link = $plugins.magic_link | Select-Object enabled,expires_in,disable_sign_up
    phone_number = $plugins.phone_number | Select-Object enabled,otp_expires_in
    logs_export = $plugins.logs_export | Select-Object enabled
  }

  $outputPath = [IO.Path]::GetFullPath($OutputRoot)
  New-Item -ItemType Directory -Force -Path $outputPath | Out-Null
  $timestamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
  $backupDir = Join-Path $outputPath "boozer-neon-$SourceEnvironment-$timestamp-$([guid]::NewGuid().ToString('N').Substring(0,8))"
  $dumpPath = Join-Path $backupDir 'database.dump'

  try {
    New-Item -ItemType Directory -Path $backupDir | Out-Null
    Invoke-BoozerNative -Program 'pg_dump' -Arguments @('--format=custom','--no-owner',"--file=$dumpPath")

    $toc = @(Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--list',$dumpPath))
    if (-not ($toc -match 'TABLE DATA neon_auth ') -or -not ($toc -match 'TABLE DATA public ')) {
      throw 'Database archive is missing expected application or Neon Auth tables.'
    }
    $nullDevice = if ($env:OS -eq 'Windows_NT') { 'NUL' } else { '/dev/null' }
    Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--no-owner',"--file=$nullDevice",$dumpPath)

    $authConfigPath = Join-Path $backupDir 'auth-config.json'
    $authConfig | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $authConfigPath -Encoding UTF8
    $manifest = [ordered]@{
      format_version = 1
      created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
      source_environment = $SourceEnvironment
      source_project_id = $projectId
      source_branch_id = $SourceBranchId
      database = 'neondb'
      included = @('all PostgreSQL schemas and data, including neon_auth', 'selected non-secret Neon Auth settings')
      excluded = @('Google OAuth client secret', 'Vercel secrets and project settings', 'database roles', 'other Neon service settings')
      vercel_environment_variable_names = @(
        'NEXT_PUBLIC_NEON_DATA_API_URL','NEON_DATA_API_URL','NEON_AUTH_BASE_URL',
        'NEON_AUTH_COOKIE_SECRET','NEON_MCP_DATABASE_URL','BOOZER_MCP_OWNER_ID',
        'BOOZER_MCP_CLIENT_ID','BOOZER_MCP_REDIRECT_URI'
      )
      database_sha256 = (Get-FileHash -LiteralPath $dumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
      auth_config_sha256 = (Get-FileHash -LiteralPath $authConfigPath -Algorithm SHA256).Hash.ToLowerInvariant()
      pg_dump_version = (Invoke-BoozerNative -Program 'pg_dump' -Arguments @('--version'))
      complete = $true
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backupDir 'manifest.json') -Encoding UTF8
    Write-Host "Database archive verified: $backupDir"
    Write-Host 'Google OAuth secret, roles and external configuration are not backed up.'
    if ($PassThru) { Write-Output $backupDir }
  } catch {
    Write-Warning "Backup failed; $backupDir is incomplete and must not be used."
    throw
  }
} finally {
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
