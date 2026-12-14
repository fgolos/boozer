-- Run inside the contract rollback; exercises transaction triggers and owner isolation.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;

insert into public.stores (id, user_id, name)
values ('12121212-1212-4121-8121-121212121212', '11111111-1111-4111-8111-111111111111', 'Revision store');
insert into public.items (id, user_id, name, category)
values ('13131313-1313-4131-8131-131313131313', '11111111-1111-4111-8111-111111111111', 'Revision item', 'Test');

do $$
declare
  revision_before bigint;
begin
  select r.revision into revision_before
  from public.data_revisions r
  where r.owner_id = '11111111-1111-4111-8111-111111111111';

  insert into public.purchases (id, user_id, store_id, item_id, unit_price_eur)
  values ('14141414-1414-4141-8141-141414141414',
          '11111111-1111-4111-8111-111111111111',
          '12121212-1212-4121-8121-121212121212',
          '13131313-1313-4131-8131-131313131313',
          1);

  update public.purchases
  set unit_price_eur = 2
  where id = '14141414-1414-4141-8141-141414141414';

  delete from public.purchases
  where id = '14141414-1414-4141-8141-141414141414';

  if (select r.revision - revision_before
      from public.data_revisions r
      where r.owner_id = '11111111-1111-4111-8111-111111111111') <> 3 then
    raise exception 'Insert, update, and delete did not each bump the owner revision';
  end if;
end $$;

do $$
begin
  if (select public.get_data_revision()) <= 0 then
    raise exception 'Authenticated owner could not read its data revision';
  end if;
end $$;

reset role;
