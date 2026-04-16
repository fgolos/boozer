-- Boozer v1.1 — Row Level Security Policies

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.items enable row level security;
alter table public.purchases enable row level security;
alter table public.wishlist_entries enable row level security;

create policy "select own profile" on public.profiles for select using (id = auth.uid());
create policy "update own profile" on public.profiles for update using (id = auth.uid());

create policy "select own stores" on public.stores for select using (user_id = auth.uid());
create policy "insert own stores" on public.stores for insert with check (user_id = auth.uid());
create policy "update own stores" on public.stores for update using (user_id = auth.uid());
create policy "delete own stores" on public.stores for delete using (user_id = auth.uid());

create policy "select own items" on public.items for select using (user_id = auth.uid());
create policy "insert own items" on public.items for insert with check (user_id = auth.uid());
create policy "update own items" on public.items for update using (user_id = auth.uid());
create policy "delete own items" on public.items for delete using (user_id = auth.uid());

create policy "select own purchases" on public.purchases for select using (user_id = auth.uid());
create policy "insert own purchases" on public.purchases for insert with check (user_id = auth.uid());
create policy "update own purchases" on public.purchases for update using (user_id = auth.uid());
create policy "delete own purchases" on public.purchases for delete using (user_id = auth.uid());

create policy "select own wishlist" on public.wishlist_entries for select using (user_id = auth.uid());
create policy "insert own wishlist" on public.wishlist_entries for insert with check (user_id = auth.uid());
create policy "update own wishlist" on public.wishlist_entries for update using (user_id = auth.uid());
create policy "delete own wishlist" on public.wishlist_entries for delete using (user_id = auth.uid());
