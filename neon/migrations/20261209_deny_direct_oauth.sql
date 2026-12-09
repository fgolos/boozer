-- OAuth clients must use the fixed MCP gateway, not the Data API.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['profiles', 'stores', 'items', 'purchases', 'wishlist_entries'] loop
    execute format(
      'create policy deny_direct_oauth on public.%I as restrictive for all to authenticated
       using ((current_setting(''request.jwt.claims'', true)::jsonb ? ''client_id'') is false)
       with check ((current_setting(''request.jwt.claims'', true)::jsonb ? ''client_id'') is false)',
      table_name
    );
  end loop;
end $$;
