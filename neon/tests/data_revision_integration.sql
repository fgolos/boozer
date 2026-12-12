-- Rollback-only synthetic regression. Run only on DEV after the revision migration.
\set ON_ERROR_STOP on
begin;
insert into neon_auth."user" (id, name, email, "emailVerified") values
  ('f12f1212-1212-4121-8121-121212121212', 'Revision owner', 'revision-owner@example.invalid', true),
  ('f22f2222-2222-4222-8222-222222222222', 'Revision foreign', 'revision-foreign@example.invalid', true);
insert into public.profiles(id) values
  ('f12f1212-1212-4121-8121-121212121212'),
  ('f22f2222-2222-4222-8222-222222222222');
select set_config('request.jwt.claims', '{"sub":"f12f1212-1212-4121-8121-121212121212","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if public.get_data_revision() <> 0 then raise exception 'Initial revision is not zero'; end if;
end $$;
insert into public.stores(id,user_id,name) values
  ('f31f3131-3131-4131-8131-313131313131','f12f1212-1212-4121-8121-121212121212','Synthetic revision store');
insert into public.items(id,user_id,name,category) values
  ('f32f3232-3232-4232-8232-323232323232','f12f1212-1212-4121-8121-121212121212','Synthetic revision item','Test');
insert into public.purchases(id,user_id,store_id,item_id,unit_price_eur) values
  ('f33f3333-3333-4333-8333-333333333333','f12f1212-1212-4121-8121-121212121212',
   'f31f3131-3131-4131-8131-313131313131','f32f3232-3232-4232-8232-323232323232',1);
insert into public.wishlist_entries(id,user_id,text) values
  ('f34f3434-3434-4434-8434-343434343434','f12f1212-1212-4121-8121-121212121212','Synthetic');
update public.stores set name='Updated' where id='f31f3131-3131-4131-8131-313131313131';
update public.items set name='Updated' where id='f32f3232-3232-4232-8232-323232323232';
update public.purchases set unit_price_eur=2 where id='f33f3333-3333-4333-8333-333333333333';
update public.wishlist_entries set text='Updated' where id='f34f3434-3434-4434-8434-343434343434';
delete from public.purchases where id='f33f3333-3333-4333-8333-333333333333';
delete from public.items where id='f32f3232-3232-4232-8232-323232323232';
delete from public.stores where id='f31f3131-3131-4131-8131-313131313131';
delete from public.wishlist_entries where id='f34f3434-3434-4434-8434-343434343434';
do $$ begin
  if public.get_data_revision() <> 12 then raise exception 'Expected 12 revision increments'; end if;
end $$;
savepoint discarded;
insert into public.wishlist_entries(user_id,text) values
  ('f12f1212-1212-4121-8121-121212121212','Rolled back');
rollback to savepoint discarded;
do $$ begin
  if public.get_data_revision() <> 12 then raise exception 'Rolled back write changed revision'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"f22f2222-2222-4222-8222-222222222222","role":"authenticated"}', true);
do $$ begin
  if public.get_data_revision() <> 0 or exists(select 1 from public.data_revisions) then
    raise exception 'Foreign owner can read revision';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"f12f1212-1212-4121-8121-121212121212","role":"authenticated","client_id":"test"}', true);
do $$ begin
  if exists(select 1 from public.data_revisions) then raise exception 'OAuth client can read revision'; end if;
end $$;
reset role;
rollback;
