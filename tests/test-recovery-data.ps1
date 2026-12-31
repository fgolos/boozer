$ErrorActionPreference = 'Stop'
if ($env:PGHOST -ne '127.0.0.1' -or $env:PGDATABASE -ne 'boozer_recovery_test' -or
    $env:PGUSER -ne 'neondb_owner') {
  throw 'This test requires the dedicated local boozer_recovery_test database.'
}
$psql = (Get-Command psql -CommandType Application | Select-Object -First 1).Source
$root = Join-Path ([IO.Path]::GetTempPath()) ("boozer-recovery-test-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
. (Join-Path $PSScriptRoot '..\scripts\backup-common.ps1')
. (Join-Path $PSScriptRoot '..\scripts\recovery-data.ps1')

# The local fixture has a deliberately smaller Auth schema than managed Neon.
$boozerAuthTables = @('neon_auth.user','neon_auth.session','neon_auth.oauthClient','neon_auth.oauthConsent')
function Assert-BoozerDatabaseConnection { }
function psql {
  if (($args -join ' ') -match 'neon\.project_id') {
    $global:LASTEXITCODE = 0
    return 'red-flower-26241035|br-synthetic-recovery|neondb|neondb_owner'
  }
  & $psql @args
  $global:LASTEXITCODE = $LASTEXITCODE
}
function Run-Sql {
  param([string]$Sql)
  $Sql | & $psql -X -q -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw 'Fixture SQL failed.' }
}
function Save-Dump {
  param([string]$Path)
  & pg_dump --format=custom --no-owner "--file=$Path"
  if ($LASTEXITCODE -ne 0) { throw 'Fixture backup failed.' }
}
function Get-Scalar {
  param([string]$Sql)
  $value = @($Sql | & $psql -X -A -t -v ON_ERROR_STOP=1)
  if ($LASTEXITCODE -ne 0) { throw 'Fixture query failed.' }
  return $value[0].Trim()
}

