-- Keep the management writer inside the approval-gated commit function, not independently callable.
create or replace function boozer_import.commit_import(p_environment text,p_id uuid,p_revision integer,p_approval_hash text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
 o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype; v_preview jsonb; l jsonb; w jsonb;
 v_store uuid; v_item uuid; v_purchase uuid; v_alias text; v_count integer; v_deleted integer:=0;
 v_purchases jsonb:='[]'; v_items jsonb:='[]'; v_stores jsonb:='[]'; v_aliases jsonb:='[]'; v_removed jsonb:='[]'; e jsonb; v_enriched_items jsonb:='[]'; v_enriched_purchases jsonb:='[]'; v_enriched_stores jsonb:='[]'; v_management_changes jsonb;
begin
 -- Serialize import commits and manual domain writes during revalidation + commit.
 lock table public.stores,public.items,public.purchases,public.wishlist_entries,boozer_import.aliases in share row exclusive mode;
 select * into d from boozer_import.drafts where id=p_id and owner_id=o for update;
 if not found or d.revision is distinct from p_revision or d.approval_hash is distinct from p_approval_hash then raise exception 'Stale or unknown approval'; end if;
 if d.status='committed' then return d.receipt; end if;
 if d.status<>'open' or d.expires_at<=now() then raise exception 'Draft is closed or expired'; end if;
 v_preview:=boozer_import.validate_payload(o,d.payload);
 if v_preview is distinct from d.preview then raise exception 'Catalog, wishlist or duplicate context changed; revise and reconfirm'; end if;
 if v_preview->>'mode'='management' then
  declare e jsonb; a jsonb; rid uuid; op text; k text; v_count integer; output jsonb:='[]'; actual jsonb; i public.items%rowtype; s public.stores%rowtype; p public.purchases%rowtype; w public.wishlist_entries%rowtype;
begin
 for e in select value from jsonb_array_elements(v_preview->'changes') loop
  op:=e->>'op'; k:=e->>'kind'; rid:=(e->>'id')::uuid; a:=e->'after';
  if op='update_item' then
   i:=jsonb_populate_record(null::public.items,a);
   update public.items set name=i.name,category=i.category,manufacturer_url=i.manufacturer_url,diffords_url=i.diffords_url where id=rid and user_id=o;
  elsif op='update_store' then
   s:=jsonb_populate_record(null::public.stores,a);
   update public.stores set name=s.name,geo_lat=s.geo_lat,geo_lng=s.geo_lng where id=rid and user_id=o;
  elsif op='update_purchase' then
   p:=jsonb_populate_record(null::public.purchases,a);
   update public.purchases set item_id=p.item_id,store_id=p.store_id,purchased_at=p.purchased_at,quantity=p.quantity,unit_volume_ml=p.unit_volume_ml,unit_price_eur=p.unit_price_eur,fx_currency=p.fx_currency,fx_unit_price=p.fx_unit_price,product_url=p.product_url,notes=p.notes,legacy_name=p.legacy_name where id=rid and user_id=o;
  elsif op='add_wish' then
   insert into public.wishlist_entries(user_id,text,notes) values(o,a->>'text',a->>'notes') returning id into rid;
  elsif op='update_wish' then
   w:=jsonb_populate_record(null::public.wishlist_entries,a);
   update public.wishlist_entries set text=w.text,notes=w.notes where id=rid and user_id=o;
  elsif op='remove_wish' then
   delete from public.wishlist_entries where id=rid and user_id=o;
  else raise exception 'Unsupported management operation';
  end if;
  get diagnostics v_count=row_count;
  if v_count<>1 then raise exception 'Management mutation failed'; end if;
  actual:=null;
  if op<>'remove_wish' then actual:=boozer_import.management_record(o,k,rid); end if;
  output:=output||jsonb_build_array(e||jsonb_build_object('id',rid,'actual',actual));
 end loop;

  v_management_changes:=output;
  end;
   update boozer_import.drafts set status='committed',updated_at=now(),receipt=jsonb_build_object(
     'id',d.id,'revision',d.revision,'approval_hash',d.approval_hash,'status','committed','environment',p_environment,
     'mode','management','changes',v_management_changes,'change_count',jsonb_array_length(v_preview->'changes'))
   where id=d.id returning * into d;
   return d.receipt;
 end if;
 if (v_preview->>'receipt_key_already_imported')::boolean then raise exception 'Receipt key already imported'; end if;
 if (v_preview->>'duplicate_candidates')::boolean and not (v_preview->>'duplicate_override')::boolean then raise exception 'Review duplicate candidates before committing'; end if;
 for l in select value from jsonb_array_elements(v_preview->'lines') loop
   v_store:=(l->>'store_id')::uuid; v_item:=(l->>'item_id')::uuid;
   if v_store is null then
     select id into v_store from public.stores where user_id=o and boozer_import.norm(name)=boozer_import.norm(l->>'store_name');
     if not found then
       insert into public.stores(user_id,name,geo_lat,geo_lng) values(o,l->>'store_name',(l->>'geo_lat')::double precision,(l->>'geo_lng')::double precision) returning id into v_store;
       v_stores:=v_stores||jsonb_build_array(v_store);
     end if;
   end if;
   if v_item is null then
     select id into v_item from public.items where user_id=o and boozer_import.norm(name)=boozer_import.norm(l->>'item_name');
     if not found then
       insert into public.items(user_id,name,category,manufacturer_url,diffords_url) values(o,l->>'item_name',l->>'category',l->>'manufacturer_url',l->>'diffords_url') returning id into v_item;
       v_items:=v_items||jsonb_build_array(v_item);
     end if;
   end if;
   insert into public.purchases(user_id,store_id,item_id,purchased_at,quantity,unit_volume_ml,unit_price_eur,fx_currency,fx_unit_price,product_url,notes)
   values(o,v_store,v_item,(l->>'purchased_at')::date,(l->>'quantity')::integer,(l->>'unit_volume_ml')::integer,(l->>'unit_price_eur')::numeric,
      l->>'fx_currency',(l->>'fx_unit_price')::numeric,l->>'product_url',l->>'notes') returning id into v_purchase;
   v_purchases:=v_purchases||jsonb_build_array(jsonb_build_object('id',v_purchase,'item_id',v_item,'store_id',v_store,'quantity',l->'quantity','unit_price_eur',l->'unit_price_eur'));
   v_alias:=l->>'confirmed_alias';
   if v_alias is not null then
     insert into boozer_import.aliases(owner_id,store_id,alias_key,item_id) values(o,v_store,v_alias,v_item) on conflict do nothing;
     if not exists(select 1 from boozer_import.aliases where owner_id=o and store_id=v_store and alias_key=v_alias and item_id=v_item)
     then raise exception 'Alias conflict'; end if;
     v_aliases:=v_aliases||jsonb_build_array(jsonb_build_object('store_id',v_store,'alias',v_alias,'item_id',v_item));
   end if;
 end loop;
 for e in select value from jsonb_array_elements(v_preview->'item_enrichments') loop
   update public.items set manufacturer_url=coalesce(manufacturer_url,e->>'manufacturer_url'),diffords_url=coalesce(diffords_url,e->>'diffords_url')
   where id=(e->>'item_id')::uuid and user_id=o;
   get diagnostics v_count=row_count;
   if v_count<>1 then raise exception 'Item enrichment failed'; end if;
   v_enriched_items:=v_enriched_items||jsonb_build_array(e);
 end loop;
 for e in select value from jsonb_array_elements(v_preview->'purchase_enrichments') loop
   update public.purchases set product_url=e->>'product_url' where id=(e->>'purchase_id')::uuid and user_id=o and product_url is null;
   get diagnostics v_count=row_count;
   if v_count<>1 then raise exception 'Purchase enrichment failed'; end if;
   v_enriched_purchases:=v_enriched_purchases||jsonb_build_array(e);
 end loop;
 for e in select value from jsonb_array_elements(v_preview->'store_enrichments') loop
   update public.stores set geo_lat=(e->>'geo_lat')::double precision,geo_lng=(e->>'geo_lng')::double precision
   where id=(e->>'store_id')::uuid and user_id=o and geo_lat is null and geo_lng is null;
   get diagnostics v_count=row_count;
   if v_count<>1 then raise exception 'Store enrichment failed'; end if;
   v_enriched_stores:=v_enriched_stores||jsonb_build_array(e);
 end loop;
 for w in select value from jsonb_array_elements(v_preview->'wishlist_removals') loop
   delete from public.wishlist_entries where id=(w->>'id')::uuid and user_id=o;
   get diagnostics v_count=row_count;
   if v_count<>1 then raise exception 'Wishlist changed'; end if;
   v_removed:=v_removed||jsonb_build_array(w->'id'); v_deleted:=v_deleted+1;
 end loop;
 update boozer_import.drafts set status='committed',updated_at=now(),receipt=jsonb_build_object(
   'id',d.id,'revision',d.revision,'approval_hash',d.approval_hash,'status','committed','environment',p_environment,
   'purchases',v_purchases,'purchase_count',jsonb_array_length(v_purchases),'new_item_ids',v_items,'new_store_ids',v_stores,
   'enriched_items',v_enriched_items,'enriched_purchases',v_enriched_purchases,'enriched_stores',v_enriched_stores,'catalog_changes',v_preview->'catalog_changes','aliases',v_aliases,'wishlist_removed_ids',v_removed,'wishlist_removed_count',v_deleted,
   'purchase_total_eur',v_preview->'purchase_total_eur','adjustment_eur',v_preview->'adjustment_eur','receipt_total_eur',v_preview->'receipt_total_eur')
 where id=d.id returning * into d;
 return d.receipt;
end $$;


drop function boozer_import.apply_management(uuid,jsonb);
revoke all on all functions in schema boozer_import from public, anon, authenticated, service_role;
grant execute on all functions in schema boozer_import to postgres;
