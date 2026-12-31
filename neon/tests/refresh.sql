-- Run only against an empty disposable branch; all fixture writes roll back.
\set ON_ERROR_STOP on
\if :{?source_owner}
\else
\set source_owner 11111111-1111-4111-8111-111111111111
\endif
begin;
do $fixture$
begin
  if current_setting('neon.project_id', true) is null then
    perform set_config('neon.project_id', 'red-flower-26241035', true);
    perform set_config('neon.branch_id', 'br-refresh-fixture', true);
  end if;
end $fixture$;
select current_setting('neon.branch_id') as refresh_branch \gset

insert into neon_auth."user" (id, name, email, "emailVerified")
values ('99999999-9999-4999-8999-999999999999', 'DEV fixture', 'dev@example.invalid', true);
insert into public.profiles(id) values ('99999999-9999-4999-8999-999999999999');
insert into boozer_import.owner_binding(owner_id, environment)
values ('99999999-9999-4999-8999-999999999999', 'dev');
insert into public.wishlist_entries(id, user_id, text)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '99999999-9999-4999-8999-999999999999', 'Old DEV');

\ir helpers/refresh-before.sql
insert into safety_profiles select * from public.profiles;
insert into safety_stores select * from public.stores;
insert into safety_items select * from public.items;
insert into safety_purchases select * from public.purchases;
insert into safety_wishlist_entries select * from public.wishlist_entries;
insert into safety_bar_bottles select * from public.bar_bottles;
insert into safety_owner_binding select * from boozer_import.owner_binding;
insert into safety_drafts select * from boozer_import.drafts;
insert into safety_aliases select * from boozer_import.aliases;
insert into refresh_profiles(id) values (:'source_owner');
insert into refresh_owner_binding(owner_id, environment)
values (:'source_owner', 'prod');
insert into refresh_stores(id, user_id, name, updated_at)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', :'source_owner', 'Source store', '2020-01-01');
insert into refresh_items(id, user_id, name, category, updated_at)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', :'source_owner', 'Source item', 'Test', '2020-01-01');
insert into refresh_purchases(id, user_id, store_id, item_id, quantity, unit_price_eur, updated_at)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', :'source_owner',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 2, 12.34, '2020-01-01');
insert into refresh_bar_bottles(id, user_id, item_id, purchase_id, source, status, opened_at, updated_at)
values ('abababab-abab-4bab-8bab-abababababab', :'source_owner', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'purchase', 'open', '2020-01-02', '2020-01-03');
insert into refresh_drafts(id, owner_id, revision, approval_hash, status, payload, preview, receipt)
values
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', :'source_owner', 1, 'source-open', 'open', '{"open":true}', '{}', null),
 ('ffffffff-ffff-4fff-8fff-ffffffffffff', :'source_owner', 1, 'source-closed', 'committed', '{"closed":true}', '{}', '{"environment":"prod"}');
\if :{?stale_safety}
update public.wishlist_entries set text = 'Changed after safety backup';
\endif
\ir helpers/refresh-after.sql

do $fixture$
begin
  if exists (select from public.wishlist_entries where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
     or not exists (select from public.purchases where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
       and user_id = '99999999-9999-4999-8999-999999999999' and quantity = 2 and unit_price_eur = 12.34 and updated_at = '2020-01-01')
     or not exists (select from public.bar_bottles where id = 'abababab-abab-4bab-8bab-abababababab'
       and user_id = '99999999-9999-4999-8999-999999999999' and purchase_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
       and status = 'open' and opened_at = '2020-01-02')
     or not exists (select from boozer_import.drafts where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
       and owner_id = '99999999-9999-4999-8999-999999999999' and status = 'discarded'
       and payload = '{}' and preview = '{}' and receipt is null)
     or not exists (select from boozer_import.drafts where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
       and status = 'committed' and receipt->>'environment' = 'prod')
     or boozer_import.bound_owner('dev') <> '99999999-9999-4999-8999-999999999999'
     or (select count(*) from neon_auth."user") <> 1
     or exists (select from boozer_mcp.binding where enabled) then
    raise exception 'Refresh fixture mismatch';
  end if;
end $fixture$;
rollback;
