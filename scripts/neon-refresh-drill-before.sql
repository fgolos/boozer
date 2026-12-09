select set_config('boozer.refresh_branch', :'refresh_branch', true);

do $refresh$
begin
  if current_setting('neon.project_id') <> 'red-flower-26241035'
     or current_setting('neon.branch_id') <> current_setting('boozer.refresh_branch')
     or current_setting('neon.branch_id') in ('br-withered-boat-bg1x1qu8', 'br-soft-water-bg6s59qi')
     or current_database() <> 'neondb' or current_user <> 'neondb_owner' then
    raise exception 'Incorrect refresh drill target';
  end if;
end $refresh$;

lock table public.profiles, public.stores, public.items, public.purchases,
  public.wishlist_entries, boozer_import.owner_binding, boozer_import.drafts,
  boozer_import.aliases, boozer_mcp.binding in access exclusive mode;

do $refresh$
begin
  if (select count(*) from public.profiles) <> 1
     or (select count(*) from boozer_import.owner_binding) <> 1
     or boozer_import.bound_owner('dev') is null
     or not exists (select from neon_auth."user" where id = boozer_import.bound_owner('dev'))
     or exists (select from boozer_mcp.binding where enabled)
     or (select rolcanlogin from pg_roles where rolname = 'boozer_mcp_gateway') is distinct from false
     or (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where (n.nspname, c.relname) in (
           ('public','profiles'), ('public','stores'), ('public','items'), ('public','purchases'),
           ('public','wishlist_entries'), ('boozer_import','owner_binding'),
           ('boozer_import','drafts'), ('boozer_import','aliases')
         ) and c.relrowsecurity) <> 8
     or has_schema_privilege('anonymous', 'boozer_import', 'usage')
     or has_schema_privilege('authenticated', 'boozer_import', 'usage') then
    raise exception 'Target owner, RLS or MCP state is unsafe';
  end if;
end $refresh$;

create temporary table refresh_profiles (like public.profiles including defaults) on commit drop;
create temporary table refresh_stores (like public.stores including defaults) on commit drop;
create temporary table refresh_items (like public.items including defaults) on commit drop;
create temporary table refresh_purchases (like public.purchases including defaults) on commit drop;
create temporary table refresh_wishlist_entries (like public.wishlist_entries including defaults) on commit drop;
create temporary table refresh_owner_binding (like boozer_import.owner_binding including defaults) on commit drop;
create temporary table refresh_drafts (like boozer_import.drafts including defaults) on commit drop;
create temporary table refresh_aliases (like boozer_import.aliases including defaults) on commit drop;
create temporary table safety_profiles (like public.profiles including defaults) on commit drop;
create temporary table safety_stores (like public.stores including defaults) on commit drop;
create temporary table safety_items (like public.items including defaults) on commit drop;
create temporary table safety_purchases (like public.purchases including defaults) on commit drop;
create temporary table safety_wishlist_entries (like public.wishlist_entries including defaults) on commit drop;
create temporary table safety_owner_binding (like boozer_import.owner_binding including defaults) on commit drop;
create temporary table safety_drafts (like boozer_import.drafts including defaults) on commit drop;
create temporary table safety_aliases (like boozer_import.aliases including defaults) on commit drop;