$source = Join-Path $root 'source.dump'
$emptySource = Join-Path $root 'empty-source.dump'
$highRevisionSource = Join-Path $root 'high-revision-source.dump'
$safety = Join-Path $root 'safety.dump'
$current = Join-Path $root 'current.dump'
try {
  if ((Get-Scalar 'select count(*) from neon_auth."user"') -ne '0' -or
      (Get-Scalar 'select count(*) from public.profiles') -ne '0') {
    throw 'Recovery test database must be empty.'
  }
  Run-Sql @'
INSERT INTO neon_auth."user" (id,name,email,"emailVerified") VALUES ('11111111-1111-4111-8111-111111111111','PROD','prod@example.invalid',true);
INSERT INTO public.profiles(id) VALUES ('11111111-1111-4111-8111-111111111111');
INSERT INTO boozer_import.owner_binding(owner_id,environment) VALUES ('11111111-1111-4111-8111-111111111111','prod');
INSERT INTO public.stores(id,user_id,name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','PROD store');
INSERT INTO public.items(id,user_id,name,category) VALUES ('abababab-abab-4bab-8bab-abababababab','11111111-1111-4111-8111-111111111111','PROD item','Test');
INSERT INTO public.purchases(id,user_id,store_id,item_id,quantity,unit_price_eur)
VALUES ('acacacac-acac-4cac-8cac-acacacacacac','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','abababab-abab-4bab-8bab-abababababab',2,10);
INSERT INTO public.bar_bottles(id,user_id,item_id,purchase_id,source,status,opened_at)
VALUES ('adadadad-adad-4dad-8dad-adadadadadad','11111111-1111-4111-8111-111111111111','abababab-abab-4bab-8bab-abababababab','acacacac-acac-4cac-8cac-acacacacacac','purchase','open','2026-01-02');
INSERT INTO boozer_import.drafts(id,owner_id,revision,approval_hash,status,payload,preview)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111',1,'prod-approval','open','{}','{}');
INSERT INTO boozer_mcp.binding(environment,owner_id,client_id,resource,enabled)
VALUES ('prod','11111111-1111-4111-8111-111111111111','prod-client','https://prod.invalid',false);
'@
  Save-Dump $source
  Run-Sql 'DELETE FROM public.bar_bottles; DELETE FROM public.purchases; DELETE FROM public.items; DELETE FROM public.stores'
  & pg_dump --format=custom --no-owner --exclude-table-data=public.data_revisions "--file=$emptySource"
  if ($LASTEXITCODE -ne 0) { throw 'Fixture backup without revision metadata failed.' }
  Run-Sql @'
DELETE FROM boozer_mcp.binding;
DELETE FROM boozer_import.drafts;
DELETE FROM boozer_import.owner_binding;
DELETE FROM neon_auth."user";
INSERT INTO neon_auth."user" (id,name,email,"emailVerified") VALUES ('22222222-2222-4222-8222-222222222222','DEV','dev@example.invalid',true);
INSERT INTO public.profiles(id) VALUES ('22222222-2222-4222-8222-222222222222');
INSERT INTO boozer_import.owner_binding(owner_id,environment) VALUES ('22222222-2222-4222-8222-222222222222','dev');
INSERT INTO public.wishlist_entries(id,user_id,text) VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','Old DEV');
INSERT INTO public.items(id,user_id,name,category) VALUES ('aeaeaeae-aeae-4eae-8eae-aeaeaeaeaeae','22222222-2222-4222-8222-222222222222','Old DEV item','Test');
INSERT INTO public.bar_bottles(user_id,item_id,source,notes) VALUES ('22222222-2222-4222-8222-222222222222','aeaeaeae-aeae-4eae-8eae-aeaeaeaeaeae','gift','Old DEV bottle');
INSERT INTO boozer_mcp.binding(environment,owner_id,client_id,resource,enabled)
VALUES ('dev','22222222-2222-4222-8222-222222222222','dev-client','https://dev.invalid',true);
'@
  Save-Dump $safety
  $revisionBefore = [long](Get-Scalar 'select revision from public.data_revisions')
  Invoke-BoozerDataRecovery -SourceDump $source -SafetyDump $safety -Mode refresh -TargetBranchId 'br-synthetic-recovery'
  if ([long](Get-Scalar 'select revision from public.data_revisions') -le $revisionBefore) {
    throw 'DEV refresh did not advance the target revision.'
  }
  $result = Get-Scalar @'
SELECT (SELECT count(*) FROM public.stores WHERE name='PROD store' AND user_id='22222222-2222-4222-8222-222222222222')||'|'||
       (SELECT count(*) FROM neon_auth."user" WHERE id='22222222-2222-4222-8222-222222222222')||'|'||
       (SELECT count(*) FROM boozer_import.drafts)||'|'||
       (SELECT count(*) FROM boozer_mcp.binding WHERE environment='dev' AND client_id='dev-client' AND enabled)||'|'||
       (SELECT count(*) FROM public.wishlist_entries)||'|'||
       (SELECT count(*) FROM public.bar_bottles)||'|'||
       (SELECT count(*) FROM public.bar_bottles WHERE id='adadadad-adad-4dad-8dad-adadadadadad' AND user_id='22222222-2222-4222-8222-222222222222'
          AND purchase_id='acacacac-acac-4cac-8cac-acacacacacac' AND status='open' AND opened_at='2026-01-02')
'@
  if ($result -ne '1|1|0|1|0|1|1') { throw "Refresh result mismatch: $result" }

  Save-Dump $current
  Run-Sql 'UPDATE public.data_revisions SET revision = revision + 1'
  $revisionBefore = [long](Get-Scalar 'select revision from public.data_revisions')
  $failed = $false
  try { Invoke-BoozerDataRecovery -SourceDump $source -SafetyDump $current -Mode refresh -TargetBranchId 'br-synthetic-recovery' }
  catch { if ($_.Exception.Message -notmatch 'psql failed') { throw }; $failed = $true }
  if (-not $failed -or [long](Get-Scalar 'select revision from public.data_revisions') -ne $revisionBefore -or
      (Get-Scalar "select count(*) from public.stores where name='PROD store'") -ne '1') {
    throw 'Stale revision safety backup did not preserve data and metadata.'
  }
  Save-Dump $current
  Run-Sql "INSERT INTO public.wishlist_entries(id,user_id,text) VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222','Concurrent change')"
  $failed = $false
  try { Invoke-BoozerDataRecovery -SourceDump $source -SafetyDump $current -Mode refresh -TargetBranchId 'br-synthetic-recovery' }
  catch { if ($_.Exception.Message -notmatch 'psql failed') { throw }; $failed = $true }
  if (-not $failed -or (Get-Scalar "select count(*) from public.wishlist_entries where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd'") -ne '1') {
    throw 'Stale safety backup did not preserve the concurrent change.'
  }
  Save-Dump $current
  $revisionBefore = [long](Get-Scalar 'select revision from public.data_revisions')
  Invoke-BoozerDataRecovery -SourceDump $safety -SafetyDump $current -Mode restore -TargetBranchId 'br-synthetic-recovery'
  if ([long](Get-Scalar 'select revision from public.data_revisions') -le $revisionBefore) {
    throw 'Archive restore reused or decreased the target revision.'
  }
  $result = Get-Scalar @'
SELECT (SELECT count(*) FROM public.wishlist_entries WHERE text='Old DEV')||'|'||
       (SELECT count(*) FROM public.stores)||'|'||
       (SELECT count(*) FROM neon_auth."user" WHERE id='22222222-2222-4222-8222-222222222222')||'|'||
       (SELECT count(*) FROM public.bar_bottles WHERE notes='Old DEV bottle')||'|'||
       (SELECT count(*) FROM public.bar_bottles)
'@
  if ($result -ne '1|0|1|1|1') { throw "Archive restore result mismatch: $result" }
  $revisionBefore = [long](Get-Scalar 'select revision from public.data_revisions')
  Run-Sql 'UPDATE public.data_revisions SET revision = 1000000'
  Save-Dump $highRevisionSource
  Run-Sql "UPDATE public.data_revisions SET revision = $revisionBefore"
  Save-Dump $current
  Invoke-BoozerDataRecovery -SourceDump $highRevisionSource -SafetyDump $current -Mode restore -TargetBranchId 'br-synthetic-recovery'
  if ([long](Get-Scalar 'select revision from public.data_revisions') -le $revisionBefore -or
      [long](Get-Scalar 'select revision from public.data_revisions') -eq 1000000) {
    throw 'Archive restore reused the archived revision instead of advancing the target revision.'
  }
  Run-Sql 'ALTER TABLE public.stores ADD COLUMN recovery_schema_drift integer'
  Save-Dump $current
  $failed = $false
  try { Invoke-BoozerDataRecovery -SourceDump $safety -SafetyDump $current -Mode restore -TargetBranchId 'br-synthetic-recovery' }
  catch { if ($_.Exception.Message -notmatch 'schema differs') { throw }; $failed = $true }
  if (-not $failed -or (Get-Scalar "select count(*) from public.wishlist_entries where text='Old DEV'") -ne '1') {
    throw 'Schema mismatch was not rejected without changing data.'
  }
  Run-Sql 'ALTER TABLE public.stores DROP COLUMN recovery_schema_drift; DELETE FROM public.wishlist_entries; DELETE FROM public.data_revisions'
  Save-Dump $current
  $revisionBefore = 0
  Invoke-BoozerDataRecovery -SourceDump $emptySource -SafetyDump $current -Mode refresh -TargetBranchId 'br-synthetic-recovery'
  if ([long](Get-Scalar 'select revision from public.data_revisions') -le $revisionBefore) {
    throw 'Empty refresh did not advance the target revision.'
  }
  if ((Get-Scalar "select count(*) from public.profiles where id='22222222-2222-4222-8222-222222222222'") -ne '1') {
    throw 'Empty refresh changed the target owner.'
  }
  Run-Sql @'
INSERT INTO public.stores(id,user_id,name) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','22222222-2222-4222-8222-222222222222','Rollback store');
UPDATE public.data_revisions SET revision = 9223372036854775806;
'@
  Save-Dump $current
  $failed = $false
  try { Invoke-BoozerDataRecovery -SourceDump $emptySource -SafetyDump $current -Mode refresh -TargetBranchId 'br-synthetic-recovery' }
  catch { if ($_.Exception.Message -notmatch 'psql failed') { throw }; $failed = $true }
  if (-not $failed -or (Get-Scalar "select count(*) from public.stores where name='Rollback store'") -ne '1' -or
      (Get-Scalar 'select revision from public.data_revisions') -ne '9223372036854775806') {
    throw 'Revision overflow did not roll back data and metadata together.'
  }
  Write-Host 'PASS: refresh isolation, My Bar remapping, stale safety protection, archive data restore and schema drift rejection.'
} finally {
  foreach ($file in @($source,$emptySource,$highRevisionSource,$safety,$current)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
  }
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Force }
}
