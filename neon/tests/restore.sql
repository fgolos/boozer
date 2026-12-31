-- Run only against a disposable branch; all fixture writes roll back.
\set ON_ERROR_STOP on
begin;
do $fixture$
begin
  if current_setting('neon.project_id', true) is null then
    perform set_config('neon.project_id', 'red-flower-26241035', true);
    perform set_config('neon.branch_id', 'br-restore-fixture', true);
  end if;
  if current_setting('neon.project_id') <> 'red-flower-26241035'
     or current_setting('neon.branch_id') in ('br-withered-boat-bg1x1qu8', 'br-soft-water-bg6s59qi')
     or current_database() <> 'neondb' then
    raise exception 'Restore test requires a disposable database';
  end if;
end $fixture$;
select current_setting('neon.branch_id') as restore_branch \gset

truncate table public.profiles, public.stores, public.items, public.purchases,
  public.wishlist_entries, public.bar_bottles, public.data_revisions, boozer_import.owner_binding, boozer_import.drafts,
  boozer_import.aliases, boozer_mcp.binding;
insert into neon_auth."user" (id, name, email, "emailVerified")
values ('99999999-9999-4999-8999-999999999999', 'Restore fixture', 'restore@example.invalid', true);
insert into public.profiles(id) values ('99999999-9999-4999-8999-999999999999');
insert into boozer_import.owner_binding(owner_id, environment)
values ('99999999-9999-4999-8999-999999999999', 'dev');
insert into public.wishlist_entries(id, user_id, text)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '99999999-9999-4999-8999-999999999999', 'Before restore');

\ir helpers/restore-before.sql
insert into restore_profiles(id, created_at)
values ('99999999-9999-4999-8999-999999999999', '2020-01-01');
insert into restore_binding(owner_id, environment)
values ('99999999-9999-4999-8999-999999999999', 'dev');
insert into public.stores(id, user_id, name)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '99999999-9999-4999-8999-999999999999', 'Restored');
insert into public.items(id, user_id, name, category)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '99999999-9999-4999-8999-999999999999', 'Restored', 'Test');
insert into public.purchases(id, user_id, store_id, item_id, quantity, unit_price_eur)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '99999999-9999-4999-8999-999999999999',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 2, 12.34);
insert into public.bar_bottles(id, user_id, item_id, purchase_id, source)
values ('abababab-abab-4bab-8bab-abababababab', '99999999-9999-4999-8999-999999999999',
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'purchase');
insert into boozer_import.drafts(id, owner_id, revision, approval_hash, status, payload, preview)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '99999999-9999-4999-8999-999999999999',
        1, 'same-environment', 'open', '{"fixture":true}', '{}');
\ir helpers/restore-after.sql

do $fixture$
begin
  if exists (select from public.wishlist_entries where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
     or not exists (select from public.purchases where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
                    and quantity = 2 and unit_price_eur = 12.34)
     or not exists (select from public.bar_bottles where id = 'abababab-abab-4bab-8bab-abababababab'
                    and purchase_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' and status = 'sealed')
     or not exists (select from public.profiles where id = '99999999-9999-4999-8999-999999999999'
                    and created_at = '2020-01-01')
     or not exists (select from boozer_import.drafts where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
                    and status = 'open' and approval_hash = 'same-environment')
     or boozer_import.bound_owner('dev') <> '99999999-9999-4999-8999-999999999999'::uuid then
    raise exception 'Restore fixture mismatch';
  end if;
end $fixture$;
rollback;
