-- Integration test. Run only on DEV with a configured owner. All fixture writes roll back.
do $test$
declare
 o uuid:=boozer_import.bound_owner('dev');
 marker text:='__boozer_test_'||gen_random_uuid()::text;
 s uuid; i uuid; w1 uuid; w2 uuid; x jsonb; y jsonb; z jsonb; payload jsonb;
 receipt jsonb; retry jsonb; c_before bigint; d_before bigint; a_before bigint;
 new_item uuid; new_store uuid; rejected boolean;
begin
 select count(*) into c_before from public.purchases;
 select count(*) into d_before from boozer_import.drafts;
 select count(*) into a_before from boozer_import.aliases;
 if has_schema_privilege('anonymous','boozer_import','USAGE') or has_schema_privilege('authenticated','boozer_import','USAGE')
 or has_function_privilege('authenticated','boozer_import.commit_import(text,uuid,integer,text)','EXECUTE') then
   raise exception 'Unexpected import grants';
 end if;
 begin
  perform boozer_import.bound_owner('prod');
  raise exception 'Wrong environment accepted' using errcode='ZX001';
 exception when raise_exception then null; end;
 begin
  insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,marker||'_store',1,2) returning id into s;
  insert into public.items(user_id,name,category,manufacturer_url,diffords_url) values(o,marker||'_item','Test',
    'https://maker.example/product','https://www.diffordsguide.com/beer-wine-spirits/123/test') returning id into i;
  insert into public.wishlist_entries(user_id,text) values(o,marker||'_remove') returning id into w1;
  insert into public.wishlist_entries(user_id,text) values(o,marker||'_keep') returning id into w2;
  payload:=jsonb_build_object('lines',jsonb_build_array(
    jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',1,'unit_price_eur',31.99,'confirmed_alias',marker,'product_url','https://seller.example/product'),
    jsonb_build_object('store_name',marker||'_new_store','geo_lat',1,'geo_lng',2,'item_name',marker||'_new_item','category','Test',
      'manufacturer_url','https://maker.example/product','diffords_url','https://www.diffordsguide.com/beer-wine-spirits/123/test','purchased_at',current_date,
      'quantity',2,'unit_volume_ml',700,'unit_price_eur',10,'fx_currency','USD','fx_unit_price',11.10,'product_url','https://seller.example/product')),
    'wishlist_ids',jsonb_build_array(w1),'receipt_key',marker,'receipt_total_eur',50.99,'adjustment_eur',-1,'adjustment_note','Synthetic discount');
  -- A second real auth identity is required for this cross-owner DEV test.
  begin
   declare other uuid; foreign_item uuid; foreign_store uuid; foreign_wish uuid;
   begin
    select u.id into other from neon_auth."user" u left join public.profiles p on p.id=u.id where p.id is null order by u.id limit 1;
    if other is null then raise exception 'Cross-owner test requires a second DEV auth identity'; end if;
    insert into public.profiles(id) values(other);
    insert into public.stores(user_id,name) values(other,marker||'_foreign') returning id into foreign_store;
    insert into public.items(user_id,name,category) values(other,marker||'_foreign','Test') returning id into foreign_item;
    insert into public.wishlist_entries(user_id,text) values(other,marker||'_foreign') returning id into foreign_wish;
    begin
     perform boozer_import.bound_owner('dev');
     raise exception 'Ambiguous owner accepted' using errcode='ZX001';
    exception when raise_exception then null; end;
    begin
     perform boozer_import.validate_payload(o,jsonb_set(payload,'{lines,0,item_id}',to_jsonb(foreign_item)));
     raise exception 'Foreign item accepted' using errcode='ZX001';
    exception when raise_exception then null; end;
    begin
     perform boozer_import.validate_payload(o,jsonb_set(payload,'{lines,0,store_id}',to_jsonb(foreign_store)));
     raise exception 'Foreign store accepted' using errcode='ZX001';
    exception when raise_exception then null; end;
    begin
     perform boozer_import.validate_payload(o,jsonb_set(payload,'{wishlist_ids}',jsonb_build_array(foreign_wish)));
     raise exception 'Foreign wishlist accepted' using errcode='ZX001';
    exception when raise_exception then null; end;
    raise exception 'Rollback second owner fixtures' using errcode='ZX003';
   end;
  exception when sqlstate 'ZX003' then null;
  end;
  x:=boozer_import.prepare_import('dev',payload);
  if (x->'preview'->>'purchase_total_eur')::numeric<>51.99 or (x->>'revision')::int<>1 then raise exception 'Preview total/revision'; end if;
  if (select count(*) from public.purchases)<>c_before then raise exception 'Prepare wrote purchases'; end if;
  if boozer_import.get_import_draft('dev',(x->>'id')::uuid)->>'approval_hash'<>x->>'approval_hash' then raise exception 'Resume failed'; end if;
  if not (boozer_import.list_import_drafts('dev') @> jsonb_build_array(jsonb_build_object('id',x->'id'))) then raise exception 'List failed'; end if;
  begin
   perform boozer_import.prepare_import('dev',jsonb_set(payload,'{lines,1,unit_price_eur}','10.001'));
   raise exception 'Invalid money accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.prepare_import('dev',jsonb_set(payload,'{receipt_total_eur}','999'));
   raise exception 'Invalid total accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.prepare_import('dev',jsonb_set(payload,'{lines,0,item_id}',to_jsonb(gen_random_uuid())));
   raise exception 'Unknown/foreign ID accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.prepare_import('dev',jsonb_set(payload,'{lines,1,quantity}','0'));
   raise exception 'Invalid quantity accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  y:=boozer_import.prepare_import('dev',payload,(x->>'id')::uuid,1);
  begin
   perform boozer_import.commit_import('dev',(x->>'id')::uuid,1,x->>'approval_hash');
   raise exception 'Stale approval accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.commit_import('dev',(y->>'id')::uuid,2,'wrong');
   raise exception 'Wrong hash accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  update public.items set category='Changed' where id=i;
  begin
   perform boozer_import.commit_import('dev',(y->>'id')::uuid,2,y->>'approval_hash');
   raise exception 'Changed catalog accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  update public.items set category='Test' where id=i;
  y:=boozer_import.prepare_import('dev',payload,(y->>'id')::uuid,2);
  begin
   -- Inject a genuine mid-commit failure: reject the second purchase via a transient trigger.
   execute 'create function pg_temp.boozer_test_fail() returns trigger language plpgsql as $f$ begin if new.quantity=2 then raise exception ''synthetic second line failure''; end if; return new; end $f$';
   execute 'create trigger boozer_test_fail before insert on public.purchases for each row execute function pg_temp.boozer_test_fail()';
   begin
    perform boozer_import.commit_import('dev',(y->>'id')::uuid,3,y->>'approval_hash');
    raise exception 'Expected injected failure' using errcode='ZX001';
   exception when raise_exception then
    if sqlerrm<>'synthetic second line failure' then raise; end if;
   end;
   if (select count(*) from public.purchases)<>c_before or exists(select 1 from public.items where name=marker||'_new_item') or exists(select 1 from public.stores where name=marker||'_new_store')
     or exists(select 1 from boozer_import.aliases where alias_key=marker) or not exists(select 1 from public.wishlist_entries where id=w1)
     or (boozer_import.get_import_draft('dev',(y->>'id')::uuid)->>'status')<>'open' then raise exception 'Partial writes after injected failure'; end if;
   execute 'drop trigger boozer_test_fail on public.purchases';
   execute 'drop function pg_temp.boozer_test_fail()';
  end;
  receipt:=boozer_import.commit_import('dev',(y->>'id')::uuid,3,y->>'approval_hash');
  retry:=boozer_import.commit_import('dev',(y->>'id')::uuid,3,y->>'approval_hash');
  if retry is distinct from receipt or (receipt->>'purchase_count')::int<>2 or (select count(*) from public.purchases)<>c_before+2
    or jsonb_array_length(receipt->'new_item_ids')<>1 or jsonb_array_length(receipt->'new_store_ids')<>1 then raise exception 'Commit/idempotency failed'; end if;
  if exists(select 1 from public.wishlist_entries where id=w1) or not exists(select 1 from public.wishlist_entries where id=w2)
    or not exists(select 1 from boozer_import.aliases where owner_id=o and store_id=s and item_id=i and alias_key=marker)
    or not exists(select 1 from public.purchases where item_id=i and store_id=s and unit_volume_ml is null and unit_price_eur=31.99) then raise exception 'Wishlist/alias/optional volume failed'; end if;
  new_item:=(receipt->'new_item_ids'->>0)::uuid; new_store:=(receipt->'new_store_ids'->>0)::uuid;
  payload:=jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('store_id',new_store,'item_id',new_item,'purchased_at',current_date,'quantity',2,'unit_price_eur',10,'product_url','https://seller.example/product')),'receipt_key',marker);
  z:=boozer_import.prepare_import('dev',payload);
  if not (z->'preview'->>'receipt_key_already_imported')::boolean or not (z->'preview'->>'duplicate_candidates')::boolean then raise exception 'Missing duplicate flags'; end if;
  begin
   perform boozer_import.commit_import('dev',(z->>'id')::uuid,1,z->>'approval_hash');
   raise exception 'Repeated receipt accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  payload:=(payload-'receipt_key')||jsonb_build_object('receipt_key',marker||'_distinct');
  z:=boozer_import.prepare_import('dev',payload,(z->>'id')::uuid,1);
  begin
   perform boozer_import.commit_import('dev',(z->>'id')::uuid,2,z->>'approval_hash');
   raise exception 'Unreviewed same-day purchase accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  z:=boozer_import.prepare_import('dev',payload||jsonb_build_object('duplicate_override',true),(z->>'id')::uuid,2);
  perform boozer_import.commit_import('dev',(z->>'id')::uuid,3,z->>'approval_hash');
  if (select count(*) from public.purchases)<>c_before+3 then raise exception 'Distinct reviewed duplicate blocked'; end if;
  z:=boozer_import.prepare_import('dev',payload-'receipt_key');
  perform boozer_import.discard_import('dev',(z->>'id')::uuid,1);
  if boozer_import.get_import_draft('dev',(z->>'id')::uuid)->>'status'<>'discarded' then raise exception 'Discard failed'; end if;
  raise exception 'Rollback all synthetic fixtures' using errcode='ZX002';
 exception when sqlstate 'ZX002' then null;
 end;
 if (select count(*) from public.purchases)<>c_before or (select count(*) from boozer_import.drafts)<>d_before or (select count(*) from boozer_import.aliases)<>a_before
 or exists(select 1 from public.items where name like marker||'%') or exists(select 1 from public.stores where name like marker||'%')
 or exists(select 1 from public.wishlist_entries where text like marker||'%') then raise exception 'Fixture cleanup failed'; end if;
end $test$;
