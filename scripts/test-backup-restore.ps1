# Disposable CI database only. Never run this script against a hosted database.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ("boozer-rehearsal-"+[guid]::NewGuid().ToString('N'))
$env:PGHOST='127.0.0.1'
$env:PGPORT='5432'
$env:PGUSER='postgres'
$env:PGPASSWORD='fixture-only'
$env:PGSSLMODE='disable'
$prod='boozer_prod_test'
$dev='boozer_dev_test'
$from='11111111-1111-4111-8111-111111111111'
$to='22222222-2222-4222-8222-222222222222'
function Sql([string]$db,[string]$query) {
  & psql -X -v ON_ERROR_STOP=1 -d $db -c $query
  if ($LASTEXITCODE -ne 0) { throw "SQL failed in $db" }
}
function SqlFile([string]$db,[string]$path) {
  & psql -X -v ON_ERROR_STOP=1 -d $db -f $path
  if ($LASTEXITCODE -ne 0) { throw "SQL file failed: $path" }
}
function MustFail([scriptblock]$action,[string]$expected) {
  $failed=$false
  try { & $action } catch { if ($_.Exception.Message -notlike "*$expected*") { throw }; $failed=$true }
  if (-not $failed) { throw "Expected failure did not occur: $expected" }
}
$backupScript=Join-Path $PSScriptRoot 'supabase-backup.ps1'
$restoreScript=Join-Path $PSScriptRoot 'supabase-restore.ps1'
$repo=Split-Path $PSScriptRoot -Parent
$source=@{SourceHost='127.0.0.1';SourceUser='postgres';SourcePassword='fixture-only';SourceSslMode='disable';SourceDatabase=$prod;OutputRoot=(Join-Path $root 'current');AllowLocalTest=$true}
$target=@{TargetHost='127.0.0.1';TargetUser='postgres';TargetPassword='fixture-only';TargetSslMode='disable';TargetDatabase=$dev;TargetEnvironment='dev';RemapFromAuthUserId=$from;RemapToAuthUserId=$to;SafetyBackupRoot=(Join-Path $root 'safety');AllowLocalTest=$true;Force=$true}
$sentinel=@'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.items WHERE name='target sentinel') THEN RAISE EXCEPTION 'Sentinel lost'; END IF;
END $$;
'@
try {
  Sql 'postgres' 'CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;'
  Sql 'postgres' "CREATE DATABASE $prod"
  Sql 'postgres' "CREATE DATABASE $dev"
  foreach ($db in @($prod,$dev)) {
    Sql $db 'CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid $$;'
    SqlFile $db (Join-Path $repo 'supabase/schema.sql')
    SqlFile $db (Join-Path $repo 'supabase/rls.sql')
    # Latest baseline schema includes the new columns; reproduce the earlier
    # schema in this fixture to exercise the exact release migrations.
    Sql $db 'ALTER TABLE public.items DROP COLUMN manufacturer_url, DROP COLUMN diffords_url;'
  }
  Sql $prod "INSERT INTO auth.users VALUES ('$from'); INSERT INTO public.items(user_id,name,category) VALUES ('$from','pre-import fixture','Test');"
  Sql $dev "INSERT INTO auth.users VALUES ('$to'); INSERT INTO public.items(user_id,name,category) VALUES ('$to','target sentinel','Test');"
  # Rehearse the exact pre-release state: public only, no import schema.
  $oldSource=$source.Clone(); $oldSource.OutputRoot=Join-Path $root 'pre-import'
  & $backupScript @oldSource
  $oldSnapshot=(Get-ChildItem -LiteralPath $oldSource.OutputRoot -Directory | Select-Object -First 1).FullName
  & $restoreScript @target -BackupPath $oldSnapshot
  $oldVerify=@'
DO $$ BEGIN
 IF to_regnamespace('boozer_import') IS NOT NULL OR (SELECT count(*) FROM public.items)<>1 OR NOT EXISTS(SELECT 1 FROM public.items WHERE name='pre-import fixture' AND user_id='22222222-2222-4222-8222-222222222222') THEN RAISE EXCEPTION 'Pre-import recovery failed'; END IF;
END $$;
'@
  Sql $dev $oldVerify
  foreach ($db in @($prod,$dev)) {
    Sql $db 'DELETE FROM public.items;'
    SqlFile $db (Join-Path $repo 'supabase/migrations/20261202191424_chatgpt_import.sql')
    SqlFile $db (Join-Path $repo 'supabase/migrations/20261202204751_maximum_enrichment.sql')
    SqlFile $db (Join-Path $repo 'supabase/migrations/20261203082724_store_enrichment_preview.sql')
    SqlFile $db (Join-Path $repo 'supabase/migrations/20261203090730_analytics_management.sql')
    SqlFile $db (Join-Path $repo 'supabase/migrations/20261203090807_inline_management_writer.sql')
  }
  Sql $prod "INSERT INTO boozer_import.owner_binding(owner_id,environment) VALUES ('$from','prod');"
  Sql $dev "INSERT INTO boozer_import.owner_binding(owner_id,environment) VALUES ('$to','dev'); INSERT INTO public.items(user_id,name,category) VALUES ('$to','target sentinel','Test');"
  Sql $dev "INSERT INTO auth.users VALUES ('33333333-3333-4333-8333-333333333333'); DELETE FROM public.profiles WHERE id='33333333-3333-4333-8333-333333333333';"
  $seed=@'
DO $fixture$
DECLARE o uuid:=boozer_import.bound_owner('prod'); d jsonb;
BEGIN
 d:=boozer_import.prepare_import('prod','{"lines":[{"store_name":"Test Store","geo_lat":54.7,"geo_lng":25.3,"item_name":"Test Item","category":"Test","manufacturer_url":"https://manufacturer.example/product","diffords_url":"https://www.diffordsguide.com/beer-wine-spirits/123/test","purchased_at":"2020-01-01","quantity":2,"unit_volume_ml":700,"unit_price_eur":12.34,"product_url":"https://seller.example/product","confirmed_alias":"test alias"}],"receipt_key":"test-receipt"}'::jsonb);
 PERFORM boozer_import.commit_import('prod',(d->>'id')::uuid,(d->>'revision')::int,d->>'approval_hash');
 PERFORM boozer_import.prepare_import('prod','{"lines":[{"store_name":"Other Store","item_name":"Other Item","category":"Test","purchased_at":"2020-01-02","quantity":1,"unit_price_eur":4}]}'::jsonb);
 INSERT INTO public.wishlist_entries(user_id,text) VALUES(o,'Keep');
 d:=boozer_import.prepare_import('prod',jsonb_build_object('changes',jsonb_build_array(jsonb_build_object('op','update_store','id',(select id from public.stores where user_id=o and name='Test Store'),'set',jsonb_build_object('geo_lat',54.71,'geo_lng',25.31)))));
 PERFORM boozer_import.commit_import('prod',(d->>'id')::uuid,(d->>'revision')::int,d->>'approval_hash');
END $fixture$;
'@
  Sql $prod $seed
  & $backupScript @source
  $snapshot=(Get-ChildItem -LiteralPath $source.OutputRoot -Directory | Select-Object -First 1).FullName
  & $restoreScript @target -BackupPath $snapshot -DryRun
  Sql $dev $sentinel
  $bad=Join-Path $root 'bad'
  Copy-Item -LiteralPath $snapshot -Destination $bad -Recurse
  Add-Content -LiteralPath (Join-Path $bad 'public.full.dump') -Value 'corrupt'
  MustFail { & $restoreScript @target -BackupPath $bad } 'SHA-256'
  Sql $dev $sentinel
  Sql $dev "ALTER TABLE public.items ADD CONSTRAINT fixture_reject_source CHECK(name <> 'Test Item');"
  MustFail { & $restoreScript @target -BackupPath $snapshot } 'psql failed'
  Sql $dev $sentinel
  Sql $dev 'ALTER TABLE public.items DROP CONSTRAINT fixture_reject_source;'
  & $restoreScript @target -BackupPath $snapshot
  $verify=@'
DO $fixture$
DECLARE o uuid:=boozer_import.bound_owner('dev');
BEGIN
 IF o<>'22222222-2222-4222-8222-222222222222'::uuid OR (SELECT count(*) FROM public.items)<>1 OR (SELECT count(*) FROM public.purchases)<>1 OR (SELECT sum(quantity*unit_price_eur) FROM public.purchases)<>24.68 THEN RAISE EXCEPTION 'Purchase restore mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.items WHERE user_id=o AND manufacturer_url='https://manufacturer.example/product' AND diffords_url='https://www.diffordsguide.com/beer-wine-spirits/123/test') OR NOT EXISTS(SELECT 1 FROM public.purchases WHERE product_url='https://seller.example/product' AND user_id=o) THEN RAISE EXCEPTION 'Links not restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM boozer_import.aliases WHERE owner_id=o AND alias_key='test alias') OR NOT EXISTS(SELECT 1 FROM boozer_import.drafts WHERE owner_id=o AND status='committed' AND payload->>'receipt_key'='test-receipt' AND receipt->>'environment'='prod') OR (SELECT count(*) FROM boozer_import.drafts WHERE status='discarded')<>1 OR EXISTS(SELECT 1 FROM boozer_import.drafts WHERE status='open') THEN RAISE EXCEPTION 'Import state not restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.stores WHERE user_id=o AND name='Test Store' AND geo_lat=54.71 AND geo_lng=25.31) THEN RAISE EXCEPTION 'Store coordinates not restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM boozer_import.drafts WHERE owner_id=o AND status='committed' AND receipt->>'mode'='management') THEN RAISE EXCEPTION 'Management receipt not restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.wishlist_entries WHERE user_id=o AND text='Keep') OR EXISTS(SELECT 1 FROM public.profiles WHERE id<>o) THEN RAISE EXCEPTION 'Owner or wishlist mismatch'; END IF;
 IF has_schema_privilege('anon','boozer_import','USAGE') OR has_schema_privilege('authenticated','boozer_import','USAGE') THEN RAISE EXCEPTION 'Private grants changed'; END IF;
END $fixture$;
'@
  Sql $dev $verify
  $open=@'
SELECT boozer_import.prepare_import('dev','{"lines":[{"store_name":"Another Store","item_name":"Another Item","category":"Test","purchased_at":"2020-01-01","quantity":1,"unit_price_eur":2}]}'::jsonb);
'@
  Sql $dev $open
  $draftState=(& psql -X -A -t -d $dev -c "SELECT id::text||':'||approval_hash FROM boozer_import.drafts WHERE status='open'").Trim()
  $devBackup=@{SourceHost='127.0.0.1';SourceUser='postgres';SourcePassword='fixture-only';SourceSslMode='disable';SourceDatabase=$dev;OutputRoot=(Join-Path $root 'dev');AllowLocalTest=$true}
  & $backupScript @devBackup -SkipPortableSql
  $devSnapshot=(Get-ChildItem -LiteralPath $devBackup.OutputRoot -Directory | Select-Object -First 1).FullName
  $same=$target.Clone(); $same.Remove('RemapFromAuthUserId')
  & $restoreScript @same -BackupPath $devSnapshot
  $afterState=(& psql -X -A -t -d $dev -c "SELECT id::text||':'||approval_hash FROM boozer_import.drafts WHERE status='open'").Trim()
  if ($draftState -ne $afterState -or -not $afterState) { throw 'Same-environment open draft lost' }
  SqlFile $dev (Join-Path $repo 'supabase/tests/chatgpt_import.sql')
  SqlFile $dev (Join-Path $repo 'supabase/tests/maximum_enrichment.sql')
  SqlFile $dev (Join-Path $repo 'supabase/tests/store_enrichment_preview.sql')
  SqlFile $dev (Join-Path $repo 'supabase/tests/analytics_management.sql')
  Write-Host 'PASS: pre-import and current backup, checksum, dry run, rollback, remap, history, links, same-env draft and import regressions'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
