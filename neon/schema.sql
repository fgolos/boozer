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

-- Keep this definition in sync with the upgrade in 20261231_my_bar.sql.
create table public.bar_bottles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- No cascade: an Item still referenced by bottles cannot be deleted.
  item_id uuid not null references public.items(id),
  purchase_id uuid references public.purchases(id) on delete set null,
  volume_ml integer check (volume_ml > 0),
  status text not null default 'sealed' check (status in ('sealed', 'open', 'low', 'finished', 'removed')),
  source text not null check (source in ('purchase', 'gift', 'initial')),
  opened_at date,
  finished_at date,
  notes text check (notes is null or (length(notes) <= 4000 and btrim(notes) <> '')),
  removal_note text check (removal_note is null or (length(removal_note) <= 1000 and btrim(removal_note) <> '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bar_bottles_opened_check check (opened_at is null or status <> 'sealed'),
  constraint bar_bottles_finished_check check (finished_at is null or (status = 'finished' and (opened_at is null or finished_at >= opened_at))),
  constraint bar_bottles_removal_check check (removal_note is null or status = 'removed'),
  constraint bar_bottles_gift_check check (source <> 'gift' or purchase_id is null)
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
alter table public.bar_bottles enable row level security;

create policy "select own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "own stores" on public.stores for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own items" on public.items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own purchases" on public.purchases for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own wishlist" on public.wishlist_entries for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.profiles, public.stores, public.items, public.purchases, public.wishlist_entries from public, anonymous;
-- Grant access only once the My Bar migration installs the link checks and OAuth restriction.
revoke all on public.bar_bottles from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.stores, public.items, public.purchases, public.wishlist_entries to authenticated;
revoke all on function public.search_item_categories(text, integer) from public;
grant execute on function public.search_item_categories(text, integer) to authenticated;

commit;
