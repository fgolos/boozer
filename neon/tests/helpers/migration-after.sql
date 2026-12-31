create temporary table migration_original_closed on commit drop as
  select id from boozer_import.drafts where status <> 'open';

create temporary table migration_fingerprints on commit drop as
  select 'stores' as kind, count(*) as n, md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) as fingerprint from public.stores t
  union all select 'items', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.items t
  union all select 'purchases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.purchases t
  union all select 'wishlist', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.wishlist_entries t
  union all select 'bar bottles', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.bar_bottles t
  union all select 'aliases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by store_id, alias_key), '')) from boozer_import.aliases t
  union all select 'closed drafts', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by id), '')) from boozer_import.drafts t where status <> 'open';

do $drill$
declare
  source_owner uuid;
  target_owner uuid := current_setting('boozer.drill_owner')::uuid;
begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'Source profile count mismatch'; end if;
  select id into source_owner from public.profiles;
  if source_owner = target_owner or (select count(*) from boozer_import.owner_binding) <> 1
     or not exists (select from boozer_import.owner_binding where owner_id = source_owner and environment = 'prod')
     or exists (select from public.stores where user_id <> source_owner)
     or exists (select from public.items where user_id <> source_owner)
     or exists (select from public.purchases where user_id <> source_owner)
     or exists (select from public.wishlist_entries where user_id <> source_owner)
     or exists (select from public.bar_bottles where user_id <> source_owner)
     or exists (select from boozer_import.drafts where owner_id <> source_owner)
     or exists (select from boozer_import.aliases where owner_id <> source_owner) then
    raise exception 'Source ownership mismatch';
  end if;

  insert into public.profiles(id, created_at) select target_owner, created_at from public.profiles where id = source_owner;
  alter table public.stores disable trigger stores_updated_at;
  alter table public.items disable trigger items_updated_at;
  alter table public.purchases disable trigger purchases_updated_at;
  alter table public.wishlist_entries disable trigger wishlist_updated_at;
  alter table public.bar_bottles disable trigger bar_bottles_updated_at;
  update public.stores set user_id = target_owner;
  update public.items set user_id = target_owner;
  update public.purchases set user_id = target_owner;
  update public.wishlist_entries set user_id = target_owner;
  update public.bar_bottles set user_id = target_owner;
  alter table public.stores enable trigger stores_updated_at;
  alter table public.items enable trigger items_updated_at;
  alter table public.purchases enable trigger purchases_updated_at;
  alter table public.wishlist_entries enable trigger wishlist_updated_at;
  alter table public.bar_bottles enable trigger bar_bottles_updated_at;
  update boozer_import.drafts set owner_id = target_owner;
  update boozer_import.aliases set owner_id = target_owner;
  update boozer_import.owner_binding set owner_id = target_owner, environment = 'dev';
  update boozer_import.drafts set status = 'discarded', payload = '{}', preview = '{}',
    receipt = null, updated_at = now() where status = 'open';
  delete from public.profiles where id = source_owner;

  if boozer_import.bound_owner('dev') is distinct from target_owner
     or exists (select from boozer_import.drafts where status = 'open') then
    raise exception 'Target binding or draft safety failed';
  end if;
end $drill$;

alter table public.profiles add constraint profiles_id_fkey
  foreign key(id) references neon_auth."user"(id) on delete cascade;

create temporary table migration_after on commit drop as
  select 'stores' as kind, count(*) as n, md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) as fingerprint from public.stores t
  union all select 'items', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.items t
  union all select 'purchases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.purchases t
  union all select 'wishlist', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.wishlist_entries t
  union all select 'bar bottles', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.bar_bottles t
  union all select 'aliases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by store_id, alias_key), '')) from boozer_import.aliases t
  union all select 'closed drafts', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by id), '')) from boozer_import.drafts t where id in (select id from migration_original_closed);

do $drill$
begin
  if exists ((select * from migration_fingerprints except select * from migration_after)
             union all (select * from migration_after except select * from migration_fingerprints)) then
    raise exception 'Migration fingerprint mismatch';
  end if;
end $drill$;

select kind, n from migration_after order by kind;
