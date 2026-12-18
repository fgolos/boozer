-- Synthetic fixtures only; contract.sql wraps this in a rollback.
do $test$
declare
 o uuid:=boozer_import.bound_owner('dev');
 marker text:='__completeness_'||gen_random_uuid()::text;
 s uuid; i uuid; w uuid; partial_store uuid; d jsonb; revised jsonb; p jsonb; receipt jsonb;
 maker text:='https://maker.example/product';
 difford text:='https://www.diffordsguide.com/beer-wine-spirits/123/test';
begin
 insert into public.stores(user_id,name) values(o,marker) returning id into s;
 insert into public.items(user_id,name,category) values(o,marker,'Test') returning id into i;
 insert into public.wishlist_entries(user_id,text) values(o,'Generic whisky') returning id into w;
 p:=jsonb_build_object('lines',jsonb_build_array(
  jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',1,'unit_price_eur',10),
  jsonb_build_object('store_name',marker||'_new','item_name',marker||'_new','category','Test','purchased_at',current_date,'quantity',1,'unit_price_eur',11)));
 d:=boozer_import.prepare_import('dev',p);
 if (select count(*) from jsonb_array_elements(d->'preview'->'completeness') c where c->>'status'='unresolved')<>8 then
  raise exception 'Missing findings for new and existing entities: %',d->'preview'->'completeness';
 end if;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Unresolved findings accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Resolve catalog completeness findings before committing' then raise; end if;
 end;
 p:=jsonb_set(p,'{lines,1}',(p->'lines'->1)||jsonb_build_object('manufacturer_url',maker,'diffords_url',difford,'geo_lat',0,'geo_lng',0,'product_url','https://seller.example/product'));
 p:=p||jsonb_build_object('item_enrichments',jsonb_build_array(jsonb_build_object('item_id',i,'manufacturer_url',maker,'diffords_url',difford)),
  'store_enrichments',jsonb_build_array(jsonb_build_object('store_id',s,'geo_lat',1,'geo_lng',2)));
 revised:=boozer_import.prepare_import('dev',p,(d->>'id')::uuid,1);
 if (select count(*) from jsonb_array_elements(revised->'preview'->'completeness') c where c->>'status'='unresolved' and c->>'field'='product_url')<>1 then
  raise exception 'Missing retailer URL not flagged';
 end if;
 begin
  perform boozer_import.commit_import('dev',(revised->>'id')::uuid,2,revised->>'approval_hash');
  raise exception 'Missing retailer URL accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Resolve catalog completeness findings before committing' then raise; end if;
 end;
 p:=jsonb_set(p,'{lines,0,product_url}','"https://seller.example/product"');
 revised:=boozer_import.prepare_import('dev',p,(d->>'id')::uuid,2);
 if revised->>'approval_hash'=d->>'approval_hash' or
   exists(select 1 from jsonb_array_elements(revised->'preview'->'completeness') c where c->>'status'<>'complete') then
  raise exception 'Same-draft enrichment not reflected';
 end if;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Old revision accepted' using errcode='ZX001';
 exception when raise_exception then null; end;
 receipt:=boozer_import.commit_import('dev',(revised->>'id')::uuid,3,revised->>'approval_hash');
 if receipt->>'purchase_count'<>'2' or not exists(select 1 from public.wishlist_entries where id=w) then
  raise exception 'Import or generic wishlist preservation failed';
 end if;
 if boozer_import.commit_import('dev',(revised->>'id')::uuid,3,revised->>'approval_hash') is distinct from receipt then
  raise exception 'Replay changed';
 end if;
 p:=jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('store_id',s,'item_id',i,'geo_lat',null,'geo_lng',null,'purchased_at',current_date-2,'quantity',1,'unit_price_eur',10,'product_url','https://seller.example/product')));
 d:=boozer_import.prepare_import('dev',p);
 if exists(select 1 from jsonb_array_elements(d->'preview'->'completeness') c where c->>'status'<>'complete') then
  raise exception 'Complete existing catalog flagged';
 end if;
 if not exists(select 1 from jsonb_array_elements(d->'preview'->'completeness') c where c->>'field'='store_coordinates' and c->'value'='[1,2]'::jsonb) then
  raise exception 'JSON null masked existing store coordinates';
 end if;
 update public.items set manufacturer_url=null where id=i;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Changed complete metadata accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Catalog, wishlist or duplicate context changed; revise and reconfirm' then raise; end if;
 end;
 update public.items set manufacturer_url=maker where id=i;
 perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');

 p:=jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('store_id',s,'item_name',marker||'_unavailable','category','Test','purchased_at',current_date,'quantity',1,'unit_price_eur',4)),
  'metadata_unavailable',jsonb_build_array(
   jsonb_build_object('line',1,'field','manufacturer_url','reason','No official product page found after searching manufacturer catalog'),
   jsonb_build_object('line',1,'field','diffords_url','reason','No matching product card found in the Diffords catalog'),
   jsonb_build_object('line',1,'field','product_url','reason','Physical retailer has no public product catalogue')));
 d:=boozer_import.prepare_import('dev',p);
 if (select count(*) from jsonb_array_elements(d->'preview'->'completeness') c where c->>'status'='unavailable')<>3 then
  raise exception 'Unavailable reasons missing from preview';
 end if;
 p:=jsonb_set(p,'{metadata_unavailable,0,reason}',to_jsonb('На сайте производителя подходящая страница не найдена'::text));
 revised:=boozer_import.prepare_import('dev',p,(d->>'id')::uuid,1);
 if revised->>'approval_hash'=d->>'approval_hash' or revised->'preview'->'completeness'->0->>'reason'<>p->'metadata_unavailable'->0->>'reason' then
  raise exception 'Changed unavailable reason not included in approval';
 end if;
 perform boozer_import.commit_import('dev',(revised->>'id')::uuid,2,revised->>'approval_hash');
 begin
  perform boozer_import.prepare_import('dev',jsonb_set(p,'{metadata_unavailable,0,reason}','"unknown"'));
  raise exception 'Vague reason accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Invalid metadata unavailable reason' then raise; end if;
 end;
 insert into public.stores(user_id,name,geo_lat) values(o,marker||'_partial',1) returning id into partial_store;
 p:=jsonb_build_object('lines',jsonb_build_array(
   jsonb_build_object('store_id',partial_store,'item_id',i,'purchased_at',current_date-3,'quantity',1,'unit_price_eur',10,'product_url','https://seller.example/product'),
   jsonb_build_object('store_name',marker||'_online','item_id',i,'purchased_at',current_date-3,'quantity',1,'unit_price_eur',10,'product_url','https://seller.example/product')),
  'metadata_unavailable',jsonb_build_array(
   jsonb_build_object('line',1,'field','store_coordinates','reason','Existing partial coordinates require separate management correction'),
   jsonb_build_object('line',2,'field','store_coordinates','reason','Online retailer has no physical store location')));
 d:=boozer_import.prepare_import('dev',p);
 if (select count(*) from jsonb_array_elements(d->'preview'->'completeness') c where c->>'field'='store_coordinates' and c->>'status'='unavailable')<>2 then
  raise exception 'Missing new or partial existing store reason';
 end if;
 perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
 if not exists(select 1 from public.stores where id=partial_store and geo_lat=1 and geo_lng is null) then
  raise exception 'Partial coordinates overwritten';
 end if;
end $test$;
