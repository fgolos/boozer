-- DEV only. All synthetic changes roll back, including successful commits.
do $test$
declare
 o uuid:=boozer_import.bound_owner('dev'); marker text:='__geo_test_'||gen_random_uuid()::text;
 s uuid; i uuid; oldp uuid; fulls uuid; partials uuid; fresh uuid; d jsonb; p jsonb; r jsonb; v jsonb; bad jsonb; q jsonb;
 baseline bigint; drafts_before bigint; items_before bigint; stores_before bigint;
begin
 select count(*) into baseline from public.purchases;
 select count(*) into drafts_before from boozer_import.drafts;
 select count(*) into items_before from public.items;
 select count(*) into stores_before from public.stores;
 if boozer_import.get_import_context('dev',marker)->>'contract_version'<>'4' then raise exception 'Wrong contract version'; end if;
 if boozer_import.checked_coordinates('0','0') is distinct from '[0,0]'::jsonb or boozer_import.checked_coordinates('-90','180') is distinct from '[-90,180]'::jsonb or boozer_import.checked_coordinates(null,null) is not null then raise exception 'Valid coordinates rejected'; end if;
 for bad in select value from jsonb_array_elements('[[91,0],[0,-181],[0,null],[null,0],["54.7",25.3],["NaN",0],[true,0],[[],0]]') loop
  begin
   perform boozer_import.checked_coordinates(bad->0,bad->1);
   raise exception 'Invalid coordinates accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
 end loop;
 begin
  insert into public.stores(user_id,name) values(o,marker||'_existing') returning id into s;
  insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,marker||'_full',1,2) returning id into fulls;
  insert into public.stores(user_id,name,geo_lat) values(o,marker||'_partial',1) returning id into partials;
  insert into public.items(user_id,name,category) values(o,marker||'_existing','Test') returning id into i;
  insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur) values(o,i,s,current_date-1,1,1) returning id into oldp;
  p:=jsonb_build_object('lines',jsonb_build_array(
    jsonb_build_object('store_name',marker||'_new_store','geo_lat',54.7,'geo_lng',25.3,'item_name',marker||'_new_item','category',marker||'_category','manufacturer_url','https://maker.example/product','diffords_url','https://www.diffordsguide.com/beer-wine-spirits/123/test','purchased_at',current_date,'quantity',2,'unit_price_eur',5,'product_url','https://seller.example/product'),
    jsonb_build_object('store_name',marker||'_new_store','geo_lat',54.7,'geo_lng',25.3,'item_name',marker||'_new_item','category',marker||'_category','manufacturer_url','https://maker.example/product','diffords_url','https://www.diffordsguide.com/beer-wine-spirits/123/test','purchased_at',current_date-2,'quantity',1,'unit_price_eur',6,'product_url','https://seller.example/product'),
    jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',1,'unit_price_eur',7,'product_url','https://seller.example/product')),
    'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'manufacturer_url','https://maker.example/product','diffords_url','https://www.diffordsguide.com/beer-wine-spirits/123/test')),
    'purchase_enrichments',jsonb_build_array(jsonb_build_object('purchase_id',oldp,'product_url','https://seller.example/product')),
    'store_enrichments',jsonb_build_array(jsonb_build_object('store_id',s,'geo_lat',0,'geo_lng',0,'provenance',jsonb_build_object('source','synthetic'))),
    'receipt_total_eur',23);
  d:=boozer_import.prepare_import('dev',p);
  v:=d->'preview';
  if v->>'contract_version'<>'5' or v->'catalog_changes' is distinct from '{"new_purchases":3,"new_items":1,"new_categories":1,"new_stores":1,"enriched_items":1,"enriched_purchases":1,"enriched_stores":1}'::jsonb then raise exception 'Wrong unique-object summary: %',v->'catalog_changes'; end if;
  if v->'lines'->0->>'new_item'<>'true' or v->'lines'->0->>'new_store'<>'true' or v->'lines'->0->>'new_category'<>'true' or v->'lines'->2->>'new_item'<>'false' or v->'lines'->2->>'new_store'<>'false' or v->'lines'->2->>'new_category'<>'false' then raise exception 'Wrong inline flags'; end if;
  if (select geo_lat from public.stores where id=s) is not null or exists(select 1 from public.stores where name=marker||'_new_store') then raise exception 'Prepare mutated stores'; end if;
  -- Invalid complete/partial coordinates, repeated new store conflicts, wrong mode.
  for bad in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_set(p,'{lines,0,geo_lat}','91'),jsonb_set(p,'{lines,1,geo_lat}','54.8'),
    p #- '{lines,1,geo_lng}',
    jsonb_set(jsonb_set(p,'{lines,2,geo_lat}','1'),'{lines,2,geo_lng}','2'),
    jsonb_set(p,'{store_enrichments,0,store_id}',to_jsonb(fulls)),
    jsonb_set(p,'{store_enrichments,0,store_id}',to_jsonb(partials)),
    jsonb_set(p,'{store_enrichments,0,store_id}',to_jsonb(gen_random_uuid())),
    jsonb_set(p,'{store_enrichments}',(p->'store_enrichments')||(p->'store_enrichments')),
    p #- '{store_enrichments,0,geo_lng}',
    jsonb_set(p,'{store_enrichments}','null')
  )) loop
   begin
    perform boozer_import.prepare_import('dev',bad);
    raise exception 'Invalid store proposal accepted' using errcode='ZX001';
   exception when raise_exception then null; end;
  end loop;
  -- A genuinely foreign store ID is not a valid enrichment target.
  declare other uuid; foreign_store uuid;
  begin
   select id into other from neon_auth."user" where id<>o limit 1;
   if other is null then raise exception 'Second DEV Auth identity required'; end if;
   insert into public.profiles(id) values(other);
   insert into public.stores(user_id,name) values(other,marker||'_foreign') returning id into foreign_store;
   begin
    perform boozer_import.validate_payload(o,jsonb_set(p,'{store_enrichments,0,store_id}',to_jsonb(foreign_store)));
    raise exception 'Foreign store accepted' using errcode='ZX001';
   exception when raise_exception then null; end;
   raise exception 'Rollback foreign fixtures' using errcode='ZX003';
  exception when sqlstate 'ZX003' then null;
  end;
  -- A concurrent manual update invalidates an approved pair.
  update public.stores set geo_lat=10,geo_lng=20 where id=s;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
   raise exception 'Stale store proposal accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  if (select count(*) from public.purchases)<>baseline+1 or not exists(select 1 from public.stores where id=s and geo_lat=10 and geo_lng=20) then raise exception 'Stale commit modified data'; end if;
  update public.stores set geo_lat=null,geo_lng=null where id=s;
  -- Even a new category becoming existing changes the approved preview.
  insert into public.items(user_id,name,category) values(o,marker||'_concurrent',marker||'_category') returning id into fresh;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
   raise exception 'Stale category accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  delete from public.items where id=fresh;
  -- Inject a late failure after purchases/items and before final receipt.
  alter table public.stores add constraint fixture_reject_zero_pair check (geo_lat is distinct from 0::double precision or name not like '__geo_test_%_existing');
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
   raise exception 'Injected store failure did not fire' using errcode='ZX001';
  exception when check_violation then null; end;
  if (select count(*) from public.purchases)<>baseline+1 or exists(select 1 from public.stores where name=marker||'_new_store') or exists(select 1 from public.items where name=marker||'_new_item') or (select manufacturer_url from public.items where id=i) is not null or (select product_url from public.purchases where id=oldp) is not null or boozer_import.get_import_draft('dev',(d->>'id')::uuid)->>'status'<>'open' then raise exception 'Late failure did not roll back'; end if;
  alter table public.stores drop constraint fixture_reject_zero_pair;
  r:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  if r->>'purchase_count'<>'3' or jsonb_array_length(r->'new_store_ids')<>1 or jsonb_array_length(r->'enriched_stores')<>1 or r->'catalog_changes' is distinct from v->'catalog_changes' then raise exception 'Wrong commit summary'; end if;
  if not exists(select 1 from public.stores where id=(r->'new_store_ids'->>0)::uuid and geo_lat=54.7 and geo_lng=25.3) or not exists(select 1 from public.stores where id=s and geo_lat=0 and geo_lng=0) then raise exception 'Coordinate write mismatch'; end if;
  if boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash') is distinct from r then raise exception 'Replay changed'; end if;
  -- Standalone existing-store enrichment creates no purchase.
  insert into public.stores(user_id,name) values(o,marker||'_standalone') returning id into fresh;
  q:=jsonb_build_object('lines','[]'::jsonb,'store_enrichments',jsonb_build_array(jsonb_build_object('store_id',fresh,'geo_lat',-90,'geo_lng',180)));
  d:=boozer_import.prepare_import('dev',q);
  if d->'preview'->'catalog_changes' is distinct from '{"new_purchases":0,"new_items":0,"new_categories":0,"new_stores":0,"enriched_items":0,"enriched_purchases":0,"enriched_stores":1}'::jsonb then raise exception 'Store-only summary wrong'; end if;
  begin
   perform boozer_import.prepare_import('dev',q||'{"wishlist_ids":[]}'::jsonb);
   raise exception 'Store-only wishlist accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  r:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  if r->>'purchase_count'<>'0' or not exists(select 1 from public.stores where id=fresh and geo_lat=-90 and geo_lng=180) or (select count(*) from public.purchases)<>baseline+4 then raise exception 'Store-only commit failed'; end if;
  raise exception 'Rollback all synthetic fixtures' using errcode='ZX002';
 exception when sqlstate 'ZX002' then null;
 end;
 if (select count(*) from public.purchases)<>baseline or (select count(*) from boozer_import.drafts)<>drafts_before or (select count(*) from public.items)<>items_before or (select count(*) from public.stores)<>stores_before then raise exception 'Fixture cleanup failed'; end if;
end $test$;
