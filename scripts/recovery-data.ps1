$boozerAuthTables = @(
  'neon_auth.user','neon_auth.organization','neon_auth.jwks','neon_auth.project_config',
  'neon_auth.verification','neon_auth.oauthResource','neon_auth.account','neon_auth.invitation',
  'neon_auth.member','neon_auth.session','neon_auth.oauthClient','neon_auth.oauthClientAssertion',
  'neon_auth.oauthClientResource','neon_auth.oauthConsent','neon_auth.oauthRefreshToken',
  'neon_auth.oauthAccessToken'
)
$boozerAppTables = @(
  'public.profiles','public.stores','public.items','public.purchases','public.wishlist_entries',
  'boozer_import.owner_binding','boozer_import.drafts','boozer_import.aliases','boozer_mcp.binding',
  'public.bar_bottles'
)
$boozerRevisionTable = 'public.data_revisions'

function Get-BoozerBackup {
  param([string]$Path, [string]$Environment)
  $dir = (Resolve-Path -LiteralPath $Path).Path
  $manifestPath = Join-Path $dir 'manifest.json'
  $dump = Join-Path $dir 'database.dump'
  if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $dump)) {
    throw 'Backup package is missing required files.'
  }
  $manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
  if ($manifest.format_version -ne 1 -or $manifest.complete -ne $true -or
      $manifest.source_environment -ne $Environment -or
      $manifest.source_project_id -ne 'red-flower-26241035' -or
      $manifest.database -ne 'neondb' -or $manifest.database_sha256 -notmatch '^[a-f0-9]{64}$' -or
      (Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.database_sha256) {
    throw "Invalid or wrong-environment $Environment backup."
  }
  if ($null -ne $manifest.auth_config_sha256) {
    $auth = Join-Path $dir 'auth-config.json'
    if ($manifest.auth_config_sha256 -notmatch '^[a-f0-9]{64}$' -or
        -not (Test-Path -LiteralPath $auth) -or
        (Get-FileHash -LiteralPath $auth -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.auth_config_sha256) {
      throw 'Backup Auth configuration checksum is invalid.'
    }
  }
  return @{ Directory = $dir; Dump = $dump; Manifest = $manifest }
}

function Write-BoozerStagedData {
  param([string]$Dump, [string[]]$Tables, [string[]]$TableOrder, [string]$Prefix, [string]$Directory, [string]$Mode)
  $toc = @(Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--list',$Dump))
  $entries = @{}
  foreach ($line in $toc) {
    if ($line -match '^\d+;\s+\d+\s+\d+\s+(SEQUENCE SET|BLOB|BLOBS)\s') {
      throw 'Backup contains sequence or large-object data that this recovery does not support.'
    }
    if ($line -match '^\d+;\s+\d+\s+\d+\s+TABLE DATA\s+(\S+)\s+(\S+)\s+') {
      $key = "$($Matches[1]).$($Matches[2])"
      if ($key -notin $TableOrder -and ($Mode -eq 'restore' -or
          $Matches[1] -in @('public','boozer_import','boozer_mcp'))) {
        throw "Unexpected backup table: $key; recovery requires review."
      }
      if ($key -in $Tables) {
        if ($entries.ContainsKey($key)) { throw "Repeated backup table: $key." }
        $entries[$key] = $line
      }
    }
  }
  foreach ($table in $Tables) {
    if (-not $entries.ContainsKey($table)) { throw "Backup is missing table $table." }
  }
  $list = Join-Path $Directory "$Prefix.list"
  $raw = Join-Path $Directory "$Prefix.raw.sql"
  $staged = Join-Path $Directory "$Prefix.sql"
  [IO.File]::WriteAllLines($list, [string[]]@($Tables | ForEach-Object { $entries[$_] }))
  Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--data-only','--no-owner','--no-privileges',"--use-list=$list","--file=$raw",$Dump)
  $seen = @{}
  $columns = @{}
  $insideCopy = $false
  $writer = New-Object IO.StreamWriter($staged, $false, (New-Object Text.UTF8Encoding($false)))
  try {
    foreach ($line in [IO.File]::ReadLines($raw)) {
      if ($insideCopy) {
        if ($line -eq '\.') { $insideCopy = $false }
      } elseif ($line -match '^COPY (?:("?)([a-z_]+)\1)\.(?:"([^"]+)"|([a-z_]+)) \(([^)]+)\) FROM stdin;$') {
        $name = if ($Matches[3]) { $Matches[3] } else { $Matches[4] }
        $key = "$($Matches[2]).$name"
        $header = $Matches[5]
        $index = [array]::IndexOf($TableOrder, $key)
        if ($index -lt 0 -or $seen.ContainsKey($key)) { throw "Unexpected COPY table: $key." }
        $seen[$key] = $true
        $columns[$key] = @(($header -split ', ') | ForEach-Object { $_.Trim('"') })
        $line = "COPY pg_temp.${Prefix}_$index ($header) FROM stdin;"
        $insideCopy = $true
      }
      $writer.WriteLine($line)
    }
  } finally { $writer.Dispose() }
  if ($insideCopy -or $seen.Count -ne $Tables.Count) { throw 'Backup COPY coverage mismatch.' }
  return @{ File = $staged; Columns = $columns }
}

function Invoke-BoozerDataRecovery {
  param(
    [string]$SourceDump, [string]$SafetyDump, [ValidateSet('restore','refresh')][string]$Mode,
    [string]$TargetBranchId
  )
  Assert-BoozerDatabaseConnection
  $identity = @(Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-A','-t','-v','ON_ERROR_STOP=1','-c',
    "select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()||'|'||current_user"))
  if ($identity.Count -ne 1 -or $identity[0].Trim() -ne "red-flower-26241035|$TargetBranchId|neondb|neondb_owner") {
    throw 'Neon target identity mismatch.'
  }
  $dataTables = if ($Mode -eq 'restore') { @($boozerAuthTables + $boozerAppTables) } else { @($boozerAppTables) }
  $tables = @($dataTables + $boozerRevisionTable)
  $tempDir = Join-Path ([IO.Path]::GetTempPath()) ("boozer-recovery-" + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tempDir | Out-Null
  try {
    if ($Mode -eq 'restore') {
      $sourceSchema = Join-Path $tempDir 'source-schema.sql'
      $safetySchema = Join-Path $tempDir 'safety-schema.sql'
      Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--schema-only','--no-owner','--no-acl',"--file=$sourceSchema",$SourceDump)
      Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--schema-only','--no-owner','--no-acl',"--file=$safetySchema",$SafetyDump)
      $sourceLines = @(Get-Content -LiteralPath $sourceSchema -Encoding UTF8 | Where-Object { $_ -notmatch '^(--|\\(?:un)?restrict|\s*$)' })
      $safetyLines = @(Get-Content -LiteralPath $safetySchema -Encoding UTF8 | Where-Object { $_ -notmatch '^(--|\\(?:un)?restrict|\s*$)' })
      if ($sourceLines.Count -ne $safetyLines.Count) { throw 'Backup schema differs from target; manual schema recovery is required.' }
      for ($i = 0; $i -lt $sourceLines.Count; $i++) {
        if ($sourceLines[$i] -cne $safetyLines[$i]) { throw 'Backup schema differs from target; manual schema recovery is required.' }
      }
    }
    $sourceTables = if ($Mode -eq 'refresh') { @($dataTables | Where-Object { $_ -notin @('boozer_import.drafts','boozer_mcp.binding') }) } else { $dataTables }
    $source = Write-BoozerStagedData -Dump $SourceDump -Tables $sourceTables -TableOrder $tables -Prefix 'source' -Directory $tempDir -Mode $Mode
    $safety = Write-BoozerStagedData -Dump $SafetyDump -Tables $tables -TableOrder $tables -Prefix 'safety' -Directory $tempDir -Mode $Mode
    $before = New-Object 'System.Collections.Generic.List[string]'
    $after = New-Object 'System.Collections.Generic.List[string]'
    $names = @($tables | ForEach-Object { $p = $_.Split('.'); '"{0}"."{1}"' -f $p[0],$p[1] })
    $before.Add('SET LOCAL lock_timeout = ''10s'';')
    $before.Add("LOCK TABLE $($names -join ', ') IN ACCESS EXCLUSIVE MODE;")
    $schemas = if ($Mode -eq 'restore') { "'public','boozer_import','boozer_mcp','neon_auth'" } else { "'public','boozer_import','boozer_mcp'" }
    $allowed = @($tables | ForEach-Object { "'$_'" }) -join ','
    $before.Add("DO `$guard`$ BEGIN IF EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ($schemas) AND c.relkind IN ('r','p') AND n.nspname||'.'||c.relname NOT IN ($allowed)) THEN RAISE EXCEPTION 'Unexpected target table; recovery requires review'; END IF; END `$guard`$;")
    for ($i = 0; $i -lt $tables.Count; $i++) {
      foreach ($stage in @(@{ Prefix='source'; Data=$source }, @{ Prefix='safety'; Data=$safety })) {
        if ($stage.Prefix -eq 'source' -and $tables[$i] -notin $sourceTables) { continue }
        $cols = @($stage.Data.Columns[$tables[$i]] | ForEach-Object { "'" + $_.Replace("'", "''") + "'" }) -join ','
        $before.Add("DO `$guard`$ BEGIN IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='$($names[$i])'::regclass AND attnum > 0 AND NOT attisdropped) IS DISTINCT FROM ARRAY[$cols]::text[] THEN RAISE EXCEPTION 'Incompatible columns in $($tables[$i])'; END IF; END `$guard`$;")
        $before.Add("CREATE TEMP TABLE $($stage.Prefix)_$i (LIKE $($names[$i])) ON COMMIT DROP;")
      }
      $after.Add("DO `$guard`$ BEGIN IF EXISTS ((SELECT to_jsonb(t) FROM $($names[$i]) t EXCEPT ALL SELECT to_jsonb(s) FROM pg_temp.safety_$i s) UNION ALL (SELECT to_jsonb(s) FROM pg_temp.safety_$i s EXCEPT ALL SELECT to_jsonb(t) FROM $($names[$i]) t)) THEN RAISE EXCEPTION 'Target changed since safety backup: $($tables[$i])'; END IF; END `$guard`$;")
    }
    $after.Add('CREATE TEMP TABLE previous_data_revisions ON COMMIT DROP AS SELECT * FROM public.data_revisions;')
    if ($Mode -eq 'restore') {
      for ($i = $dataTables.Count - 1; $i -ge 0; $i--) { $after.Add("DELETE FROM $($names[$i]);") }
      for ($i = 0; $i -lt $dataTables.Count; $i++) { $after.Add("INSERT INTO $($names[$i]) SELECT * FROM pg_temp.source_$i;") }
      for ($i = 0; $i -lt $dataTables.Count; $i++) {
        $after.Add("DO `$check`$ BEGIN IF EXISTS ((SELECT to_jsonb(t) FROM $($names[$i]) t EXCEPT ALL SELECT to_jsonb(s) FROM pg_temp.source_$i s) UNION ALL (SELECT to_jsonb(s) FROM pg_temp.source_$i s EXCEPT ALL SELECT to_jsonb(t) FROM $($names[$i]) t)) THEN RAISE EXCEPTION 'Restore verification failed: $($tables[$i])'; END IF; END `$check`$;")
      }
    } else {
      $after.Add(@'
DO $refresh$
DECLARE source_owner uuid; target_owner uuid;
BEGIN
  SELECT id INTO STRICT source_owner FROM source_0;
  target_owner := boozer_import.bound_owner('dev');
  IF target_owner IS NULL OR (SELECT count(*) FROM public.profiles) <> 1
     OR NOT EXISTS (SELECT FROM neon_auth."user" WHERE id = target_owner)
     OR (SELECT count(*) FROM source_5) <> 1
     OR NOT EXISTS (SELECT FROM source_5 WHERE owner_id = source_owner AND environment = 'prod')
     OR EXISTS (SELECT FROM source_1 WHERE user_id IS DISTINCT FROM source_owner)
     OR EXISTS (SELECT FROM source_2 WHERE user_id IS DISTINCT FROM source_owner)
     OR EXISTS (SELECT FROM source_3 WHERE user_id IS DISTINCT FROM source_owner)
     OR EXISTS (SELECT FROM source_4 WHERE user_id IS DISTINCT FROM source_owner)
     OR EXISTS (SELECT FROM source_7 WHERE owner_id IS DISTINCT FROM source_owner)
     OR EXISTS (SELECT FROM source_9 WHERE user_id IS DISTINCT FROM source_owner)
  THEN RAISE EXCEPTION 'Source or target ownership mismatch'; END IF;
  DELETE FROM public.bar_bottles;
  DELETE FROM boozer_import.aliases;
  DELETE FROM boozer_import.drafts;
  DELETE FROM public.purchases;
  DELETE FROM public.wishlist_entries;
  DELETE FROM public.items;
  DELETE FROM public.stores;
  INSERT INTO public.stores SELECT (jsonb_populate_record(NULL::public.stores, to_jsonb(s) || jsonb_build_object('user_id',target_owner))).* FROM source_1 s;
  INSERT INTO public.items SELECT (jsonb_populate_record(NULL::public.items, to_jsonb(s) || jsonb_build_object('user_id',target_owner))).* FROM source_2 s;
  INSERT INTO public.purchases SELECT (jsonb_populate_record(NULL::public.purchases, to_jsonb(s) || jsonb_build_object('user_id',target_owner))).* FROM source_3 s;
  INSERT INTO public.wishlist_entries SELECT (jsonb_populate_record(NULL::public.wishlist_entries, to_jsonb(s) || jsonb_build_object('user_id',target_owner))).* FROM source_4 s;
  INSERT INTO public.bar_bottles SELECT (jsonb_populate_record(NULL::public.bar_bottles, to_jsonb(s) || jsonb_build_object('user_id',target_owner))).* FROM source_9 s;
  INSERT INTO boozer_import.aliases SELECT (jsonb_populate_record(NULL::boozer_import.aliases, to_jsonb(s) || jsonb_build_object('owner_id',target_owner))).* FROM source_7 s;
  IF boozer_import.bound_owner('dev') IS DISTINCT FROM target_owner THEN RAISE EXCEPTION 'DEV binding changed'; END IF;
END $refresh$;
'@)
      foreach ($index in @(1,2,3,4,7,9)) {
        $ownerField = if ($index -eq 7) { 'owner_id' } else { 'user_id' }
        $after.Add("DO `$check`$ BEGIN IF EXISTS ((SELECT to_jsonb(t)-'$ownerField' FROM $($names[$index]) t EXCEPT ALL SELECT to_jsonb(s)-'$ownerField' FROM pg_temp.source_$index s) UNION ALL (SELECT to_jsonb(s)-'$ownerField' FROM pg_temp.source_$index s EXCEPT ALL SELECT to_jsonb(t)-'$ownerField' FROM $($names[$index]) t)) THEN RAISE EXCEPTION 'Refresh verification failed: $($tables[$index])'; END IF; END `$check`$;")
      }
    }
    $after.Add(@'
INSERT INTO public.data_revisions (owner_id, revision, updated_at)
SELECT p.id, greatest(
  coalesce((SELECT max(revision) FROM pg_temp.previous_data_revisions), 0),
  coalesce((SELECT max(revision) FROM public.data_revisions), 0)
) + 1, now()
FROM public.profiles p
WHERE true
ON CONFLICT (owner_id) DO UPDATE SET revision = excluded.revision, updated_at = excluded.updated_at;
'@)
    $beforePath = Join-Path $tempDir 'before.sql'
    $afterPath = Join-Path $tempDir 'after.sql'
    [IO.File]::WriteAllLines($beforePath, [string[]]$before)
    [IO.File]::WriteAllLines($afterPath, [string[]]$after)
    Invoke-BoozerNative -Program 'psql' -Arguments @('-X','-q','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse',
      '-v','SHOW_CONTEXT=never','--single-transaction','--file',$beforePath,
      '--file',$source.File,'--file',$safety.File,'--file',$afterPath) | Out-Null
  } finally {
    foreach ($name in @('source-schema.sql','safety-schema.sql','source.list','source.raw.sql','source.sql','safety.list','safety.raw.sql','safety.sql','before.sql','after.sql')) {
      $path = Join-Path $tempDir $name
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
    }
    if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Force }
  }
}
