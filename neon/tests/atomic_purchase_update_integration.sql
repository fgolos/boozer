-- Rollback-only synthetic regression. Run only on DEV after the migration.
\set ON_ERROR_STOP on
begin;
insert into neon_auth."user" (id, name, email, "emailVerified") values
  ('e12e1212-1212-4121-8121-121212121212', 'Atomic owner', 'atomic-owner@example.invalid', true),
  ('e22e2222-2222-4222-8222-222222222222', 'Atomic foreign', 'atomic-foreign@example.invalid', true);
insert into public.profiles(id) values
  ('e12e1212-1212-4121-8121-121212121212'),
  ('e22e2222-2222-4222-8222-222222222222');
insert into public.stores(id,user_id,name) values
  ('e31e3131-3131-4131-8131-313131313131','e12e1212-1212-4121-8121-121212121212','Existing store'),
  ('e41e4141-4141-4141-8141-414141414141','e22e2222-2222-4222-8222-222222222222','Foreign store');
insert into public.items(id,user_id,name,category) values
  ('e32e3232-3232-4232-8232-323232323232','e12e1212-1212-4121-8121-121212121212','Existing item','Test');
insert into public.purchases(id,user_id,store_id,item_id,unit_price_eur) values
  ('e33e3333-3333-4333-8333-333333333333','e12e1212-1212-4121-8121-121212121212',
   'e31e3131-3131-4131-8131-313131313131','e32e3232-3232-4232-8232-323232323232',1);
select set_config('request.jwt.claims', '{"sub":"e12e1212-1212-4121-8121-121212121212","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  version timestamptz;
  result jsonb;
begin
  select updated_at into version from public.purchases where id='e33e3333-3333-4333-8333-333333333333';
  result := public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333',
    '{"new_store_name":"Conflict store","new_item_name":"Conflict item","new_item_category":"Test"}',
    version - interval '1 second');
  if result is not null or exists(select 1 from public.stores where name='Conflict store')
    or exists(select 1 from public.items where name='Conflict item') then
    raise exception 'Stale update changed data';
  end if;

  begin
    perform public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333',
      '{"new_store_name":"Rolled-back store","new_item_name":"Invalid item","new_item_category":" "}', version);
    raise exception 'Expected invalid category error';
  exception when raise_exception then
    if sqlerrm <> 'Category is required for new items.' then raise; end if;
  end;
  if exists(select 1 from public.stores where name='Rolled-back store') then
    raise exception 'Failed update left an orphan store';
  end if;

  begin
    perform public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333',
      '{"new_store_name":"Failed store","new_item_name":"Failed item","new_item_category":"Test","unit_price_eur":null}', version);
    raise exception 'Expected a not-null violation';
  exception when not_null_violation then null;
  end;
  if exists(select 1 from public.stores where name='Failed store')
    or exists(select 1 from public.items where name='Failed item') then
    raise exception 'Failed purchase update left orphan records';
  end if;

  result := public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333',
    '{"new_store_name":"New store","new_item_name":"New item","new_item_category":" Test ","notes":"updated"}', version);
  if result->'store'->>'name' <> 'New store' or result->'item'->>'category' <> 'Test'
    or result->>'notes' <> 'updated' then
    raise exception 'Successful update returned incorrect data: %', result;
  end if;

  begin
    perform public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333',
      '{"store_id":"e41e4141-4141-4141-8141-414141414141"}', null);
    raise exception 'Expected foreign store rejection';
  exception when raise_exception then
    if sqlerrm <> 'Store not found.' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"e22e2222-2222-4222-8222-222222222222","role":"authenticated"}', true);
do $$ begin
  if public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333', '{"notes":"foreign"}', null) is not null then
    raise exception 'Foreign owner updated purchase';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"e12e1212-1212-4121-8121-121212121212","role":"authenticated","client_id":"test"}', true);
do $$ begin
  if public.update_purchase_atomic('e33e3333-3333-4333-8333-333333333333', '{"notes":"oauth"}', null) is not null then
    raise exception 'OAuth client updated purchase directly';
  end if;
end $$;
reset role;
rollback;
