select set_config('boozer.refresh_branch', :'refresh_branch', true);
\if :{?allow_live_dev}
\else
\set allow_live_dev false
\endif
\if :{?allow_live_prod}
\else
\set allow_live_prod false
\endif
\if :{?target_environment}
\else
\set target_environment dev
\endif
select set_config('boozer.allow_live_dev', :'allow_live_dev', true);
select set_config('boozer.allow_live_prod', :'allow_live_prod', true);
select set_config('boozer.target_environment', :'target_environment', true);

do $refresh$
declare
  target_branch text := current_setting('neon.branch_id');
  target_environment text := current_setting('boozer.target_environment');
  allow_live_dev text := current_setting('boozer.allow_live_dev');
  allow_live_prod text := current_setting('boozer.allow_live_prod');
begin
  if current_setting('neon.project_id') is distinct from 'red-flower-26241035'
     or target_branch is distinct from current_setting('boozer.refresh_branch')
     or (target_branch = 'br-withered-boat-bg1x1qu8'
         and (target_environment <> 'prod' or allow_live_prod <> 'true' or allow_live_dev <> 'false'))
     or (target_branch = 'br-soft-water-bg6s59qi'
         and (target_environment <> 'dev' or allow_live_dev <> 'true' or allow_live_prod <> 'false'))
     or (target_branch not in ('br-withered-boat-bg1x1qu8','br-soft-water-bg6s59qi')
         and (target_environment not in ('dev','prod') or allow_live_dev <> 'false' or allow_live_prod <> 'false'))
     or current_database() <> 'neondb' or current_user <> 'neondb_owner' then
    raise exception 'Incorrect refresh drill target';
  end if;
end $refresh$;

lock table public.profiles, public.stores, public.items, public.purchases,
  public.wishlist_entries, public.bar_bottles, boozer_import.owner_binding, boozer_import.drafts,
  boozer_import.aliases, boozer_mcp.binding in access exclusive mode;

do $refresh$
begin
  if current_setting('boozer.target_environment') = 'prod' then
    if (select count(*) from public.profiles) <> 0
       or (select count(*) from boozer_import.owner_binding) <> 0
       or exists (select from public.stores)
       or exists (select from public.items)
       or exists (select from public.purchases)
       or exists (select from public.wishlist_entries)
       or exists (select from public.bar_bottles)
       or exists (select from boozer_import.drafts)
       or exists (select from boozer_import.aliases)
       or exists (select from boozer_mcp.binding)
       or (select count(*) from neon_auth."user") <> 1
       or (select count(*) from neon_auth."user" where not coalesce(banned, false)) <> 1 then
      raise exception 'Production target must be empty with exactly one active Auth identity';
    end if;
  elsif current_setting('boozer.target_environment') = 'dev' then
    if (select count(*) from public.profiles) <> 1
       or (select count(*) from boozer_import.owner_binding) <> 1
       or boozer_import.bound_owner('dev') is null
       or not exists (select from neon_auth."user" where id = boozer_import.bound_owner('dev')) then
      raise exception 'DEV target owner binding is missing or ambiguous';
    end if;
  else
    raise exception 'Invalid target environment';
  end if;

  if exists (select from boozer_mcp.binding where enabled)
     or (select rolcanlogin from pg_roles where rolname = 'boozer_mcp_gateway') is distinct from false
     or (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where (n.nspname, c.relname) in (
           ('public','profiles'), ('public','stores'), ('public','items'), ('public','purchases'),
           ('public','wishlist_entries'), ('public','bar_bottles'), ('boozer_import','owner_binding'),
           ('boozer_import','drafts'), ('boozer_import','aliases')
         ) and c.relrowsecurity) <> 9
     or has_schema_privilege('anonymous', 'boozer_import', 'usage')
     or has_schema_privilege('authenticated', 'boozer_import', 'usage') then
    raise exception 'Target RLS or MCP state is unsafe';
  end if;
end $refresh$;

create temporary table refresh_profiles (like public.profiles including defaults) on commit drop;
create temporary table refresh_stores (like public.stores including defaults) on commit drop;
create temporary table refresh_items (like public.items including defaults) on commit drop;
create temporary table refresh_purchases (like public.purchases including defaults) on commit drop;
create temporary table refresh_wishlist_entries (like public.wishlist_entries including defaults) on commit drop;
create temporary table refresh_bar_bottles (like public.bar_bottles including defaults) on commit drop;
create temporary table refresh_owner_binding (like boozer_import.owner_binding including defaults) on commit drop;
create temporary table refresh_drafts (like boozer_import.drafts including defaults) on commit drop;
create temporary table refresh_aliases (like boozer_import.aliases including defaults) on commit drop;
create temporary table safety_profiles (like public.profiles including defaults) on commit drop;
create temporary table safety_stores (like public.stores including defaults) on commit drop;
create temporary table safety_items (like public.items including defaults) on commit drop;
create temporary table safety_purchases (like public.purchases including defaults) on commit drop;
create temporary table safety_wishlist_entries (like public.wishlist_entries including defaults) on commit drop;
create temporary table safety_bar_bottles (like public.bar_bottles including defaults) on commit drop;
create temporary table safety_owner_binding (like boozer_import.owner_binding including defaults) on commit drop;
create temporary table safety_drafts (like boozer_import.drafts including defaults) on commit drop;
create temporary table safety_aliases (like boozer_import.aliases including defaults) on commit drop;
