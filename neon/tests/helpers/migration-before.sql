select set_config('boozer.drill_branch', :'drill_branch', true);
select set_config('boozer.drill_owner', :'drill_owner', true);

do $drill$
begin
  if current_setting('neon.project_id') <> 'red-flower-26241035'
     or current_setting('neon.branch_id') <> current_setting('boozer.drill_branch')
     or current_setting('neon.branch_id') in ('br-withered-boat-bg1x1qu8', 'br-soft-water-bg6s59qi')
     or current_database() <> 'boozer_migration_drill'
     or current_user <> 'neondb_owner' then
    raise exception 'Incorrect migration drill target';
  end if;
end $drill$;

lock table public.profiles, public.stores, public.items, public.purchases,
  public.wishlist_entries, public.bar_bottles, boozer_import.owner_binding, boozer_import.drafts,
  boozer_import.aliases, boozer_mcp.binding in access exclusive mode;

do $drill$
begin
  if exists (select from public.profiles) or exists (select from public.stores)
     or exists (select from public.items) or exists (select from public.purchases)
     or exists (select from public.wishlist_entries)
     or exists (select from public.bar_bottles)
     or exists (select from boozer_import.owner_binding)
     or exists (select from boozer_import.drafts) or exists (select from boozer_import.aliases)
     or exists (select from boozer_mcp.binding)
     or (select rolcanlogin from pg_roles where rolname = 'boozer_mcp_gateway') is distinct from false
     or (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where (n.nspname, c.relname) in (
           ('public','profiles'), ('public','stores'), ('public','items'), ('public','purchases'),
           ('public','wishlist_entries'), ('public','bar_bottles'), ('boozer_import','owner_binding'),
           ('boozer_import','drafts'), ('boozer_import','aliases')
         ) and c.relrowsecurity) <> 9
     or has_schema_privilege('anonymous', 'boozer_import', 'usage')
     or has_schema_privilege('authenticated', 'boozer_import', 'usage')
     or not exists (select from neon_auth."user" where id = current_setting('boozer.drill_owner')::uuid) then
    raise exception 'Drill target must be empty with a valid Auth identity, RLS and disabled MCP';
  end if;
end $drill$;

alter table public.profiles drop constraint profiles_id_fkey;
