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
insert into public.bar_bottles (id, user_id, item_id, source)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'initial');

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

-- My Bar: owner isolation, idempotent RPC retries and owner-scoped references.
do $$
declare
  me constant jsonb := '{"user_id":"11111111-1111-4111-8111-111111111111"}';
  pid constant uuid := '0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e';
  r jsonb;
  new_item uuid;
begin
  if exists (select 1 from public.bar_bottles) then raise exception 'Foreign bottle was visible'; end if;
  update public.bar_bottles set notes = 'Modified' where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  if found then raise exception 'Foreign bottle was modified'; end if;

  r := public.add_bar_bottles(array['01010101-0101-4101-8101-010101010101', '02020202-0202-4202-8202-020202020202']::uuid[],
    me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial","status":"open","opened_at":"2026-01-02","notes":"  "}');
  if r->>'count' <> '2' or (select count(*) from public.bar_bottles where status = 'open' and opened_at = '2026-01-02' and notes is null) <> 2 then
    raise exception 'Bottle addition failed: %', r;
  end if;
  r := public.add_bar_bottles(array['01010101-0101-4101-8101-010101010101', '02020202-0202-4202-8202-020202020202']::uuid[],
    me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial","status":"open","opened_at":"2026-01-02","notes":"  "}');
  if r->>'count' <> '2' or (select count(*) from public.bar_bottles) <> 2 then raise exception 'Bottle replay duplicated stock'; end if;
  -- A retry with changed details or fewer bottles than were saved must not report success.
  for r in select value from jsonb_array_elements(jsonb_build_array(
      jsonb_build_object('ids', jsonb_build_array('01010101-0101-4101-8101-010101010101', '02020202-0202-4202-8202-020202020202'),
        'bottle', me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial"}'),
      jsonb_build_object('ids', jsonb_build_array('01010101-0101-4101-8101-010101010101'),
        'bottle', me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial","status":"open","opened_at":"2026-01-02"}'))) loop
    begin
      perform public.add_bar_bottles(array(select jsonb_array_elements_text(r->'ids'))::uuid[], r->'bottle');
      raise exception 'Changed bottle retry accepted: %', r using errcode = 'ZX001';
    exception when raise_exception then
      if sqlerrm <> 'These bottles were already saved. Reload My Bar to check them.' then raise; end if;
    end;
  end loop;
  begin
    perform public.add_bar_bottles(array['01010101-0101-4101-8101-010101010101', '03030303-0303-4303-8303-030303030303']::uuid[],
      me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial"}');
    raise exception 'Partial bottle replay accepted' using errcode = 'ZX001';
  exception when raise_exception then
    if sqlerrm not like 'Some of these bottles%' then raise; end if;
  end;
  begin
    perform public.add_bar_bottles(array[gen_random_uuid()], me || '{"item_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","source":"initial"}');
    raise exception 'Foreign item bottle accepted' using errcode = 'ZX001';
  exception when foreign_key_violation then null;
  end;
  begin
    perform public.add_bar_bottles(array[gen_random_uuid()],
      '{"user_id":"22222222-2222-4222-8222-222222222222","item_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","source":"initial"}');
    raise exception 'Foreign owner bottle accepted' using errcode = 'ZX001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.add_bar_bottles(array(select gen_random_uuid() from generate_series(1, 51)), me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial"}');
    raise exception 'Oversized bottle batch accepted' using errcode = 'ZX001';
  exception when raise_exception then null;
  end;
  begin
    perform public.add_bar_bottles(array[gen_random_uuid()], me || '{"item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial","status":"finished"}');
    raise exception 'Finished bottle addition accepted' using errcode = 'ZX001';
  exception when raise_exception then null;
  end;

  r := public.add_bar_bottles(array['04040404-0404-4404-8404-040404040404']::uuid[],
    me || '{"new_item_name":"Bar new","new_item_category":"Gin","source":"gift","opened_at":"2026-01-02"}');
  new_item := (r->>'item_id')::uuid;
  if not exists (select 1 from public.bar_bottles where item_id = new_item and status = 'sealed' and opened_at is null and source = 'gift') then
    raise exception 'New-item bottle was not created sealed';
  end if;
  r := public.add_bar_bottles(array['04040404-0404-4404-8404-040404040404']::uuid[],
    me || '{"new_item_name":"Bar new","new_item_category":"Gin","source":"gift","opened_at":"2026-01-02"}');
  if (r->>'item_id')::uuid is distinct from new_item then raise exception 'New-item bottle replay failed: %', r; end if;
  begin
    perform public.add_bar_bottles(array['04040404-0404-4404-8404-040404040404']::uuid[],
      me || '{"new_item_name":"Bar new XO","new_item_category":"Gin","source":"gift"}');
    raise exception 'Renamed new-item bottle retry accepted' using errcode = 'ZX001';
  exception when raise_exception then
    if sqlerrm <> 'These bottles were already saved. Reload My Bar to check them.' then raise; end if;
  end;
  begin
    delete from public.bar_bottles where item_id = new_item;
    raise exception 'Bottle delete was allowed' using errcode = 'ZX001';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.items where id = new_item;
    raise exception 'Item with bottles was deleted' using errcode = 'ZX001';
  exception when foreign_key_violation then null;
  end;

  r := public.create_purchase_atomic(pid, me || '{"store_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","purchased_at":"2026-01-03","quantity":2,"unit_volume_ml":700,"unit_price_eur":10}', 2);
  if r->>'bar_bottle_count' <> '2' or r->'item'->>'name' <> 'Own' or r->'store'->>'name' <> 'RLS test'
     or (select count(*) from public.bar_bottles where purchase_id = pid and status = 'sealed' and source = 'purchase' and volume_ml = 700) <> 2 then
    raise exception 'Atomic purchase failed: %', r;
  end if;
  r := public.create_purchase_atomic(pid, me || '{"store_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","purchased_at":"2026-01-03","quantity":2,"unit_volume_ml":700,"unit_price_eur":10.001}', 2);
  if r->>'bar_bottle_count' <> '2' or (select count(*) from public.purchases where id = pid) <> 1 then raise exception 'Purchase replay changed stock'; end if;
  begin
    perform public.create_purchase_atomic(pid, me || '{"store_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","purchased_at":"2026-01-03","quantity":2,"unit_volume_ml":700,"unit_price_eur":10}', 1);
    raise exception 'Changed purchase retry accepted' using errcode = 'ZX001';
  exception when raise_exception then
    if sqlerrm <> 'This purchase was already saved. Open it from Purchases to change it.' then raise; end if;
  end;
  begin
    perform public.create_purchase_atomic(gen_random_uuid(), me || '{"store_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","quantity":1,"unit_price_eur":10}', 2);
    raise exception 'Bar quantity above purchase quantity accepted' using errcode = 'ZX001';
  exception when raise_exception then null;
  end;
  r := public.create_purchase_atomic('05050505-0505-4505-8505-050505050505', me || '{"new_store_name":"Bar shop","new_item_name":"Bar rum","new_item_category":"Rum","purchased_at":"2026-01-04","quantity":1,"unit_price_eur":10}');
  if r->>'bar_bottle_count' <> '0' or r->'store'->>'name' <> 'Bar shop' or r->'item'->>'name' <> 'Bar rum' then
    raise exception 'Atomic purchase with new entities failed: %', r;
  end if;
  r := public.create_purchase_atomic('05050505-0505-4505-8505-050505050505', me || '{"new_store_name":"Bar shop","new_item_name":"Bar rum","new_item_category":"Rum","purchased_at":"2026-01-04","quantity":1,"unit_price_eur":10}');
  if r->'item'->>'name' <> 'Bar rum' or (select count(*) from public.items where name like 'Bar rum%') <> 1 then
    raise exception 'New-entity purchase replay failed: %', r;
  end if;
  for r in select value from jsonb_array_elements('[{"new_item_name":"Bar rum XO"}, {"new_item_category":"Gin"}, {"new_store_name":"Bar shop 2"}, {"new_store_geo_lat":1,"new_store_geo_lng":2}]') loop
    begin
      perform public.create_purchase_atomic('05050505-0505-4505-8505-050505050505', me || '{"new_store_name":"Bar shop","new_item_name":"Bar rum","new_item_category":"Rum","purchased_at":"2026-01-04","quantity":1,"unit_price_eur":10}' || r);
      raise exception 'Changed new-entity purchase retry accepted: %', r using errcode = 'ZX001';
    exception when raise_exception then
      if sqlerrm <> 'This purchase was already saved. Open it from Purchases to change it.' then raise; end if;
    end;
  end loop;

  begin
    update public.purchases set quantity = 1 where id = pid;
    raise exception 'Linked purchase quantity reduction accepted' using errcode = 'ZX001';
  exception when check_violation then null;
  end;
  delete from public.purchases where id = pid;
  if exists (select 1 from public.purchases where id = pid)
     or (select count(*) from public.bar_bottles where source = 'purchase' and purchase_id is null and volume_ml = 700) <> 2 then
    raise exception 'Purchase deletion did not keep its bottles: %',
      (select jsonb_agg(jsonb_build_object('source', source, 'purchase_id', purchase_id, 'volume_ml', volume_ml)) from public.bar_bottles);
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"test-client"}', true);
do $$
begin
  if exists (select 1 from public.profiles)
     or exists (select 1 from public.items)
     or exists (select 1 from public.stores)
     or exists (select 1 from public.purchases)
     or exists (select 1 from public.wishlist_entries)
     or exists (select 1 from public.bar_bottles)
     or exists (select 1 from public.search_item_categories('whisky', 10)) then
    raise exception 'OAuth token could read application data directly';
  end if;
  update public.items set name = 'Forbidden' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if found then raise exception 'OAuth token could update application data directly'; end if;
  delete from public.items where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if found then raise exception 'OAuth token could delete application data directly'; end if;
  update public.bar_bottles set notes = 'Forbidden';
  if found then raise exception 'OAuth token could update bottles directly'; end if;
  begin
    perform public.add_bar_bottles(array[gen_random_uuid()],
      '{"user_id":"11111111-1111-4111-8111-111111111111","item_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","source":"initial"}');
    raise exception 'OAuth token could add bottles directly';
  exception when insufficient_privilege then
    null;
  end;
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
     or has_table_privilege(current_user, 'public.bar_bottles', 'SELECT')
     or has_function_privilege(current_user, 'public.create_purchase_atomic(uuid,jsonb,integer)', 'EXECUTE')
     or has_function_privilege(current_user, 'public.add_bar_bottles(uuid[],jsonb)', 'EXECUTE')
     or has_function_privilege(current_user, 'public.search_item_categories(text,integer)', 'EXECUTE') then
    raise exception 'Anonymous access was granted';
  end if;
end $$;

rollback;
