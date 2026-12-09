do $safety$
declare
  source_schema text;
  source_table text;
  changed boolean;
begin
  for source_schema, source_table in
    select * from (values
      ('public','profiles'), ('public','stores'), ('public','items'), ('public','purchases'),
      ('public','wishlist_entries'), ('boozer_import','owner_binding'),
      ('boozer_import','drafts'), ('boozer_import','aliases')
    ) as tables(schema_name, table_name)
  loop
    execute format(
      'select exists ((select to_jsonb(t) from %I.%I t except all select to_jsonb(s) from pg_temp.%I s)
       union all (select to_jsonb(s) from pg_temp.%I s except all select to_jsonb(t) from %I.%I t))',
      source_schema, source_table, 'safety_' || source_table,
      'safety_' || source_table, source_schema, source_table
    ) into changed;
    if changed then raise exception 'Target changed since safety backup'; end if;
  end loop;
end $safety$;

do $refresh$
declare
  source_owner uuid;
  target_owner uuid := boozer_import.bound_owner('dev');
begin
  if (select count(*) from refresh_profiles) <> 1 then raise exception 'Source profile count mismatch'; end if;
  select id into source_owner from refresh_profiles;
  if (select count(*) from refresh_owner_binding) <> 1
     or not exists (select from refresh_owner_binding where owner_id = source_owner and environment = 'prod')
     or exists (select from refresh_stores where user_id is distinct from source_owner)
     or exists (select from refresh_items where user_id is distinct from source_owner)
     or exists (select from refresh_purchases where user_id is distinct from source_owner)
     or exists (select from refresh_wishlist_entries where user_id is distinct from source_owner)
     or exists (select from refresh_drafts where owner_id is distinct from source_owner)
     or exists (select from refresh_aliases where owner_id is distinct from source_owner) then
    raise exception 'Source ownership or environment mismatch';
  end if;

  truncate table public.stores, public.items, public.purchases, public.wishlist_entries,
    boozer_import.drafts, boozer_import.aliases;

  insert into public.stores
    select (jsonb_populate_record(null::public.stores, to_jsonb(s) || jsonb_build_object('user_id', target_owner))).*
    from refresh_stores s;
  insert into public.items
    select (jsonb_populate_record(null::public.items, to_jsonb(i) || jsonb_build_object('user_id', target_owner))).*
    from refresh_items i;
  insert into public.purchases
    select (jsonb_populate_record(null::public.purchases, to_jsonb(p) || jsonb_build_object('user_id', target_owner))).*
    from refresh_purchases p;
  insert into public.wishlist_entries
    select (jsonb_populate_record(null::public.wishlist_entries, to_jsonb(w) || jsonb_build_object('user_id', target_owner))).*
    from refresh_wishlist_entries w;
  insert into boozer_import.aliases
    select (jsonb_populate_record(null::boozer_import.aliases, to_jsonb(a) || jsonb_build_object('owner_id', target_owner))).*
    from refresh_aliases a;
  insert into boozer_import.drafts
    select (jsonb_populate_record(null::boozer_import.drafts, to_jsonb(d) ||
      jsonb_build_object('owner_id', target_owner) ||
      case when d.status = 'open' then jsonb_build_object(
        'status', 'discarded', 'payload', '{}'::jsonb, 'preview', '{}'::jsonb,
        'receipt', null, 'updated_at', now()) else '{}'::jsonb end)).*
    from refresh_drafts d;

  if boozer_import.bound_owner('dev') is distinct from target_owner
     or exists (select from boozer_import.drafts where status = 'open') then
    raise exception 'Target binding or draft safety failed';
  end if;
end $refresh$;

create temporary table refresh_expected on commit drop as
  select 'stores' as kind, count(*) as n, md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) as fingerprint from refresh_stores t
  union all select 'items', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from refresh_items t
  union all select 'purchases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from refresh_purchases t
  union all select 'wishlist', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from refresh_wishlist_entries t
  union all select 'aliases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by store_id, alias_key), '')) from refresh_aliases t
  union all select 'closed drafts', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by id), '')) from refresh_drafts t where status <> 'open';

create temporary table refresh_actual on commit drop as
  select 'stores' as kind, count(*) as n, md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) as fingerprint from public.stores t
  union all select 'items', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.items t
  union all select 'purchases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.purchases t
  union all select 'wishlist', count(*), md5(coalesce(string_agg((to_jsonb(t)-'user_id')::text, '|' order by id), '')) from public.wishlist_entries t
  union all select 'aliases', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by store_id, alias_key), '')) from boozer_import.aliases t
  union all select 'closed drafts', count(*), md5(coalesce(string_agg((to_jsonb(t)-'owner_id')::text, '|' order by id), '')) from boozer_import.drafts t
    where id in (select id from refresh_drafts where status <> 'open');

do $refresh$
begin
  if exists ((select * from refresh_expected except select * from refresh_actual)
             union all (select * from refresh_actual except select * from refresh_expected)) then
    raise exception 'Refresh fingerprint mismatch';
  end if;
end $refresh$;
