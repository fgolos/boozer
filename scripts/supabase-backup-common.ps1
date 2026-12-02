# Connection identity is independent of the backup label. Only Boozer projects or
# an explicitly enabled loopback fixture are accepted.
function Get-BoozerConnectionIdentity {
  param([string]$DbHost, [string]$DbUser, [string]$DbName, [string]$ConnectionString, [switch]$AllowLocalTest)
  if (-not $DbHost) {
    $uri = [Uri]$ConnectionString
    if ($uri.Scheme -notin @('postgres', 'postgresql') -or -not $uri.Host) { throw 'Expected a PostgreSQL connection URI.' }
    # libpq URI query options such as host, hostaddr, user or dbname can
    # override the authority/path. Reject them before trusting the identity.
    $seen = @{}
    foreach ($pair in ($uri.Query.TrimStart('?') -split '&')) {
      if (-not $pair) { continue }
      $key = [Uri]::UnescapeDataString(($pair -split '=',2)[0])
      if ($key -notin @('sslmode','connect_timeout','application_name') -or $seen.ContainsKey($key)) { throw 'Unsupported or repeated connection URI option.' }
      $seen[$key] = $true
    }
    if ($uri.Fragment) { throw 'Connection URI must not include a fragment.' }
    $DbHost = $uri.Host
    $DbUser = [Uri]::UnescapeDataString(($uri.UserInfo -split ':', 2)[0])
    $DbName = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
  }
  $ref = $null
  if ($DbHost -match '^db\.([a-z0-9]+)\.supabase\.co$' -and $DbUser -eq 'postgres') {
    $ref = $Matches[1]
  } elseif ($DbHost -match '\.pooler\.supabase\.com$' -and $DbUser -match '^postgres\.([a-z0-9]+)$') {
    $ref = $Matches[1]
  }
  if ($ref -and $DbName -ne 'postgres') { throw 'Hosted Boozer database must be postgres.' }
  if ($ref -eq 'buvcwmdnvolbfvaypqti') { return @{ environment = 'prod'; project_ref = $ref } }
  if ($ref -eq 'frkiqzufgtcmruycajkp') { return @{ environment = 'dev'; project_ref = $ref } }
  if ($AllowLocalTest -and $DbHost -in @('localhost','127.0.0.1','::1') -and $DbUser -eq 'postgres' -and $DbName -match '^boozer_(prod|dev)_test$') {
    return @{ environment = $Matches[1]; project_ref = "local-$DbName" }
  }
  throw 'Connection is not an explicitly recognized Boozer project or isolated test database.'
}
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
function Get-BoozerArchiveDataList {
  param([string]$Archive)
  $toc = @(Invoke-BoozerNative -Program 'pg_restore' -Arguments @('-l',$Archive))
  $ordered = @('public.profiles','public.stores','public.items','public.purchases','public.wishlist_entries','boozer_import.owner_binding','boozer_import.drafts','boozer_import.aliases')
  $dataEntries = @{}
  foreach ($line in $toc) {
    if ($line -match '^\d+;\s+\d+\s+\d+\s+TABLE DATA\s+(\S+)\s+(\S+)\s+') {
      $key = "$($Matches[1]).$($Matches[2])"
      if ($key -notin $ordered -or $dataEntries.ContainsKey($key)) { throw "Unexpected or repeated archive data table: $key" }
      $dataEntries[$key] = $line
    }
  }
  $privateCount = @($ordered[5..7] | Where-Object { $dataEntries.ContainsKey($_) }).Count
  if ($privateCount -notin @(0,3)) { throw 'Incomplete private import archive.' }
  $expected = if ($privateCount -eq 3) { $ordered } else { $ordered[0..4] }
  foreach ($key in $expected) { if (-not $dataEntries.ContainsKey($key)) { throw "Missing archive table: $key" } }
  return @{ entries = @($expected | ForEach-Object { $dataEntries[$_] }); has_import = ($privateCount -eq 3) }
}
