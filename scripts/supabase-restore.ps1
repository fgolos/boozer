[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$BackupPath,
  [string]$TargetConnectionString = $env:SUPABASE_TARGET_DB_URL,
  [string]$TargetHost = $env:SUPABASE_TARGET_DB_HOST,
  [int]$TargetPort = 5432,
  [string]$TargetDatabase = 'postgres',
  [string]$TargetUser = $env:SUPABASE_TARGET_DB_USER,
  [string]$TargetPassword = $env:SUPABASE_TARGET_DB_PASSWORD,
  [string]$TargetSslMode = 'require',
  [string]$RemapFromAuthUserId,
  [string]$RemapToAuthUserId,
  [Parameter(Mandatory=$true)][ValidateSet('dev','prod')][string]$TargetEnvironment,
  [string]$SafetyBackupRoot = 'backups',
  [switch]$AllowProductionRestore,
  [switch]$AllowLocalTest,
  [switch]$Force,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'supabase-backup-common.ps1')
$config = Join-Path $PSScriptRoot '.backup-config.ps1'
if (-not (Test-Path -LiteralPath $config)) { $config = Join-Path (Split-Path $PSScriptRoot -Parent) '.backup-config.ps1' }
if (Test-Path -LiteralPath $config) { . $config }
if (-not $TargetConnectionString) { $TargetConnectionString = $env:SUPABASE_TARGET_DB_URL }
if ($PSBoundParameters.ContainsKey('TargetConnectionString') -and $TargetConnectionString) {
  if ($PSBoundParameters.ContainsKey('TargetHost') -and $TargetHost) { throw 'Choose explicit URI or structured host, not both.' }
  $TargetHost = $null
  $TargetUser = $null
  $TargetPassword = $null
} else {
  if (-not $TargetHost) { $TargetHost = $env:SUPABASE_TARGET_DB_HOST }
  if (-not $TargetUser) { $TargetUser = $env:SUPABASE_TARGET_DB_USER }
  if (-not $TargetPassword) { $TargetPassword = $env:SUPABASE_TARGET_DB_PASSWORD }
}
if (-not $PSBoundParameters.ContainsKey('TargetPort') -and $env:SUPABASE_TARGET_DB_PORT) { $TargetPort = [int]$env:SUPABASE_TARGET_DB_PORT }
if (-not $PSBoundParameters.ContainsKey('TargetDatabase') -and $env:SUPABASE_TARGET_DB_NAME) { $TargetDatabase = $env:SUPABASE_TARGET_DB_NAME }
if (-not $PSBoundParameters.ContainsKey('TargetSslMode') -and $env:SUPABASE_TARGET_DB_SSLMODE) { $TargetSslMode = $env:SUPABASE_TARGET_DB_SSLMODE }
if (-not $TargetHost -and -not $TargetConnectionString) { throw 'Target connection missing.' }
if ($TargetHost -and (-not $TargetUser -or -not $TargetPassword)) { throw 'Target credentials missing.' }
$identity = Get-BoozerConnectionIdentity -DbHost $TargetHost -DbUser $TargetUser -DbName $TargetDatabase -ConnectionString $TargetConnectionString -AllowLocalTest:$AllowLocalTest
if ($identity.environment -ne $TargetEnvironment) { throw 'Target environment does not match the connection.' }
if ($TargetEnvironment -eq 'prod' -and -not $AllowProductionRestore) { throw 'Production recovery requires -AllowProductionRestore.' }
foreach ($cmd in @('psql','pg_restore','pg_dump')) { if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing $cmd." } }
$conn = if ($TargetHost) { @("--host=$TargetHost","--port=$TargetPort","--username=$TargetUser","--dbname=$TargetDatabase") } else { @("--dbname=$TargetConnectionString") }
$dir = (Resolve-Path -LiteralPath $BackupPath).Path
if (-not (Test-Path -LiteralPath $dir -PathType Container)) { throw 'Provide a complete version-2 backup directory.' }
$manifest = Get-Content -LiteralPath (Join-Path $dir 'meta.json') -Raw | ConvertFrom-Json
if ($manifest.format_version -ne 2 -or $manifest.complete -ne $true -or $manifest.source_environment -notin @('dev','prod')) { throw 'Unverified or unsupported backup.' }
$validSource = if ($manifest.source_environment -eq 'prod') { 'buvcwmdnvolbfvaypqti' } else { 'frkiqzufgtcmruycajkp' }
if ($AllowLocalTest -and $identity.project_ref -like 'local-*') { $validSource = "local-boozer_$($manifest.source_environment)_test" }
if ($manifest.source_project_ref -ne $validSource) { throw 'Backup source project is not recognized.' }
if ($TargetEnvironment -eq 'prod' -and $manifest.source_environment -ne 'prod') { throw 'DEV data must never be restored into production.' }
$archivePath = Join-Path $dir 'public.full.dump'
$expectedHash = $manifest.artifacts_sha256.'public.full.dump'
if ($expectedHash -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) { throw 'Archive SHA-256 verification failed.' }
$archive = Get-BoozerArchiveDataList -Archive $archivePath
if ([bool]$manifest.includes_import -ne $archive.has_import) { throw 'Archive does not match manifest.' }
$cross = $manifest.source_environment -ne $TargetEnvironment
if ($cross) {
  if (-not $RemapFromAuthUserId) { $RemapFromAuthUserId = $env:SUPABASE_SOURCE_AUTH_USER_ID }
  if (-not $RemapToAuthUserId) { $RemapToAuthUserId = $env:SUPABASE_TARGET_AUTH_USER_ID }
}
if (-not $RemapToAuthUserId) { throw 'Provide the verified target auth UUID using -RemapToAuthUserId (also for same-environment restores).' }
[guid]$to = [guid]$RemapToAuthUserId
[guid]$from = if ($RemapFromAuthUserId) { [guid]$RemapFromAuthUserId } else { $to }
if ($from -eq [guid]::Empty -or $to -eq [guid]::Empty) { throw 'Invalid owner UUID.' }
if (-not $cross -and $from -ne $to) { throw 'Same-environment recovery must preserve owner UUID.' }
if ($cross -and -not $RemapFromAuthUserId) { throw 'Cross-environment recovery requires the source owner UUID.' }
$hasImport = if ($archive.has_import) { 'true' } else { 'false' }
$crossSql = if ($cross) { 'true' } else { 'false' }
$preflight = @'
DO $restore$
BEGIN
 IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Administrative postgres connection required'; END IF;
 IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id='__TO__'::uuid) THEN RAISE EXCEPTION 'Target auth identity missing'; END IF;
 IF EXISTS (SELECT 1 FROM public.profiles WHERE id <> '__TO__'::uuid) THEN RAISE EXCEPTION 'Unexpected target profile'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('profiles','stores','items','purchases','wishlist_entries') AND c.relrowsecurity)<>5 THEN RAISE EXCEPTION 'Missing public row security'; END IF;
 IF (to_regnamespace('boozer_import') IS NOT NULL) IS DISTINCT FROM __HAS_IMPORT__ THEN RAISE EXCEPTION 'Target schema does not match archive; provision matching schema first'; END IF;
 IF __HAS_IMPORT__ THEN
  IF EXISTS (SELECT 1 FROM boozer_import.owner_binding WHERE owner_id<>'__TO__'::uuid OR environment<>'__ENV__') THEN RAISE EXCEPTION 'Target owner/environment mismatch'; END IF;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='boozer_import' AND c.relname IN ('owner_binding','drafts','aliases') AND c.relrowsecurity)<>3 THEN RAISE EXCEPTION 'Missing private row security'; END IF;
  IF has_schema_privilege('anon','boozer_import','USAGE') OR has_schema_privilege('authenticated','boozer_import','USAGE') OR has_schema_privilege('service_role','boozer_import','USAGE') THEN RAISE EXCEPTION 'Unsafe private schema grants'; END IF;
 END IF;
