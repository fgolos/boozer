-- Synthetic My Bar fixtures; contract.sql wraps this in a rollback.
do $test$
declare
 o uuid:=boozer_import.bound_owner('dev'); marker text:='__bar_'||gen_random_uuid()::text;
 s uuid; i uuid; i2 uuid; untracked uuid; p uuid; p2 uuid; b1 uuid; b2 uuid; b3 uuid; d jsonb; v jsonb; r jsonb; inv jsonb; bad jsonb; rev bigint;
 maker text:='https://maker.example/product'; difford text:='https://www.diffordsguide.com/beer-wine-spirits/123/test';
 seller text:='https://seller.example/product';
begin
 insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,marker||'_store',1,2) returning id into s;
 insert into public.items(user_id,name,category,manufacturer_url,diffords_url) values(o,marker||'_rum',marker||'_cat',maker,difford) returning id into i;
 insert into public.items(user_id,name,category) values(o,marker||'_gin',marker||'_cat') returning id into i2;
 insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur,unit_volume_ml,product_url)
 values(o,i,s,current_date-10,2,20,700,seller) returning id into p;
 insert into public.purchases(user_id,item_id,store_id,purchased_at,quantity,unit_price_eur,product_url)
 values(o,i2,s,current_date-9,1,15,seller) returning id into p2;

 -- Management v5: bottle and catalog changes share one preview in request order.
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i,'quantity',2,'source','purchase','purchase_id',p,'volume_ml',700)),
   jsonb_build_object('op','add_wish','set',jsonb_build_object('text',marker||'_wish')),
   jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_name',marker||'_vermouth','category',marker||'_cat','quantity',1,
     'status','open','opened_at',current_date-3,'source','gift','notes','From a friend')))));
 v:=d->'preview';
 if v->>'contract_version'<>'5' or v->>'change_count'<>'3' or v->'changes'->1->>'op'<>'add_wish'
   or v->'changes'->0->'references'->>'purchase_linked_bottles'<>'0' or v->'changes'->0->'references'->'purchase'->>'id'<>p::text
   or v->'changes'->0->'references'->>'purchase_store'<>marker||'_store' or v->'changes'->2->'references'->>'new_item'<>'true' then
  raise exception 'Bad My Bar management preview: %',v;
 end if;
 if exists(select 1 from public.bar_bottles where user_id=o) then raise exception 'Prepare created bottles'; end if;
 r:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
 if r->>'mode'<>'management' or jsonb_array_length(r->'changes'->0->'actual')<>2 or jsonb_array_length(r->'changes'->2->'actual')<>1
   or (select count(*) from public.bar_bottles where user_id=o and item_id=i and purchase_id=p and status='sealed' and source='purchase' and volume_ml=700)<>2
   or not exists(select 1 from public.bar_bottles b join public.items x on x.id=b.item_id
     where x.name=marker||'_vermouth' and b.status='open' and b.opened_at=current_date-3 and b.source='gift' and b.notes='From a friend')
   or not exists(select 1 from public.wishlist_entries where text=marker||'_wish') then
  raise exception 'My Bar management commit mismatch: %',r;
 end if;
 if boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash') is distinct from r then raise exception 'Replay changed'; end if;
 select id into b1 from public.bar_bottles where purchase_id=p order by id limit 1;
 select id into b2 from public.bar_bottles where purchase_id=p and id<>b1;

 -- Invalid additions, including saved and same-batch purchase capacity.
 for bad in select value from jsonb_array_elements(jsonb_build_array(
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i,'quantity',1,'source','purchase','purchase_id',p))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','purchase','purchase_id',p2)),
     jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','purchase','purchase_id',p2))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','purchase','purchase_id',p))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','gift','purchase_id',p2))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',51,'source','initial'))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','initial','status','finished'))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','shop'))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','initial','status','open','opened_at',current_date+2))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','initial','opened_at',current_date))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_name',marker||'_rum','category','Rum','quantity',1,'source','initial'))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'item_name','x','quantity',1,'source','initial'))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','set',jsonb_build_object('item_id',i2,'quantity',1,'source','initial','user_id',o))),
   jsonb_build_array(jsonb_build_object('op','add_bottles','id',b1,'set',jsonb_build_object('item_id',i2,'quantity',1,'source','initial')))
 )) loop
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('changes',bad));
   raise exception 'Invalid bottle addition accepted: %',bad using errcode='ZX001';
  exception when raise_exception then null; end;
 end loop;

 -- Linked purchases cannot silently lose stock or change item.
 begin
  perform boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
    jsonb_build_object('op','update_purchase','id',p,'set',jsonb_build_object('quantity',1)))));
  raise exception 'Linked purchase reduction accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm not like 'This purchase is linked to 2 My Bar bottle(s)%' then raise; end if;
 end;
 begin
  update public.purchases set item_id=i2 where id=p;
  raise exception 'Linked purchase item change accepted' using errcode='ZX001';
 exception when check_violation then null; end;
 begin
  insert into public.bar_bottles(user_id,item_id,purchase_id,source) values(o,i,p,'purchase');
  raise exception 'Purchase capacity trigger ignored' using errcode='ZX001';
 exception when check_violation then null; end;
 update public.purchases set quantity=3 where id=p;
 update public.purchases set quantity=2 where id=p;

 -- Status actions stamp dates automatically; a concurrent edit makes approval stale.
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','update_bottle','id',b1,'set',jsonb_build_object('status','open')))));
 v:=d->'preview'->'changes'->0;
 if v->'after'->>'opened_at'<>current_date::text or v->'fields'<>'["opened_at","status"]'::jsonb
   or v->'references'->'item'->>'id'<>i::text or v->'references'->>'item_active_bottles'<>'2' then
  raise exception 'Open transition preview wrong: %',v;
 end if;
 update public.bar_bottles set notes='Concurrent' where id=b1;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Stale bottle approval accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Catalog, wishlist or duplicate context changed; revise and reconfirm' then raise; end if;
 end;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','update_bottle','id',b1,'set',jsonb_build_object('status','open','opened_at',current_date-1,'notes',null)))));
 r:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
 if r->'changes'->0->'actual'->>'status'<>'open'
   or not exists(select 1 from public.bar_bottles where id=b1 and status='open' and opened_at=current_date-1 and notes is null) then
  raise exception 'Open commit mismatch: %',r;
 end if;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','update_bottle','id',b1,'set',jsonb_build_object('status','finished')),
   jsonb_build_object('op','update_bottle','id',b2,'set',jsonb_build_object('status','removed','removal_note','Duplicate entry')))));
 perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
 if not exists(select 1 from public.bar_bottles where id=b1 and status='finished' and opened_at=current_date-1 and finished_at=current_date)
   or not exists(select 1 from public.bar_bottles where id=b2 and status='removed' and removal_note='Duplicate entry' and opened_at is null) then
  raise exception 'Finish/remove commit mismatch';
 end if;
 select revision into rev from public.data_revisions where owner_id=o;
 insert into public.bar_bottles(user_id,item_id,source) values(o,i2,'initial') returning id into b3;
 if (select revision from public.data_revisions where owner_id=o)<>rev+1 then raise exception 'Bottle write did not advance the data revision'; end if;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','low')))));
 if d->'preview'->'changes'->0->'after'->'opened_at'<>'null'::jsonb then raise exception 'Low invented an opening date'; end if;
 update boozer_import.drafts set preview=jsonb_set(preview,'{contract_version}','4') where id=(d->>'id')::uuid;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Old management contract accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Revise the draft for the current management contract' then raise; end if;
 end;
 -- Correcting Low back to Open keeps an unknown opening date unknown.
 update public.bar_bottles set status='low' where id=b3;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('changes',jsonb_build_array(
   jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','open')))));
 if d->'preview'->'changes'->0->'after'->'opened_at'<>'null'::jsonb then raise exception 'Low to Open invented an opening date'; end if;
 update public.bar_bottles set status='sealed' where id=b3;

 for bad in select value from jsonb_array_elements(jsonb_build_array(
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','sealed'))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('removal_note','Spilled'))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('opened_at',current_date))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','finished','finished_at',current_date,'opened_at',current_date+1))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','gone'))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('user_id',o))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('purchase_id',p))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('purchase_id',p2,'source','gift'))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',gen_random_uuid(),'set',jsonb_build_object('status','open'))),
   jsonb_build_array(jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('status','open')),
     jsonb_build_object('op','update_bottle','id',b3,'set',jsonb_build_object('notes','Twice')))
 )) loop
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('changes',bad));
   raise exception 'Invalid bottle update accepted: %',bad using errcode='ZX001';
  exception when raise_exception then null; end;
 end loop;

 -- Import v6: optional per-line bar quantity, created atomically with the purchases.
 for bad in select value from jsonb_array_elements('[4,-1,1.5,"2",null]'::jsonb) loop
  begin
   perform boozer_import.prepare_import('dev',jsonb_build_object('lines',jsonb_build_array(
     jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',3,'unit_price_eur',19,'product_url',seller,'bar_quantity',bad))));
   raise exception 'Invalid bar_quantity accepted: %',bad using errcode='ZX001';
  exception when raise_exception then null; end;
 end loop;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('lines',jsonb_build_array(
   jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date,'quantity',3,'unit_volume_ml',700,'unit_price_eur',19,'product_url',seller,'bar_quantity',2),
   jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date-1,'quantity',1,'unit_price_eur',21,'product_url',seller))));
 v:=d->'preview';
 if v->>'contract_version'<>'6' or v->'lines'->0->>'bar_quantity'<>'2' or v->'lines'->1->>'bar_quantity'<>'0' or v->>'bar_bottle_count'<>'2'
   or exists(select 1 from jsonb_array_elements(v->'completeness') c where c->>'status'='unresolved') then
  raise exception 'Bad v6 import preview: %',v;
 end if;
 r:=boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
 if r->>'bar_bottle_count'<>'2' or jsonb_array_length(r->'bar_bottles')<>1 or r->'bar_bottles'->0->'purchase_id'<>r->'purchases'->0->'id'
   or jsonb_array_length(r->'bar_bottles'->0->'bottle_ids')<>2
   or (select count(*) from public.bar_bottles where purchase_id=(r->'purchases'->0->>'id')::uuid and status='sealed' and source='purchase' and volume_ml=700)<>2
   or exists(select 1 from public.bar_bottles where purchase_id=(r->'purchases'->1->>'id')::uuid) then
  raise exception 'v6 import commit mismatch: %',r;
 end if;
 if boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash') is distinct from r then raise exception 'Import replay changed'; end if;
 d:=boozer_import.prepare_import('dev',jsonb_build_object('lines',jsonb_build_array(
   jsonb_build_object('store_id',s,'item_id',i,'purchased_at',current_date-2,'quantity',1,'unit_price_eur',21,'product_url',seller))));
 update boozer_import.drafts set preview=jsonb_set(preview,'{contract_version}','5') where id=(d->>'id')::uuid;
 begin
  perform boozer_import.commit_import('dev',(d->>'id')::uuid,1,d->>'approval_hash');
  raise exception 'Old import contract accepted' using errcode='ZX001';
 exception when raise_exception then
  if sqlerrm<>'Revise the draft to check catalog completeness and My Bar quantities' then raise; end if;
 end;

 -- Inventory: tracked items only by default; untracked matches are explicit unknowns.
 inv:=boozer_import.get_bar_inventory('dev','{}');
 if inv->>'inventory_tracked'<>'true' or inv->>'status'<>'active' or inv->>'matched'<>'3' or inv->'untracked_items'<>'null'::jsonb
   or inv->'items'->0->>'name'<>marker||'_gin' or inv->'items'->1->>'item_id'<>i::text
   or inv->'items'->1->'counts'<>'{"sealed":2,"open":0,"low":0,"finished":1,"removed":1,"active":2}'::jsonb
   or jsonb_array_length(inv->'items'->1->'bottles')<>2 or inv->'items'->1->'bottles'->0->>'store_name'<>marker||'_store' then
  raise exception 'Bad default inventory: %',inv;
 end if;
 inv:=boozer_import.get_bar_inventory('dev',jsonb_build_object('query',upper(marker),'status','all','limit',1));
 if inv->>'matched'<>'3' or jsonb_array_length(inv->'items')<>1 or inv->>'next_offset'<>'1'
   or jsonb_array_length(inv->'items'->0->'bottles')<>1 or jsonb_array_length(inv->'untracked_items')<>0 then
  raise exception 'Bad query inventory: %',inv;
 end if;
 insert into public.items(user_id,name,category) values(o,marker||'_untracked',marker||'_cat') returning id into untracked;
 inv:=boozer_import.get_bar_inventory('dev',jsonb_build_object('item_ids',jsonb_build_array(i,untracked),'status','finished'));
 if inv->>'matched'<>'1' or inv->'items'->0->'bottles'->0->>'id'<>b1::text or inv->'untracked_items'->0->>'item_id'<>untracked::text then
  raise exception 'Bad item inventory: %',inv;
 end if;
 update public.bar_bottles set status='finished',finished_at=current_date where item_id=i2;
 inv:=boozer_import.get_bar_inventory('dev',jsonb_build_object('status','out_of_stock'));
 if inv->>'matched'<>'1' or inv->'items'->0->>'item_id'<>i2::text or inv->'items'->0->>'out_of_stock'<>'true' then
  raise exception 'Bad out-of-stock inventory: %',inv;
 end if;
 for bad in select value from jsonb_array_elements('[{"status":"gone"},{"limit":0},{"limit":101},{"offset":-1},{"query":7},{"item_ids":[]},{"extra":1}]'::jsonb) loop
  begin
   perform boozer_import.get_bar_inventory('dev',bad);
   raise exception 'Invalid inventory arguments accepted: %',bad using errcode='ZX001';
  exception when raise_exception then null; end;
 end loop;
 if boozer_import.get_management_record('dev','bottle',b1)->>'status'<>'finished' then raise exception 'Bottle record lookup failed'; end if;

 -- The OAuth gateway exposes inventory with its exact argument list.
 if not exists(select 1 from boozer_mcp.binding) then
  insert into neon_auth."oauthClient"("clientId",disabled) values(marker,false);
  insert into neon_auth."oauthConsent"("clientId","userId",scopes,resources) values(marker,o,'["openid"]','["https://bar.example/mcp"]');
  insert into neon_auth.session(id,"userId","expiresAt") values('33333333-3333-4333-8333-333333333333',o,now()+interval '1 hour');
  insert into boozer_mcp.binding(environment,owner_id,client_id,resource,enabled) values('dev',o,marker,'https://bar.example/mcp',true);
  inv:=boozer_mcp.call('dev',o,marker,'33333333-3333-4333-8333-333333333333','https://bar.example/mcp','get_bar_inventory','{"status":"all"}');
  if inv->>'matched'<>'3' or inv->>'status'<>'all' or jsonb_array_length(inv->'items')<>3 then raise exception 'Gateway inventory mismatch: %',inv; end if;
  begin
   perform boozer_mcp.call('dev',o,marker,'33333333-3333-4333-8333-333333333333','https://bar.example/mcp','get_bar_inventory','{"owner":"x"}');
   raise exception 'Gateway accepted an unknown argument' using errcode='ZX001';
  exception when raise_exception then null; end;
 end if;
end $test$;
