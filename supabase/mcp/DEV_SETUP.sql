-- REVIEW CANDIDATE ONLY. Not an automatically applied migration.
-- Issue #18: apply in separately verified boozer-dev after review and tests.
-- Existing private import RPCs require current_user=postgres. The only new exposed
-- SECURITY DEFINER RPC uses fixed dispatch and rechecks the verified OAuth identity.
begin;
do $$
begin
  if (select count(*) from boozer_import.owner_binding where singleton and environment='dev') <> 1
     or (select count(*) from public.profiles) <> 1 then
    raise exception 'MCP prototype requires the verified single-owner DEV binding';
  end if;
end $$;

create schema boozer_mcp;
revoke all on schema boozer_mcp from public, anon, authenticated, service_role;
create table boozer_mcp.binding (
  singleton boolean primary key default true check(singleton),
  client_id uuid not null,
  resource text not null check(resource='https://frkiqzufgtcmruycajkp.supabase.co/functions/v1/boozer-mcp'),
  redirect_uri text not null check(redirect_uri ~ '^https://chatgpt[.]com/connector(_platform_oauth_redirect|/oauth/[A-Za-z0-9_-]+)
);
alter table boozer_mcp.binding enable row level security;
revoke all on boozer_mcp.binding from public, anon, authenticated, service_role;
-- Do not populate binding here: explicit verified registration/activation only.

-- OAuth bearer tokens must not inherit the direct CRUD permissions of normal PWA
-- sessions. Restrictive policies compose with existing permissive policies.
do $$
declare t text;
begin
  foreach t in array array['profiles','stores','items','purchases','wishlist_entries'] loop
    execute format('create policy boozer_deny_direct_oauth on public.%I as restrictive for all to authenticated using ((select auth.jwt()->>''client_id'') is null) with check ((select auth.jwt()->>''client_id'') is null)',t);
  end loop;
end $$;
create policy boozer_deny_direct_oauth on storage.objects as restrictive for all to authenticated
  using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

-- Only the Auth server can invoke this token hook. Do not enable it until the
-- existing hook configuration is audited; do not overwrite an existing hook.
create function public.boozer_mcp_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare c jsonb := event->'claims'; b boozer_mcp.binding%rowtype; owner_id uuid;
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  select o.owner_id into owner_id from boozer_import.owner_binding o where singleton and environment='dev';
  if b.client_id is not null
     and coalesce(event->>'client_id', c->>'client_id')=b.client_id::text
     and event->>'user_id'=owner_id::text
     and c->>'sub'=owner_id::text then
    c:=jsonb_set(c,'{aud}',to_jsonb(b.resource),true);
    c:=jsonb_set(c,'{client_id}',to_jsonb(b.client_id::text),true);
    c:=jsonb_set(c,'{boozer_mcp_access}','"read_write"'::jsonb,true);
    return jsonb_set(event,'{claims}',c,true);
  end if;
  return event;
end $$;
alter function public.boozer_mcp_token_hook(jsonb) owner to postgres;
revoke all on function public.boozer_mcp_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.boozer_mcp_token_hook(jsonb) to supabase_auth_admin;

create function public.boozer_mcp_call(p_tool text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b boozer_mcp.binding%rowtype; c jsonb:=auth.jwt(); o uuid; allowed text[];
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  o:=boozer_import.bound_owner('dev');
  if b.client_id is null or auth.uid() is distinct from o
     or c->>'iss' is distinct from 'https://frkiqzufgtcmruycajkp.supabase.co/auth/v1'
     or c->>'aud' is distinct from b.resource
     or c->>'client_id' is distinct from b.client_id::text
     or c->>'role' is distinct from 'authenticated'
     or c->>'is_anonymous' is distinct from 'false'
     or c->>'boozer_mcp_access' is distinct from 'read_write'
     or coalesce((c->>'exp')::numeric,0)<=extract(epoch from now())
     or coalesce((c->>'nbf')::numeric,0)>extract(epoch from now())
     or not exists(select 1 from auth.sessions s where s.id::text=c->>'session_id' and s.user_id=o and s.oauth_client_id=b.client_id and (s.not_after is null or s.not_after>now()))
  then raise exception 'MCP authorization denied' using errcode='42501'; end if;
  if jsonb_typeof(p_args) is distinct from 'object' or octet_length(p_args::text)>300000 then
    raise exception 'Invalid MCP arguments';
  end if;
  allowed:=case p_tool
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
  if allowed is null or exists(select 1 from jsonb_object_keys(p_args) k where not(k=any(allowed))) then
    raise exception 'Unknown MCP tool or argument';
  end if;
  case p_tool
    when 'check_access' then return jsonb_build_object('authorized',true,'environment','dev');
    when 'get_import_context' then
      return boozer_import.get_import_context('dev',p_args->>'query');
    when 'query_purchases' then
      return boozer_import.query_purchases('dev',coalesce(p_args->'filters','{}'::jsonb),
        array(select jsonb_array_elements_text(coalesce(p_args->'group_by','[]'::jsonb))),
        coalesce(p_args->>'order','default'),coalesce((p_args->>'limit')::int,100),
        coalesce((p_args->>'offset')::int,0),p_args->>'snapshot');
    when 'get_management_record' then
      return boozer_import.get_management_record('dev',p_args->>'kind',(p_args->>'id')::uuid);
    when 'list_import_drafts' then
      return boozer_import.list_import_drafts('dev');
    when 'get_import_draft' then
      return boozer_import.get_import_draft('dev',(p_args->>'id')::uuid);
    when 'prepare_import' then
      if (p_args->>'id' is null)<>(p_args->>'expected_revision' is null) then
        raise exception 'A revision requires both id and expected_revision';
      end if;
      return boozer_import.prepare_import('dev',p_args->'payload',(p_args->>'id')::uuid,(p_args->>'expected_revision')::int);
    when 'discard_import' then
      return boozer_import.discard_import('dev',(p_args->>'id')::uuid,(p_args->>'expected_revision')::int);
    when 'commit_import' then
      return boozer_import.commit_import('dev',(p_args->>'id')::uuid,(p_args->>'revision')::int,p_args->>'approval_hash');
    else raise exception 'Unknown MCP tool';
  end case;
end $$;
alter function public.boozer_mcp_call(text,jsonb) owner to postgres;
revoke all on function public.boozer_mcp_call(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.boozer_mcp_call(text,jsonb) to authenticated;
commit;
),
  enabled boolean not null default false
);
alter table boozer_mcp.binding enable row level security;
revoke all on boozer_mcp.binding from public, anon, authenticated, service_role;
-- Do not populate binding here: explicit verified registration/activation only.

-- OAuth bearer tokens must not inherit the direct CRUD permissions of normal PWA
-- sessions. Restrictive policies compose with existing permissive policies.
do $$
declare t text;
begin
  foreach t in array array['profiles','stores','items','purchases','wishlist_entries'] loop
    execute format('create policy boozer_deny_direct_oauth on public.%I as restrictive for all to authenticated using ((select auth.jwt()->>''client_id'') is null) with check ((select auth.jwt()->>''client_id'') is null)',t);
  end loop;
end $$;
create policy boozer_deny_direct_oauth on storage.objects as restrictive for all to authenticated
  using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

-- Only the Auth server can invoke this token hook. Do not enable it until the
-- existing hook configuration is audited; do not overwrite an existing hook.
create function public.boozer_mcp_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare c jsonb := event->'claims'; b boozer_mcp.binding%rowtype; owner_id uuid;
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  select o.owner_id into owner_id from boozer_import.owner_binding o where singleton and environment='dev';
  if b.client_id is not null
     and coalesce(event->>'client_id', c->>'client_id')=b.client_id::text
     and event->>'user_id'=owner_id::text
     and c->>'sub'=owner_id::text then
    c:=jsonb_set(c,'{aud}',to_jsonb(b.resource),true);
    c:=jsonb_set(c,'{client_id}',to_jsonb(b.client_id::text),true);
    c:=jsonb_set(c,'{boozer_mcp_access}','"read_write"'::jsonb,true);
    return jsonb_set(event,'{claims}',c,true);
  end if;
  return event;
end $$;
alter function public.boozer_mcp_token_hook(jsonb) owner to postgres;
revoke all on function public.boozer_mcp_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.boozer_mcp_token_hook(jsonb) to supabase_auth_admin;

create function public.boozer_mcp_call(p_tool text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b boozer_mcp.binding%rowtype; c jsonb:=auth.jwt(); o uuid; allowed text[];
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  o:=boozer_import.bound_owner('dev');
  if b.client_id is null or auth.uid() is distinct from o
     or c->>'iss' is distinct from 'https://frkiqzufgtcmruycajkp.supabase.co/auth/v1'
     or c->>'aud' is distinct from b.resource
     or c->>'client_id' is distinct from b.client_id::text
     or c->>'role' is distinct from 'authenticated'
     or c->>'is_anonymous' is distinct from 'false'
     or c->>'boozer_mcp_access' is distinct from 'read_write'
     or coalesce((c->>'exp')::numeric,0)<=extract(epoch from now())
     or coalesce((c->>'nbf')::numeric,0)>extract(epoch from now())
     or not exists(select 1 from auth.sessions s where s.id::text=c->>'session_id' and s.user_id=o and (s.not_after is null or s.not_after>now()))
  then raise exception 'MCP authorization denied' using errcode='42501'; end if;
  if jsonb_typeof(p_args) is distinct from 'object' or octet_length(p_args::text)>300000 then
    raise exception 'Invalid MCP arguments';
  end if;
  allowed:=case p_tool
    when 'get_import_context' then array['query']
    when 'query_purchases' then array['filters','group_by','order','limit','offset','snapshot']
    when 'get_management_record' then array['kind','id']
    when 'list_import_drafts' then array[]::text[]
    when 'get_import_draft' then array['id']
    when 'prepare_import' then array['payload','id','expected_revision']
    when 'discard_import' then array['id','expected_revision']
    when 'commit_import' then array['id','revision','approval_hash']
    else null end;
  if allowed is null or exists(select 1 from jsonb_object_keys(p_args) k where not(k=any(allowed))) then
    raise exception 'Unknown MCP tool or argument';
  end if;
  case p_tool
    when 'get_import_context' then
      return boozer_import.get_import_context('dev',p_args->>'query');
    when 'query_purchases' then
      return boozer_import.query_purchases('dev',coalesce(p_args->'filters','{}'::jsonb),
        array(select jsonb_array_elements_text(coalesce(p_args->'group_by','[]'::jsonb))),
        coalesce(p_args->>'order','default'),coalesce((p_args->>'limit')::int,100),
        coalesce((p_args->>'offset')::int,0),p_args->>'snapshot');
    when 'get_management_record' then
      return boozer_import.get_management_record('dev',p_args->>'kind',(p_args->>'id')::uuid);
    when 'list_import_drafts' then
      return boozer_import.list_import_drafts('dev');
    when 'get_import_draft' then
      return boozer_import.get_import_draft('dev',(p_args->>'id')::uuid);
    when 'prepare_import' then
      if (p_args->>'id' is null)<>(p_args->>'expected_revision' is null) then
        raise exception 'A revision requires both id and expected_revision';
      end if;
      return boozer_import.prepare_import('dev',p_args->'payload',(p_args->>'id')::uuid,(p_args->>'expected_revision')::int);
    when 'discard_import' then
      return boozer_import.discard_import('dev',(p_args->>'id')::uuid,(p_args->>'expected_revision')::int);
    when 'commit_import' then
      return boozer_import.commit_import('dev',(p_args->>'id')::uuid,(p_args->>'revision')::int,p_args->>'approval_hash');
    else raise exception 'Unknown MCP tool';
  end case;
end $$;
alter function public.boozer_mcp_call(text,jsonb) owner to postgres;
revoke all on function public.boozer_mcp_call(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.boozer_mcp_call(text,jsonb) to authenticated;

-- Gate the consent UI on the real OAuth request before calling the Auth API.
-- Do not disclose authorization codes, state, PKCE verifier or user records.
create function public.boozer_mcp_consent_check(p_authorization_id text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $
declare b boozer_mcp.binding%rowtype; a auth.oauth_authorizations%rowtype; o uuid; c jsonb:=auth.jwt();
begin
  o:=boozer_import.bound_owner('dev');
  if auth.uid() is distinct from o or c->>'role' is distinct from 'authenticated'
     or c->>'client_id' is not null or c->>'is_anonymous' is distinct from 'false'
     or c->>'iss' is distinct from 'https://frkiqzufgtcmruycajkp.supabase.co/auth/v1'
     or c->>'aud' is distinct from 'authenticated' then
    raise exception 'MCP consent denied' using errcode='42501';
  end if;
  select * into b from boozer_mcp.binding where singleton and enabled;
  select * into a from auth.oauth_authorizations where authorization_id=p_authorization_id and expires_at>now();
  if b.client_id is null or a.client_id is distinct from b.client_id
     or a.resource is distinct from b.resource or a.redirect_uri is distinct from b.redirect_uri
     or (a.user_id is not null and a.user_id is distinct from o)
     or not exists(select 1 from auth.oauth_clients cl where cl.id=b.client_id and cl.deleted_at is null
                   and cl.client_type::text='public' and cl.token_endpoint_auth_method='none')
     or lower(a.code_challenge_method::text) is distinct from 's256'
  then raise exception 'MCP consent denied' using errcode='42501'; end if;
  return jsonb_build_object('client_id',b.client_id,'redirect_uri',b.redirect_uri,'resource',b.resource,'scope',a.scope);
end $;
alter function public.boozer_mcp_consent_check(text) owner to postgres;
revoke all on function public.boozer_mcp_consent_check(text) from public, anon, authenticated, service_role;
grant execute on function public.boozer_mcp_consent_check(text) to authenticated;
commit;