END $restore$;
'@
$preflight = $preflight.Replace('__TO__', $to.ToString()).Replace('__HAS_IMPORT__',$hasImport).Replace('__ENV__',$TargetEnvironment)
# Parse and validate the target with a read-only query before any writes.
Invoke-BoozerNative -Program 'psql' -Arguments ($conn + @('-X','--set','ON_ERROR_STOP=1','--command',$preflight)) -Password $TargetPassword -SslMode $TargetSslMode
if ($DryRun) { Write-Host "Dry run passed: $($manifest.source_environment) -> $TargetEnvironment. No writes."; exit 0 }
if (-not $Force -and (Read-Host "Type RESTORE $TargetEnvironment to replace application data") -ne "RESTORE $TargetEnvironment") { throw 'Restore cancelled.' }

# Before replacement, make an independently verified snapshot of the target.
$safetyArgs = @{ Label = "pre-restore-$TargetEnvironment"; OutputRoot = $SafetyBackupRoot; SkipPortableSql = $true; AllowLocalTest = [bool]$AllowLocalTest; SourceSslMode = $TargetSslMode }
if ($TargetHost) {
  $safetyArgs += @{ SourceHost=$TargetHost; SourceUser=$TargetUser; SourcePassword=$TargetPassword; SourcePort=$TargetPort; SourceDatabase=$TargetDatabase; SourceConnectionString='' }
} else { $safetyArgs += @{ SourceConnectionString=$TargetConnectionString; SourceHost='' } }
& (Join-Path $PSScriptRoot 'supabase-backup.ps1') @safetyArgs
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("boozer-restore-"+[guid]::NewGuid().ToString('N'))
New-Item -Path $tmp -ItemType Directory | Out-Null
try {
 $list = Join-Path $tmp 'data.list'
 $data = Join-Path $tmp 'data.sql'
 $before = Join-Path $tmp 'before.sql'
 $after = Join-Path $tmp 'after.sql'
 $archive.entries | Set-Content -LiteralPath $list -Encoding ASCII
 Invoke-BoozerNative -Program 'pg_restore' -Arguments @('--data-only','--no-owner','--no-privileges','--use-list',$list,"--file=$data",$archivePath)
 # Ensure COPY headers exactly match the target columns (order may differ).
 $copyTables = @{}
 $inCopy = $false
 foreach ($line in [IO.File]::ReadLines($data)) {
   if ($inCopy) {
     if ($line -eq '\.') { $inCopy = $false }
     continue
   }
   if ($line -match '^COPY (public|boozer_import)\.([a-z_]+) \(([^)]+)\) FROM stdin;$') {
     $table = "$($Matches[1]).$($Matches[2])"
     if ($copyTables.ContainsKey($table)) { throw "Repeated COPY header: $table" }
     $copyTables[$table] = (($Matches[3] -split ',\s*' | Sort-Object) -join ',')
     $inCopy = $true
   }
 }
 $columnSql = "SELECT table_schema||'.'||table_name||'|'||string_agg(column_name,',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema IN ('public','boozer_import') GROUP BY table_schema,table_name;"
 $targetColumns = @(Invoke-BoozerNative -Program 'psql' -Arguments ($conn + @('-X','-A','-t','--set','ON_ERROR_STOP=1','--command',$columnSql)) -Password $TargetPassword -SslMode $TargetSslMode)
 $expectedTables = if ($archive.has_import) { 8 } else { 5 }
 if ($copyTables.Count -ne $expectedTables) { throw 'Archive COPY coverage mismatch.' }
 foreach ($row in $targetColumns) {
   $parts = $row -split '\|',2
   if ($copyTables.ContainsKey($parts[0])) {
     if ($copyTables[$parts[0]] -ne (($parts[1] -split ',' | Sort-Object) -join ',')) { throw "Schema columns differ for $($parts[0])." }
     $copyTables.Remove($parts[0])
   }
 }
 if ($copyTables.Count -ne 0) { throw 'Missing matching target tables.' }
 $tables = 'public.profiles,public.stores,public.items,public.purchases,public.wishlist_entries'
 if ($archive.has_import) { $tables += ',boozer_import.owner_binding,boozer_import.drafts,boozer_import.aliases' }
 # Lock, recheck, and replace only these tables; no CASCADE or schema reset.
 # The profile FK is restored in the same transaction after owner remapping.
 $start = "LOCK TABLE $tables IN ACCESS EXCLUSIVE MODE;"+[Environment]::NewLine+$preflight+[Environment]::NewLine+"TRUNCATE TABLE $tables;"+[Environment]::NewLine+'ALTER TABLE public.profiles DROP CONSTRAINT profiles_id_fkey;'
 Set-Content -LiteralPath $before -Value $start -Encoding UTF8
 $finish = @'
DO $restore$
DECLARE source_owner uuid := '__FROM__'::uuid; target_owner uuid := '__TO__'::uuid;
BEGIN
 IF (SELECT count(*) FROM public.profiles)<>1 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=source_owner) THEN RAISE EXCEPTION 'Backup source owner mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM public.stores WHERE user_id<>source_owner) OR EXISTS(SELECT 1 FROM public.items WHERE user_id<>source_owner) OR EXISTS(SELECT 1 FROM public.purchases WHERE user_id<>source_owner) OR EXISTS(SELECT 1 FROM public.wishlist_entries WHERE user_id<>source_owner) THEN RAISE EXCEPTION 'Foreign source data'; END IF;
 IF __HAS_IMPORT__ THEN
  IF (SELECT count(*) FROM boozer_import.owner_binding)<>1 OR NOT EXISTS(SELECT 1 FROM boozer_import.owner_binding WHERE owner_id=source_owner AND environment='__SOURCE_ENV__') OR EXISTS(SELECT 1 FROM boozer_import.drafts WHERE owner_id<>source_owner) OR EXISTS(SELECT 1 FROM boozer_import.aliases WHERE owner_id<>source_owner) THEN RAISE EXCEPTION 'Backup import owner/environment mismatch'; END IF;
 END IF;
 IF source_owner<>target_owner THEN
  INSERT INTO public.profiles(id,created_at) SELECT target_owner,created_at FROM public.profiles WHERE id=source_owner;
  -- Disable only the four known timestamp triggers while changing owner IDs.
  ALTER TABLE public.stores DISABLE TRIGGER stores_updated_at;
  ALTER TABLE public.items DISABLE TRIGGER items_updated_at;
  ALTER TABLE public.purchases DISABLE TRIGGER purchases_updated_at;
  ALTER TABLE public.wishlist_entries DISABLE TRIGGER wishlist_updated_at;
  UPDATE public.stores SET user_id=target_owner;
  UPDATE public.items SET user_id=target_owner;
  UPDATE public.purchases SET user_id=target_owner;
  UPDATE public.wishlist_entries SET user_id=target_owner;
  ALTER TABLE public.stores ENABLE TRIGGER stores_updated_at;
  ALTER TABLE public.items ENABLE TRIGGER items_updated_at;
  ALTER TABLE public.purchases ENABLE TRIGGER purchases_updated_at;
  ALTER TABLE public.wishlist_entries ENABLE TRIGGER wishlist_updated_at;
  IF __HAS_IMPORT__ THEN
   UPDATE boozer_import.drafts SET owner_id=target_owner;
   UPDATE boozer_import.aliases SET owner_id=target_owner;
   UPDATE boozer_import.owner_binding SET owner_id=target_owner;
  END IF;
  DELETE FROM public.profiles WHERE id=source_owner;
 END IF;
 IF __HAS_IMPORT__ THEN
  UPDATE boozer_import.owner_binding SET environment='__TARGET_ENV__';
  -- A PROD approval must never become an actionable DEV draft.
  IF __CROSS__ THEN
   UPDATE boozer_import.drafts SET status='discarded',payload='{}',preview='{}',receipt=NULL,updated_at=now() WHERE status='open';
  END IF;
  IF boozer_import.bound_owner('__TARGET_ENV__') IS DISTINCT FROM target_owner THEN RAISE EXCEPTION 'Restored binding invalid'; END IF;
  IF EXISTS (SELECT 1 FROM boozer_import.aliases a JOIN public.items i ON i.id=a.item_id JOIN public.stores s ON s.id=a.store_id WHERE i.user_id<>a.owner_id OR s.user_id<>a.owner_id) THEN RAISE EXCEPTION 'Foreign restored alias'; END IF;
 END IF;
END $restore$;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY(id) REFERENCES auth.users(id) ON DELETE CASCADE;
'@
 $finish = $finish.Replace('__FROM__',$from.ToString()).Replace('__TO__',$to.ToString()).Replace('__HAS_IMPORT__',$hasImport).Replace('__SOURCE_ENV__',$manifest.source_environment).Replace('__TARGET_ENV__',$TargetEnvironment).Replace('__CROSS__',$crossSql)
 Set-Content -LiteralPath $after -Value $finish -Encoding UTF8
 # All three files share one psql session AND one transaction. Any COPY,
 # reference, owner check, or final FK failure rolls back the replacement.
 Invoke-BoozerNative -Program 'psql' -Arguments ($conn + @('-X','--set','ON_ERROR_STOP=1','--single-transaction','--file',$before,'--file',$data,'--file',$after)) -Password $TargetPassword -SslMode $TargetSslMode
 Write-Host "Restore committed: $TargetEnvironment. Target schema, grants and Auth retained."
} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
