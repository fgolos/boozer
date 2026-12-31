-- Run only against an empty disposable drill database; all fixture writes roll back.
\set ON_ERROR_STOP on
\set drill_owner 99999999-9999-4999-8999-999999999999
begin;

do $fixture$
begin
  if current_setting('neon.project_id', true) is null then
    perform set_config('neon.project_id', 'red-flower-26241035', true);
    perform set_config('neon.branch_id', 'br-migration-fixture', true);
  end if;
end $fixture$;
select current_setting('neon.branch_id') as drill_branch \gset

insert into neon_auth."user" (id, name, email, "emailVerified")
values (:'drill_owner', 'Drill target', 'target@example.invalid', true);
\ir helpers/migration-before.sql

insert into public.profiles (id, created_at)
values ('11111111-1111-4111-8111-111111111111', '2020-01-01');
insert into public.stores (id, user_id, name, updated_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Fixture', '2020-01-01');
insert into public.items (id, user_id, name, category, updated_at)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'Fixture', 'Test', '2020-01-01');
insert into public.purchases (id, user_id, store_id, item_id, quantity, unit_price_eur, updated_at)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 2, 12.34, '2020-01-01');
insert into public.bar_bottles (id, user_id, item_id, purchase_id, source, updated_at)
values ('abababab-abab-4bab-8bab-abababababab', '11111111-1111-4111-8111-111111111111',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'purchase', '2020-01-01');
insert into boozer_import.owner_binding(owner_id, environment)
values ('11111111-1111-4111-8111-111111111111', 'prod');
insert into boozer_import.drafts (id, owner_id, revision, approval_hash, status, payload, preview, receipt)
values
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 1, 'open', 'open',
  '{"fixture":"open"}', '{"fixture":"open"}', null),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '11111111-1111-4111-8111-111111111111', 1, 'committed', 'committed',
  '{"receipt_key":"fixture"}', '{}', '{"environment":"prod"}');

\ir helpers/migration-after.sql

do $fixture$
begin
  if not exists (select from public.purchases where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    and user_id = '99999999-9999-4999-8999-999999999999' and quantity = 2 and unit_price_eur = 12.34 and updated_at = '2020-01-01') then
    raise exception 'Purchase or timestamp changed';
  end if;
  if not exists (select from public.bar_bottles where id = 'abababab-abab-4bab-8bab-abababababab'
    and user_id = '99999999-9999-4999-8999-999999999999' and purchase_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    and updated_at = '2020-01-01') then
    raise exception 'Bar bottle or timestamp changed';
  end if;
  if not exists (select from boozer_import.drafts where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    and status = 'discarded' and payload = '{}' and preview = '{}' and receipt is null) then
    raise exception 'Open draft remained actionable';
  end if;
  if not exists (select from boozer_import.drafts where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    and status = 'committed' and payload->>'receipt_key' = 'fixture' and receipt->>'environment' = 'prod') then
    raise exception 'Committed receipt changed';
  end if;
  if not exists (select from pg_constraint where conrelid = 'public.profiles'::regclass
    and conname = 'profiles_id_fkey') then
    raise exception 'Auth foreign key missing';
  end if;
end $fixture$;

rollback;
