-- Neon baseline. Provision a verified owner profile separately after sign-in.
begin;

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references neon_auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  geo_lat double precision,
  geo_lng double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  category text not null check (btrim(category) <> ''),
  manufacturer_url text constraint items_manufacturer_url_check check (manufacturer_url is null or (length(manufacturer_url)<=2000 and manufacturer_url ~* '^https?://[a-z0-9][a-z0-9.-]*(:[0-9]+)?/[^[:space:]]+$')),
  diffords_url text constraint items_diffords_url_check check (diffords_url is null or (length(diffords_url)<=2000 and diffords_url ~* '^https://(www[.])?diffordsguide[.]com/beer-wine-spirits/[0-9]+/[^[:space:]]+$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete restrict,
  legacy_name text,
  purchased_at date not null default current_date,
  quantity integer not null default 1,
  unit_volume_ml integer,
  unit_price_eur numeric(12,2) not null,
  fx_currency text,
  fx_unit_price numeric(12,2),
  product_url text,
  notes text,
  photo_urls text[],
  item_id uuid not null references public.items(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wishlist_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger stores_updated_at before update on public.stores for each row execute function public.set_updated_at();
create trigger items_updated_at before update on public.items for each row execute function public.set_updated_at();
create trigger purchases_updated_at before update on public.purchases for each row execute function public.set_updated_at();
create trigger wishlist_updated_at before update on public.wishlist_entries for each row execute function public.set_updated_at();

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

create function public.update_purchase_atomic(
  p_id uuid, p_updates jsonb, p_expected_updated_at timestamptz default null
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  purchase public.purchases%rowtype;
  v_store_id uuid;
  v_item_id uuid;
  store_name text := p_updates->>'new_store_name';
  item_name text := p_updates->>'new_item_name';
  item_category text := btrim(p_updates->>'new_item_category');
  result jsonb;
begin
  if jsonb_typeof(p_updates) is distinct from 'object' then
    raise exception 'Purchase updates must be an object';
  end if;

  select * into purchase from public.purchases where id = p_id for update;
  if not found or (p_expected_updated_at is not null and purchase.updated_at <> p_expected_updated_at) then
    return null;
  end if;

  v_store_id := case when p_updates ? 'store_id'
    then (p_updates->>'store_id')::uuid
    when coalesce(store_name, '') <> '' then null else purchase.store_id end;
  v_item_id := case when p_updates ? 'item_id'
    then (p_updates->>'item_id')::uuid
    when coalesce(item_name, '') <> '' then null else purchase.item_id end;

  if coalesce(store_name, '') <> '' and v_store_id is null then
    insert into public.stores(user_id, name, geo_lat, geo_lng)
    values (purchase.user_id, store_name, (p_updates->>'new_store_geo_lat')::double precision,
      (p_updates->>'new_store_geo_lng')::double precision) returning id into v_store_id;
  end if;
  if coalesce(item_name, '') <> '' and v_item_id is null then
    if coalesce(item_category, '') = '' then
      raise exception 'Category is required for new items.';
    end if;
    insert into public.items(user_id, name, category)
    values (purchase.user_id, item_name, item_category) returning id into v_item_id;
  end if;

  if not exists (select 1 from public.stores s where s.id = v_store_id and s.user_id = purchase.user_id) then
    raise exception 'Store not found.';
  end if;
  if not exists (select 1 from public.items i where i.id = v_item_id and i.user_id = purchase.user_id) then
    raise exception 'Item not found.';
  end if;

  update public.purchases p set
    store_id = v_store_id,
    item_id = v_item_id,
    legacy_name = case when p_updates ? 'legacy_name' then p_updates->>'legacy_name' else p.legacy_name end,
    purchased_at = case when p_updates ? 'purchased_at' then (p_updates->>'purchased_at')::date else p.purchased_at end,
    quantity = case when p_updates ? 'quantity' then (p_updates->>'quantity')::integer else p.quantity end,
    unit_volume_ml = case when p_updates ? 'unit_volume_ml' then (p_updates->>'unit_volume_ml')::integer else p.unit_volume_ml end,
    unit_price_eur = case when p_updates ? 'unit_price_eur' then (p_updates->>'unit_price_eur')::numeric else p.unit_price_eur end,
    fx_currency = case when p_updates ? 'fx_currency' then p_updates->>'fx_currency' else p.fx_currency end,
    fx_unit_price = case when p_updates ? 'fx_unit_price' then (p_updates->>'fx_unit_price')::numeric else p.fx_unit_price end,
    product_url = case when p_updates ? 'product_url' then p_updates->>'product_url' else p.product_url end,
    notes = case when p_updates ? 'notes' then p_updates->>'notes' else p.notes end
  where p.id = p_id
  returning p.* into purchase;

  select to_jsonb(purchase) || jsonb_build_object('store', to_jsonb(s), 'item', to_jsonb(i))
    into result from public.stores s, public.items i where s.id = purchase.store_id and i.id = purchase.item_id;
  return result;
end;
$$;


create index purchases_item_id_idx on public.purchases(item_id);
create index purchases_store_id_idx on public.purchases(store_id);
create index purchases_user_purchased_at_idx on public.purchases(user_id, purchased_at desc);
create index stores_user_name_idx on public.stores(user_id, name);
create index items_user_name_idx on public.items(user_id, name);

-- Parse auth.uid() at definition time; Data API roles cannot access the auth schema directly.
create function public.search_item_categories(p_query text, p_limit integer default 10)
returns table(category text)
language sql stable security invoker set search_path = public
begin atomic
  with normalized as (
    select btrim(i.category) as category_trimmed,
      lower(btrim(i.category)) as norm_category,
      position(lower(btrim(p_query)) in lower(btrim(i.category))) as match_pos
    from public.items i
    where i.user_id = auth.uid()
      and btrim(i.category) <> ''
      and btrim(p_query) <> ''
      and lower(btrim(i.category)) like '%' || lower(btrim(p_query)) || '%'
  ),
  dedup as (
    select min(category_trimmed) as category, norm_category,
      min(match_pos) as best_match_pos,
      min(case when norm_category like lower(btrim(p_query)) || '%' then 0 else 1 end) as prefix_rank
    from normalized group by norm_category
  )
  select d.category from dedup d
  order by d.prefix_rank, d.best_match_pos, lower(d.category)
  limit greatest(coalesce(p_limit, 1), 1);
end;

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.items enable row level security;
alter table public.purchases enable row level security;
alter table public.wishlist_entries enable row level security;

create policy "select own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "own stores" on public.stores for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own items" on public.items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own purchases" on public.purchases for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own wishlist" on public.wishlist_entries for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.profiles, public.stores, public.items, public.purchases, public.wishlist_entries from public, anonymous;
revoke all on public.data_revisions from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.stores, public.items, public.purchases, public.wishlist_entries to authenticated;
grant select on public.data_revisions to authenticated;
revoke all on function public.search_item_categories(text, integer) from public;
grant execute on function public.search_item_categories(text, integer) to authenticated;
revoke all on function public.bump_data_revision() from public, anonymous, authenticated;
revoke all on function public.get_data_revision() from public, anonymous;
grant execute on function public.get_data_revision() to authenticated;

revoke all on function public.update_purchase_atomic(uuid, jsonb, timestamptz) from public, anonymous;
grant execute on function public.update_purchase_atomic(uuid, jsonb, timestamptz) to authenticated;

commit;
