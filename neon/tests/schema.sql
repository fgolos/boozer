-- Rollback-only synthetic RLS tests. Run only on an isolated DEV database.
begin;

insert into neon_auth."user" (id, name, email, "emailVerified") values
  ('11111111-1111-4111-8111-111111111111', 'RLS test one', 'rls-one@example.invalid', true),
  ('22222222-2222-4222-8222-222222222222', 'RLS test two', 'rls-two@example.invalid', true);
insert into public.profiles (id) values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222');
insert into public.items (id, user_id, name, category) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Own', 'Whisky'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Foreign', 'Whisky foreign');
insert into public.stores (id, user_id, name)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111', 'RLS test');
insert into public.purchases (user_id, item_id, store_id, unit_price_eur)
values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 1);
insert into public.wishlist_entries (user_id, text)
values ('11111111-1111-4111-8111-111111111111', 'RLS test');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  if (select count(*) from public.items) <> 1
     or exists (select 1 from public.items where name = 'Foreign') then
    raise exception 'Item RLS did not isolate the owner';
  end if;
  if (select count(*) from public.search_item_categories('whisky', 10)) <> 1 then
    raise exception 'Category search exposed foreign categories';
  end if;
  update public.items set name = 'Modified' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  if found then
    raise exception 'Foreign item was modified';
  end if;
  begin
    insert into public.items (user_id, name, category)
    values ('22222222-2222-4222-8222-222222222222', 'Forbidden', 'Test');
    raise exception 'Foreign item insertion succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"test-client"}', true);
do $$
begin
  if exists (select 1 from public.profiles)
     or exists (select 1 from public.items)
     or exists (select 1 from public.stores)
     or exists (select 1 from public.purchases)
     or exists (select 1 from public.wishlist_entries)
     or exists (select 1 from public.search_item_categories('whisky', 10)) then
    raise exception 'OAuth token could read application data directly';
  end if;
  update public.items set name = 'Forbidden' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if found then raise exception 'OAuth token could update application data directly'; end if;
  delete from public.items where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if found then raise exception 'OAuth token could delete application data directly'; end if;
  begin
    insert into public.items (user_id, name, category)
    values ('11111111-1111-4111-8111-111111111111', 'Forbidden', 'Test');
    raise exception 'OAuth token could insert application data directly';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
set local role anonymous;
do $$
begin
  if has_table_privilege(current_user, 'public.items', 'SELECT')
     or has_function_privilege(current_user, 'public.search_item_categories(text,integer)', 'EXECUTE') then
    raise exception 'Anonymous access was granted';
  end if;
end $$;

rollback;
