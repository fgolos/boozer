[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$configPath = Join-Path (Split-Path $PSScriptRoot -Parent) '.backup-config.ps1'

if (Test-Path -LiteralPath $configPath) {
  Write-Host "Config file already exists at $configPath"
  $overwrite = Read-Host "Overwrite it? (yes/no)"
  if ($overwrite -ne 'yes') {
    Write-Host "Cancelled."
    exit 0
  }
}

Write-Host ""
Write-Host "=== Backup Configuration Setup ==="
Write-Host ""
Write-Host "This will set up connection details for backup and restore."
Write-Host "Your credentials will be stored locally in .backup-config.ps1 (add to .gitignore)"
Write-Host ""

Write-Host "PRODUCTION DATABASE"
Write-Host "---"
$prodHost = Read-Host "Production database host (e.g., aws-0-eu-west-1.pooler.supabase.com)"
$prodUser = Read-Host "Production username (e.g., postgres.buvcwmdnvolbfvaypqti)"
$prodPassword = Read-Host "Production password" -AsSecureString

Write-Host ""
Write-Host "DEVELOPMENT DATABASE (optional, press Enter to skip)"
Write-Host "---"
$devHost = Read-Host "Dev database host (or leave blank)"

$devUser = ""
$devPassword = $null

if (-not [string]::IsNullOrWhiteSpace($devHost)) {
  $devUser = Read-Host "Dev username"
  $devPassword = Read-Host "Dev password" -AsSecureString
}

# Convert SecureString to plain text for storage
$prodPasswordPlain = (New-Object System.Net.NetworkCredential('', $prodPassword)).Password
$devPasswordPlain = if ($devPassword) { (New-Object System.Net.NetworkCredential('', $devPassword)).Password } else { "" }

$lines = @(
  "# Backup Configuration",
  "# Generated at $(Get-Date)",
  "# WARNING: This file contains database credentials. It is in .gitignore -- never commit it.",
  "",
  "`$env:SUPABASE_SOURCE_DB_HOST = `"$prodHost`"",
  "`$env:SUPABASE_SOURCE_DB_PORT = `"5432`"",
  "`$env:SUPABASE_SOURCE_DB_NAME = `"postgres`"",
  "`$env:SUPABASE_SOURCE_DB_USER = `"$prodUser`"",
  "`$env:SUPABASE_SOURCE_DB_PASSWORD = `"$prodPasswordPlain`"",
  "`$env:SUPABASE_SOURCE_DB_SSLMODE = `"require`""
)

if (-not [string]::IsNullOrWhiteSpace($devHost)) {
  $lines += @(
    "",
    "`$env:SUPABASE_TARGET_DB_HOST = `"$devHost`"",
    "`$env:SUPABASE_TARGET_DB_PORT = `"5432`"",
    "`$env:SUPABASE_TARGET_DB_NAME = `"postgres`"",
    "`$env:SUPABASE_TARGET_DB_USER = `"$devUser`"",
    "`$env:SUPABASE_TARGET_DB_PASSWORD = `"$devPasswordPlain`"",
    "`$env:SUPABASE_TARGET_DB_SSLMODE = `"require`"",
    ""
  )

  Write-Host ""
  Write-Host "AUTH UUIDS (optional, for multi-user restore)"
  Write-Host "---"
  Write-Host "To preserve multiple users while remapping your account to DEV, provide your UUIDs"
  Write-Host "in both PROD and DEV. Leave blank to skip."
  $prodAuthUuid = Read-Host "Your PROD auth.users id (or leave blank)"
  $devAuthUuid = Read-Host "Your DEV  auth.users id (or leave blank)"

  if (-not [string]::IsNullOrWhiteSpace($prodAuthUuid)) {
    $lines += "`$env:SUPABASE_SOURCE_AUTH_USER_ID = `"$prodAuthUuid`""
  }

  if (-not [string]::IsNullOrWhiteSpace($devAuthUuid)) {
    $lines += "`$env:SUPABASE_TARGET_AUTH_USER_ID = `"$devAuthUuid`""
  }
} else {
  $lines += @(
    "",
    "# Dev database not configured. Edit this file to add it:",
    "# `$env:SUPABASE_TARGET_DB_HOST = `"aws-0-<REGION>.pooler.supabase.com`"",
    "# `$env:SUPABASE_TARGET_DB_USER = `"postgres.<PROJECT-REF>`"",
    "# `$env:SUPABASE_TARGET_DB_PASSWORD = `"<PASSWORD>`"",
    "# `$env:SUPABASE_SOURCE_AUTH_USER_ID = `"<prod-auth-uuid>`"",
    "# `$env:SUPABASE_TARGET_AUTH_USER_ID = `"<dev-auth-uuid>`""
  )
}

Set-Content -LiteralPath $configPath -Value $lines -Encoding UTF8

Write-Host ""
Write-Host "[OK] Configuration saved to $configPath"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Add .backup-config.ps1 to .gitignore (if not already)"
Write-Host "  2. Run: npm run db:backup"
Write-Host "  3. Run: npm run db:restore -- -BackupPath 'backups/prod-YYYYMMDD-HHMMSS' -Force"
Write-Host "     (If auth UUIDs are set, restores all users and remaps your account to DEV)"
Write-Host ""
