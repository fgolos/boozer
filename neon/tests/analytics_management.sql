-- DEV only. All synthetic fixtures, including committed drafts, roll back.
do $test$
declare o uuid:=boozer_import.bound_owner('dev'); marker text:='__management_test_'||gen_random_uuid()::text;
 i uuid; i2 uuid; s uuid; s2 uuid; p uuid; w uuid; w2 uuid; d jsonb; r jsonb; v jsonb; q jsonb; b jsonb; bad jsonb; before_count bigint; total_count bigint; seen uuid[]:='{}'; rowj jsonb; nextoff integer; snapshot text; newwish uuid; priorhash text;
begin
 select count(*) into before_count from public.purchases;
 if boozer_import.get_import_context('dev',null)->>'contract_version'<>'4' then raise exception 'Wrong contract version'; end if;
 if to_regprocedure('boozer_import.apply_management(uuid,jsonb)') is not null then raise exception 'Independent writer exposed'; end if;
 begin
  insert into public.items(user_id,name,category) values(o,marker||'_item',marker||'_cat') returning id into i;
  insert into public.items(user_id,name,category) values(o,marker||'_item2',marker||'_cat') returning id into i2;
  insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,marker||'_store',1,2) returning id into s;
  insert into public.stores(user_id,name) values(o,marker||'_store2') returning id into s2;
  insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur,unit_volume_ml) select o,i,s,'2025-01-02',2,5,500 from generate_series(1,210);
  insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur,unit_volume_ml) values(o,i,s,'2025-02-02',1,3,null) returning id into p;
  insert into public.wishlist_entries(user_id,text,notes) values(o,marker||'_wish','old') returning id into w;
  insert into public.wishlist_entries(user_id,text) values(o,marker||'_remove') returning id into w2;
  q:=jsonb_build_object('item_ids',jsonb_build_array(i),'from','2025-01-01','through','2025-12-31');
  r:=boozer_import.query_purchases('dev',q,array['month'],'group_asc',1);
  if r->>'matched_purchases'<>'211' or r->>'result_count'<>'2' or r->'totals'->>'purchase_count'<>'211' or (r->'totals'->>'spend_eur')::numeric<>2103 or (r->'totals'->>'quantity')::numeric<>421 or (r->'totals'->>'known_liters')::numeric<>210 or r->'totals'->>'unknown_volume_count'<>'1' or (r->'totals'->>'price_per_known_liter_eur')::numeric<>10 or r->'rows'->0->'key'->>'month'<>'2025-01' then raise exception 'Wrong full-history grouped analytics: %',r; end if;
  v:=boozer_import.query_purchases('dev',q,array['month'],'group_asc',1,1,r->>'snapshot');
  if v->'rows'->0->'key'->>'month'<>'2025-02' or v->>'next_offset' is not null or v->'totals' is distinct from r->'totals' then raise exception 'Wrong grouped page'; end if;
  r:=boozer_import.query_purchases('dev',q,'{}','date_desc',100);
  snapshot:=r->>'snapshot'; nextoff:=0;
  loop
   for rowj in select value from jsonb_array_elements(r->'rows') loop
    if (rowj->>'id')::uuid=any(seen) then raise exception 'Duplicate detail across pages'; end if;
    seen:=array_append(seen,(rowj->>'id')::uuid);
   end loop;
   exit when r->>'next_offset' is null;
   nextoff:=(r->>'next_offset')::int;
   r:=boozer_import.query_purchases('dev',q,'{}','date_desc',100,nextoff,snapshot);
  end loop;
  if cardinality(seen)<>211 then raise exception 'Truncated detail history'; end if;
  r:=boozer_import.query_purchases('dev',q||'{"unit_volume_ml":null}',array['item','store','volume'],'spend_desc');
  if r->>'matched_purchases'<>'1' or r->'totals'->>'known_liters' is not null then raise exception 'Null-volume filter wrong'; end if;
  r:=boozer_import.query_purchases('dev',q||'{"through":"2025-01-01"}','{}');
  if r->>'matched_purchases'<>'0' or (r->'totals'->>'spend_eur')::numeric<>0 or r->>'next_offset' is not null then raise exception 'Empty history wrong'; end if;
  update public.purchases set unit_price_eur=4 where id=p;
  begin
   perform boozer_import.query_purchases('dev',q,'{}','date_desc',100,100,snapshot);
   raise exception 'Stale analytics snapshot accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  update public.purchases set unit_price_eur=3 where id=p;
  for bad in select value from jsonb_array_elements('[{"from":"2025-02-01","through":"2025-01-01"},{"item_ids":["bad"]},{"sql":"delete from public.items"},{"unit_volume_ml":0},{"categories":"Test"},{"query":null}]') loop
   begin
    perform boozer_import.query_purchases('dev',bad);
    raise exception 'Invalid analytics filter accepted' using errcode='ZX001';
   exception when raise_exception or invalid_text_representation then null; end;
  end loop;
  begin
   perform boozer_import.query_purchases('prod',q);
   raise exception 'Wrong environment accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.query_purchases('dev',q,array['month','month']);
   raise exception 'Duplicate dimensions accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  b:=jsonb_build_object('changes',jsonb_build_array(
    jsonb_build_object('op','update_item','id',i,'set',jsonb_build_object('name',marker||'_renamed','category',marker||'_newcat','manufacturer_url','https://maker.example/product')),
    jsonb_build_object('op','update_store','id',s,'set',jsonb_build_object('geo_lat',54.7,'geo_lng',25.3)),
    jsonb_build_object('op','update_purchase','id',p,'set',jsonb_build_object('quantity',2,'unit_price_eur',4.5,'unit_volume_ml',750,'notes','corrected','store_id',s2,'item_id',i2,'fx_currency','USD','fx_unit_price',5)),
    jsonb_build_object('op','add_wish','set',jsonb_build_object('text',marker||'_newwish','notes','new')),
    jsonb_build_object('op','update_wish','id',w,'set',jsonb_build_object('notes','updated')),
    jsonb_build_object('op','remove_wish','id',w2)));
  d:=boozer_import.prepare_import('dev',b);v:=d->'preview';
  if v->>'mode'<>'management' or v->>'contract_version'<>'4' or v->>'change_count'<>'6' or v->'changes'->0->'references'->>'linked_purchases'<>'211' or (v->'changes'->2->'references'->>'after_total_eur')::numeric<>9 then raise exception 'Bad management preview'; end if;
  if (select geo_lat from public.stores where id=s)<>1 or (select name from public.items where id=i)<>marker||'_item' or (select quantity from public.purchases where id=p)<>1 or not exists(select 1 from public.wishlist_entries where id=w2) then raise exception 'Prepare changed records'; end if;
  for bad in select value from jsonb_array_elements(jsonb_build_array(
    b||'{"lines":[]}',jsonb_set(b,'{changes,0,op}','"delete_item"'),
    jsonb_set(b,'{changes,0,set,user_id}',to_jsonb(o)),jsonb_set(b,'{changes,0,set,category}','""'),
    jsonb_set(b,'{changes,0,set,name}',to_jsonb(marker||'_item2')),jsonb_set(b,'{changes,0,set,manufacturer_url}','"javascript:bad"'),
    b #- '{changes,1,set,geo_lng}',jsonb_set(b,'{changes,1,set,geo_lat}','91'),jsonb_set(b,'{changes,1,id}',to_jsonb(gen_random_uuid())),
    jsonb_set(b,'{changes,2,set,quantity}','0'),jsonb_set(b,'{changes,2,set,unit_price_eur}','1.001'),
    b #- '{changes,2,set,fx_unit_price}',jsonb_set(b,'{changes,2,set,item_id}',to_jsonb(gen_random_uuid())),
    jsonb_set(b,'{changes,2,set,purchased_at}',to_jsonb(current_date+1)),jsonb_set(b,'{changes,2,set,photo_urls}','[]'),
    jsonb_set(b,'{changes,3,set,text}',to_jsonb(marker||'_wish')),jsonb_set(b,'{changes,5,set}','{}'),
    jsonb_set(b,'{changes}',(b->'changes')||jsonb_build_array(b->'changes'->0))
  )) loop
   begin
    perform boozer_import.prepare_import('dev',bad);
    raise exception 'Invalid management accepted' using errcode='ZX001';
   exception when raise_exception then null; end;
  end loop;
  declare other uuid; foreign_id uuid;
  begin
   select id into other from neon_auth."user" where id<>o limit 1;
   if other is null then raise exception 'Second DEV Auth identity required'; end if;
   insert into public.profiles(id) values(other);
   insert into public.stores(user_id,name) values(other,marker||'_foreign') returning id into foreign_id;
   begin
    perform boozer_import.validate_management(o,jsonb_set(b,'{changes,1,id}',to_jsonb(foreign_id)));
    raise exception 'Foreign store accepted' using errcode='ZX001';
   exception when raise_exception then null; end;
   begin
    perform boozer_import.validate_management(o,jsonb_set(b,'{changes,2,set,store_id}',to_jsonb(foreign_id)));
    raise exception 'Foreign purchase destination accepted' using errcode='ZX001';
   exception when raise_exception then null; end;
   raise exception 'Rollback foreign fixtures' using errcode='ZX003';
  exception when sqlstate 'ZX003' then null;
  end;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,repeat('0',64));
   raise exception 'Wrong approval accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  update public.stores set geo_lat=3 where id=s;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
   raise exception 'Stale management approval accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  priorhash:=d->>'approval_hash';
  d:=boozer_import.prepare_import('dev',b,(d->>'id')::uuid,1);
  if d->>'revision'<>'2' or d->>'approval_hash'=priorhash then raise exception 'Management revision wrong'; end if;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,priorhash);
   raise exception 'Old revision accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  alter table public.wishlist_entries add constraint fixture_reject_management_wish check (text not like '__management_test_%_newwish');
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,2,d->>'approval_hash');
   raise exception 'Injected management failure did not fire' using errcode='ZX001';
  exception when check_violation then null; end;
  if (select geo_lat from public.stores where id=s)<>3 or (select name from public.items where id=i)<>marker||'_item' or (select quantity from public.purchases where id=p)<>1 or not exists(select 1 from public.wishlist_entries where id=w2) or boozer_import.get_import_draft('dev',(d->>'id')::uuid)->>'status'<>'open' then raise exception 'Management atomic rollback failed'; end if;
  alter table public.wishlist_entries drop constraint fixture_reject_management_wish;
  r:=boozer_import.commit_import('dev',(d->>'id')::uuid,2,d->>'approval_hash');
  if r->>'mode'<>'management' or r->>'change_count'<>'6' then raise exception 'Management receipt wrong'; end if;
  newwish:=(r->'changes'->3->>'id')::uuid;
  if not exists(select 1 from public.items where id=i and name=marker||'_renamed' and category=marker||'_newcat' and manufacturer_url='https://maker.example/product') or not exists(select 1 from public.stores where id=s and geo_lat=54.7 and geo_lng=25.3) or not exists(select 1 from public.purchases where id=p and item_id=i2 and store_id=s2 and quantity=2 and unit_price_eur=4.5 and unit_volume_ml=750 and notes='corrected' and fx_currency='USD' and fx_unit_price=5) or not exists(select 1 from public.wishlist_entries where id=newwish and text=marker||'_newwish') or not exists(select 1 from public.wishlist_entries where id=w and notes='updated') or exists(select 1 from public.wishlist_entries where id=w2) then raise exception 'Management result mismatch'; end if;
  if boozer_import.commit_import('dev',(d->>'id')::uuid,2,d->>'approval_hash') is distinct from r then raise exception 'Management replay changed'; end if;
  if (select count(*) from public.purchases)<>before_count+211 then raise exception 'Management changed purchase row count'; end if;
  if boozer_import.get_management_record('dev','store',s)->>'geo_lat'<>'54.7' then raise exception 'Read-back failed'; end if;
  -- Correcting into an existing date/store/item collision must not merge purchases.
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(jsonb_build_object('op','update_purchase','id',p,'set',jsonb_build_object('item_id',i,'store_id',s,'purchased_at','2025-01-02')))));
   raise exception 'Purchase identity collision accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  raise exception 'Rollback all synthetic fixtures' using errcode='ZX002';
 exception when sqlstate 'ZX002' then null; end;
 if (select count(*) from public.purchases)<>before_count then raise exception 'Synthetic fixture cleanup failed'; end if;
end $test$;
