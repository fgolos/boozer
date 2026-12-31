select set_config('boozer.restore_branch', :'restore_branch', true);
\if :{?allow_live_dev}
\else
\set allow_live_dev false
\endif
select set_config('boozer.allow_live_dev', :'allow_live_dev', true);

do $restore$
begin
  if current_setting('neon.project_id') <> 'red-flower-26241035'
     or current_setting('neon.branch_id') <> current_setting('boozer.restore_branch')
     or current_setting('neon.branch_id') = 'br-withered-boat-bg1x1qu8'
     or (current_setting('neon.branch_id') = 'br-soft-water-bg6s59qi'
         and current_setting('boozer.allow_live_dev') <> 'true')
     or current_database() <> 'neondb' or current_user <> 'neondb_owner' then
    raise exception 'Incorrect restore drill target';
  end if;
end $restore$;

lock table public.profiles, public.stores, public.items, public.purchases,
  public.wishlist_entries, public.bar_bottles, boozer_import.owner_binding, boozer_import.drafts,
  boozer_import.aliases, boozer_mcp.binding in access exclusive mode;

do $restore$
begin
  if (select count(*) from public.profiles) <> 1
     or (select count(*) from boozer_import.owner_binding) <> 1
     or boozer_import.bound_owner('dev') is null
     or exists (select from boozer_mcp.binding where enabled)
     or (select rolcanlogin from pg_roles where rolname = 'boozer_mcp_gateway') is distinct from false
     or (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where (n.nspname, c.relname) in (
           ('public','profiles'), ('public','stores'), ('public','items'), ('public','purchases'),
           ('public','wishlist_entries'), ('public','bar_bottles'), ('boozer_import','owner_binding'),
           ('boozer_import','drafts'), ('boozer_import','aliases')
         ) and c.relrowsecurity) <> 9
     or has_schema_privilege('anonymous', 'boozer_import', 'usage')
     or has_schema_privilege('authenticated', 'boozer_import', 'usage') then
    raise exception 'Target owner, RLS or MCP state is unsafe';
  end if;
end $restore$;

create temporary table restore_profiles (like public.profiles including defaults) on commit drop;
create temporary table restore_binding (like boozer_import.owner_binding including defaults) on commit drop;
truncate table public.stores, public.items, public.purchases, public.wishlist_entries,
  public.bar_bottles, boozer_import.drafts, boozer_import.aliases;
