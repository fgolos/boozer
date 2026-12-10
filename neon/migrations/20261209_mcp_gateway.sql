-- Install only after creating the unprivileged boozer_mcp_gateway login role.
-- The binding is deliberately empty and disabled until a client is verified.
begin;

create schema boozer_mcp;
revoke all on schema boozer_mcp from public, anonymous, authenticated;

create table boozer_mcp.binding (
  singleton boolean primary key default true check (singleton),
  environment text not null check (environment in ('dev', 'prod')),
  owner_id uuid not null references public.profiles(id),
  client_id text not null,
  resource text not null,
  enabled boolean not null default false
);
revoke all on boozer_mcp.binding from public, anonymous, authenticated, boozer_mcp_gateway;

create function boozer_mcp.call(
  p_environment text, p_owner uuid, p_client text, p_session uuid, p_resource text,
  p_tool text, p_args jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare b boozer_mcp.binding%rowtype; allowed text[];
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  if b.owner_id is null or b.environment is distinct from p_environment
     or b.owner_id is distinct from p_owner or b.client_id is distinct from p_client
     or b.resource is distinct from p_resource
     or boozer_import.bound_owner(p_environment) is distinct from p_owner
     or not exists (
       select 1 from neon_auth.session s
       join neon_auth."user" u on u.id = s."userId"
       join neon_auth."oauthClient" c on c."clientId" = p_client
       join neon_auth."oauthConsent" consent on consent."clientId" = c."clientId" and consent."userId" = u.id
       where s.id = p_session and s."userId" = p_owner and s."expiresAt" > now()
         and not coalesce(u.banned, false) and not coalesce(c.disabled, false)
         and consent.scopes ? 'openid' and consent.resources ? p_resource
     )
  then raise exception 'MCP authorization denied' using errcode = '42501'; end if;

  if jsonb_typeof(p_args) is distinct from 'object' or octet_length(p_args::text) > 300000 then
    raise exception 'Invalid MCP arguments';
  end if;
  allowed := case p_tool
    when 'check_access' then array[]::text[]
    when 'get_import_context' then array['query']
    when 'query_purchases' then array['filters','group_by','order','limit','offset','snapshot']
    when 'get_management_record' then array['kind','id']
    when 'list_import_drafts' then array[]::text[]
    when 'get_import_draft' then array['id']
    when 'prepare_import' then array['payload','id','expected_revision']
    when 'discard_import' then array['id','expected_revision']
    when 'commit_import' then array['id','revision','approval_hash']
    else null end;
  if allowed is null or exists(select 1 from jsonb_object_keys(p_args) k where not(k = any(allowed))) then
    raise exception 'Unknown MCP tool or argument';
  end if;
  case p_tool
    when 'check_access' then return jsonb_build_object('authorized', true, 'environment', p_environment);
    when 'get_import_context' then return boozer_import.get_import_context(p_environment, p_args->>'query');
    when 'query_purchases' then return boozer_import.query_purchases(p_environment, coalesce(p_args->'filters','{}'::jsonb),
      array(select jsonb_array_elements_text(coalesce(p_args->'group_by','[]'::jsonb))),
      coalesce(p_args->>'order','default'), coalesce((p_args->>'limit')::int,100),
      coalesce((p_args->>'offset')::int,0), p_args->>'snapshot');
    when 'get_management_record' then return boozer_import.get_management_record(p_environment, p_args->>'kind', (p_args->>'id')::uuid);
    when 'list_import_drafts' then return boozer_import.list_import_drafts(p_environment);
    when 'get_import_draft' then return boozer_import.get_import_draft(p_environment, (p_args->>'id')::uuid);
    when 'prepare_import' then
      if (p_args->>'id' is null) <> (p_args->>'expected_revision' is null) then
        raise exception 'A revision requires both id and expected_revision';
      end if;
      return boozer_import.prepare_import(p_environment, p_args->'payload', (p_args->>'id')::uuid, (p_args->>'expected_revision')::int);
    when 'discard_import' then return boozer_import.discard_import(p_environment, (p_args->>'id')::uuid, (p_args->>'expected_revision')::int);
    when 'commit_import' then return boozer_import.commit_import(p_environment, (p_args->>'id')::uuid, (p_args->>'revision')::int, p_args->>'approval_hash');
    else raise exception 'Unknown MCP tool';
  end case;
end $$;
revoke all on function boozer_mcp.call(text,uuid,text,uuid,text,text,jsonb) from public, anonymous, authenticated;
grant usage on schema boozer_mcp to boozer_mcp_gateway;
grant execute on function boozer_mcp.call(text,uuid,text,uuid,text,text,jsonb) to boozer_mcp_gateway;
commit;
