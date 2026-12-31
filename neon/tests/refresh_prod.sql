-- Run only against an empty disposable branch; all fixture writes roll back.
-- Live Production requires an explicit `-v allow_live_prod=true` override.
\set ON_ERROR_STOP on
\set source_owner 11111111-1111-4111-8111-111111111111
\set target_environment prod
\set allow_live_dev false
\if :{?allow_live_prod}
\else
\set allow_live_prod false
\endif
begin;
do $fixture$
begin
  if current_setting('neon.project_id', true) is null then
    perform set_config('neon.project_id', 'red-flower-26241035', true);
    perform set_config('neon.branch_id', 'br-refresh-prod-fixture', true);
  end if;
end $fixture$;
select current_setting('neon.branch_id') as refresh_branch \gset

insert into neon_auth."user" (id, name, email, "emailVerified", banned)
values ('99999999-9999-4999-8999-999999999999', 'PROD fixture', 'prod@example.invalid', true, false);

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

insert into refresh_profiles(id, created_at)
values (:'source_owner', '2020-01-01');
insert into refresh_owner_binding(owner_id, environment)
values (:'source_owner', 'prod');
insert into refresh_stores(id, user_id, name, updated_at)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', :'source_owner', 'Source store', '2020-01-01');

\ir helpers/refresh-after.sql

do $fixture$
begin
  if (select count(*) from public.profiles) <> 1
     or not exists (select from public.profiles where id = '99999999-9999-4999-8999-999999999999'
       and created_at = '2020-01-01')
     or boozer_import.bound_owner('prod') <> '99999999-9999-4999-8999-999999999999'
     or not exists (select from public.stores where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
       and user_id = '99999999-9999-4999-8999-999999999999')
     or exists (select from public.profiles where id = '11111111-1111-4111-8111-111111111111') then
    raise exception 'Production refresh fixture mismatch';
  end if;
end $fixture$;
rollback;
