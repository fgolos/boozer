function Invoke-BoozerNative {
  param([string]$Program,[string[]]$Arguments,[string]$Password,[string]$SslMode)
  $oldPassword = $env:PGPASSWORD
  $oldSsl = $env:PGSSLMODE
  try {
    if ($Password) { $env:PGPASSWORD = $Password }
    if ($SslMode) { $env:PGSSLMODE = $SslMode }
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)." }
  } finally { $env:PGPASSWORD = $oldPassword; $env:PGSSLMODE = $oldSsl }
}
function Assert-BoozerDatabaseConnection {
  if ($env:PGHOST -notmatch '^ep-[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$' -or
      $env:PGHOST -match '-pooler\.c-' -or
      $env:PGUSER -ne 'neondb_owner' -or $env:PGDATABASE -ne 'neondb' -or
      -not $env:PGPASSWORD -or $env:PGPORT -ne '5432' -or $env:PGSSLMODE -ne 'require' -or
      $env:PGHOSTADDR -or $env:PGSERVICE -or $env:PGOPTIONS) {
    throw 'Provide an unpooled Neon connection via PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and PGSSLMODE; remove libpq overrides.'
  }
}

function Get-BoozerConnectionSettings {
  param([ValidateSet('dev','prod')][string]$Environment, [string]$EnvFile)
  $prefix = "BOOZER_NEON_$($Environment.ToUpperInvariant())"
  $settings = @{}
  if (Test-Path -LiteralPath $EnvFile) {
    foreach ($line in Get-Content -LiteralPath $EnvFile) {
      if ($line -match "^\s*($prefix`_PGHOST|$prefix`_PGPASSWORD)\s*=\s*(.*)$") {
        $key = $Matches[1]
        $value = $Matches[2].Trim()
        if ($value -match '^"([^"]*)"\s*(?:#.*)?$' -or $value -match "^'([^']*)'\s*(?:#.*)?$") {
          $value = $Matches[1]
        } else {
          $value = ($value -replace '\s+#.*$', '').Trim()
        }
        $settings[$key] = $value
      }
    }
  }
  $dbHost = [Environment]::GetEnvironmentVariable("${prefix}_PGHOST", 'Process')
  $dbPassword = [Environment]::GetEnvironmentVariable("${prefix}_PGPASSWORD", 'Process')
  if (-not $dbHost) { $dbHost = $settings["${prefix}_PGHOST"] }
  if (-not $dbPassword) { $dbPassword = $settings["${prefix}_PGPASSWORD"] }
  if (-not $dbHost -or -not $dbPassword) {
    throw "Set ${prefix}_PGHOST and ${prefix}_PGPASSWORD in .env.local or the process environment."
  }
  return @{ PGHOST = $dbHost; PGPASSWORD = $dbPassword; PGPORT = '5432'
    PGUSER = 'neondb_owner'; PGDATABASE = 'neondb'; PGSSLMODE = 'require' }
}
