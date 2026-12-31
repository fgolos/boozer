-- Run only against an empty Neon DEV; all synthetic fixtures are rolled back.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if exists (select 1 from public.profiles)
     or exists (select 1 from boozer_import.owner_binding) then
    raise exception 'Contract tests require an empty DEV owner binding';
  end if;
end $$;

insert into neon_auth."user" (id, name, email, "emailVerified") values
  ('11111111-1111-4111-8111-111111111111', 'Contract test owner', 'contract-one@example.invalid', true),
  ('22222222-2222-4222-8222-222222222222', 'Contract test foreign user', 'contract-two@example.invalid', true);
insert into public.profiles (id) values ('11111111-1111-4111-8111-111111111111');
insert into boozer_import.owner_binding (owner_id, environment)
values ('11111111-1111-4111-8111-111111111111', 'dev');

\ir chatgpt_import.sql
\ir maximum_enrichment.sql
\ir store_enrichment_preview.sql
\ir import_completeness.sql
\ir analytics_management.sql
\ir data_revision.sql
\ir my_bar.sql

rollback;
