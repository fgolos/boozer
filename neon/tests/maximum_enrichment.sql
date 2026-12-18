-- DEV integration test; all fixture changes roll back, including successful commits.
do $test$
declare
 o uuid:=boozer_import.bound_owner('dev'); marker text:='__enrich_test_'||gen_random_uuid()::text;
 s uuid; i uuid; p uuid; d jsonb; result jsonb; payload jsonb; baseline bigint;
 maker text:='https://producer.example/products/test'; difford text:='https://www.diffordsguide.com/beer-wine-spirits/123/test';
 seller text:='https://seller.example/products/test'; new_id uuid;
begin
 select count(*) into baseline from public.purchases;
 if (boozer_import.get_import_context('dev',marker)->>'contract_version')::int<>4 then raise exception 'Wrong contract version'; end if;
 begin
  insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,marker,1,2) returning id into s;
  insert into public.items(user_id,name,category) values(o,marker,'Test') returning id into i;
  insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur,unit_volume_ml) values(o,i,s,current_date-1,1,7.50,700) returning id into p;
  payload:=jsonb_build_object('lines',jsonb_build_array(
    jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',1,'unit_price_eur',8,'product_url',seller),
    jsonb_build_object('store_id',s,'item_name',marker||'_new','category','Test','manufacturer_url',maker,'diffords_url',difford,'purchased_at',current_date,'quantity',1,'unit_price_eur',9,'product_url',seller)),
    'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'manufacturer_url',maker,'diffords_url',difford)),
    'purchase_enrichments',jsonb_build_array(jsonb_build_object('purchase_id',p,'product_url',seller)), 'receipt_total_eur',17);
  d:=boozer_import.prepare_import('dev',payload);
  if (select manufacturer_url from public.items where id=i) is not null or (select product_url from public.purchases where id=p) is not null then raise exception 'Prepare changed records'; end if;
  -- A competing manual edit makes the exact approved preview stale.
  update public.items set manufacturer_url='https://producer.example/products/other' where id=i;
  begin
   perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
   raise exception 'Overwriting existing link accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  if (select count(*) from public.purchases)<>baseline+1 or (select manufacturer_url from public.items where id=i)<>'https://producer.example/products/other' then raise exception 'Stale commit modified data'; end if;
  update public.items set manufacturer_url=null where id=i;
  d:=boozer_import.prepare_import('dev',payload,(d->>'id')::uuid,1);
  result:=boozer_import.commit_import('dev',(d->>'id')::uuid,2,d->>'approval_hash');
  if (result->>'purchase_count')::int<>2 or jsonb_array_length(result->'new_item_ids')<>1 or jsonb_array_length(result->'enriched_items')<>1 or jsonb_array_length(result->'enriched_purchases')<>1 then raise exception 'Unexpected commit counts'; end if;
  if result is distinct from boozer_import.commit_import('dev',(d->>'id')::uuid,2,d->>'approval_hash') then raise exception 'Replay differs'; end if;
  new_id:=(result->'new_item_ids'->>0)::uuid;
  if not exists(select 1 from public.items where id=i and manufacturer_url=maker and diffords_url=difford and category='Test') or not exists(select 1 from public.items where id=new_id and manufacturer_url=maker and diffords_url=difford) then raise exception 'Item links missing'; end if;
  if not exists(select 1 from public.purchases where id=p and product_url=seller and quantity=1 and unit_price_eur=7.50 and unit_volume_ml=700 and purchased_at=current_date-1) then raise exception 'Historical facts changed'; end if;
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('lines','[]'::jsonb,'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'manufacturer_url',maker))));
   raise exception 'Non-null manufacturer overwrite accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('lines','[]'::jsonb,'purchase_enrichments',jsonb_build_array(jsonb_build_object('purchase_id',p,'product_url',seller))));
   raise exception 'Non-null purchase URL overwrite accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  update public.items set diffords_url=null where id=i;
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('lines','[]'::jsonb,'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'diffords_url','https://other.example/beer-wine-spirits/123/test'))));
   raise exception 'Non-Difford URL accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('lines','[]'::jsonb,'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',gen_random_uuid(),'diffords_url',difford))));
   raise exception 'Foreign/unknown enrichment accepted' using errcode='ZX001';
  exception when raise_exception then null; end;
  d:=boozer_import.prepare_import('dev',jsonb_build_object('lines','[]'::jsonb,'item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'diffords_url',difford))));
  result:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  if (result->>'purchase_count')::int<>0 or (select count(*) from public.purchases)<>baseline+3 or not exists(select 1 from public.items where id=i and diffords_url=difford and manufacturer_url=maker) then raise exception 'Standalone enrichment failed'; end if;
  raise exception 'Rollback all synthetic records' using errcode='ZX002';
 exception when sqlstate 'ZX002' then null;
 end;
 if (select count(*) from public.purchases)<>baseline or exists(select 1 from public.items where name like marker||'%') or exists(select 1 from public.stores where name=marker) then raise exception 'Fixture cleanup failed'; end if;
end $test$;
