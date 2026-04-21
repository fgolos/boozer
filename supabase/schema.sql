-- Boozer v1.1 — Database Schema

create extension if not exists pgcrypto;

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.stores (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  name        text not null,
  geo_lat     double precision,
  geo_lng     double precision,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.items (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  name              text not null,
  default_volume_ml integer,
  category          text not null check (btrim(category) <> ''),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.purchases (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  store_id        uuid not null references public.stores(id) on delete restrict,
  legacy_name     text,
  purchased_at    date not null default current_date,
  quantity        integer not null default 1,
  unit_volume_ml  integer,
  unit_price_eur  numeric(12,2) not null,
  fx_currency     text,
  fx_unit_price   numeric(12,2),
  product_url     text,
  notes           text,
  photo_urls      text[],
  item_id         uuid not null references public.items(id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.wishlist_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text        text not null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create index purchases_item_id_idx on public.purchases(item_id);
create index purchases_store_id_idx on public.purchases(store_id);
create index purchases_user_purchased_at_idx on public.purchases(user_id, purchased_at desc);
create index stores_user_name_idx on public.stores(user_id, name);
create index items_user_name_idx on public.items(user_id, name);

create trigger stores_updated_at before update on public.stores for each row execute function public.set_updated_at();
create trigger items_updated_at before update on public.items for each row execute function public.set_updated_at();
create trigger purchases_updated_at before update on public.purchases for each row execute function public.set_updated_at();
create trigger wishlist_updated_at before update on public.wishlist_entries for each row execute function public.set_updated_at();
