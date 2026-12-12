begin;

create table public.data_revisions (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.data_revisions enable row level security;

create policy "select own data revision" on public.data_revisions
  for select to authenticated
  using (
    owner_id = auth.uid()
    and (current_setting('request.jwt.claims', true)::jsonb ? 'client_id') is false
  );

create function public.bump_data_revision()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  owner uuid;
begin
  if tg_op = 'DELETE' then owner := old.user_id;
  else owner := new.user_id; end if;
  if not exists (select 1 from public.profiles where id = owner) then return null; end if;
  insert into public.data_revisions (owner_id, revision, updated_at)
  values (owner, 1, now())
  on conflict (owner_id) do update
    set revision = public.data_revisions.revision + 1,
        updated_at = now();
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    insert into public.data_revisions (owner_id, revision, updated_at)
    values (old.user_id, 1, now())
    on conflict (owner_id) do update
      set revision = public.data_revisions.revision + 1, updated_at = now();
  end if;
  return null;
end;
$$;

create trigger purchases_data_revision after insert or update or delete on public.purchases
  for each row execute function public.bump_data_revision();
create trigger items_data_revision after insert or update or delete on public.items
  for each row execute function public.bump_data_revision();
create trigger stores_data_revision after insert or update or delete on public.stores
  for each row execute function public.bump_data_revision();
create trigger wishlist_entries_data_revision after insert or update or delete on public.wishlist_entries
  for each row execute function public.bump_data_revision();

create function public.get_data_revision()
returns bigint language sql stable security invoker set search_path = public
begin atomic
  select coalesce((select r.revision from public.data_revisions r
    where r.owner_id = auth.uid()), 0);
end;

revoke all on public.data_revisions from public, anonymous, authenticated;
grant select on public.data_revisions to authenticated;
revoke all on function public.bump_data_revision() from public, anonymous, authenticated;
revoke all on function public.get_data_revision() from public, anonymous;
grant execute on function public.get_data_revision() to authenticated;

commit;
