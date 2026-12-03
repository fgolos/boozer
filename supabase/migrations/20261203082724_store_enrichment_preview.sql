-- Contract v3: validated coordinate pairs and canonical preview/summary. No table DDL or data migration.
-- Old open previews must be revised; committed receipt replay is unchanged.
create function boozer_import.checked_coordinates(p_lat jsonb,p_lng jsonb)
returns jsonb language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare lat double precision; lng double precision;
begin
 if coalesce(p_lat,'null'::jsonb)='null'::jsonb and coalesce(p_lng,'null'::jsonb)='null'::jsonb then return null; end if;
 if jsonb_typeof(p_lat) is distinct from 'number' or jsonb_typeof(p_lng) is distinct from 'number' then raise exception 'Coordinates must be a complete numeric pair'; end if;
 if (p_lat#>>'{}')::numeric not between -90 and 90 or (p_lng#>>'{}')::numeric not between -180 and 180 then raise exception 'Coordinates out of range'; end if;
 lat:=(p_lat#>>'{}')::double precision; lng:=(p_lng#>>'{}')::double precision;
 return jsonb_build_array(lat,lng);
end $$;

create or replace function boozer_import.validate_enrichment(p_owner uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare e jsonb; i public.items%rowtype; p public.purchases%rowtype; s public.stores%rowtype;
 a jsonb:='[]'; b jsonb:='[]'; m text; f text; u text; seen_i uuid[]:='{}'; seen_p uuid[]:='{}'; seen_s uuid[]:='{}'; c jsonb:='[]'; coords jsonb;
begin
 if jsonb_typeof(coalesce(p_payload->'item_enrichments','[]'))<>'array' or jsonb_typeof(coalesce(p_payload->'purchase_enrichments','[]'))<>'array' or jsonb_typeof(coalesce(p_payload->'store_enrichments','[]'))<>'array' then raise exception 'Invalid enrichment arrays'; end if;
 if jsonb_array_length(coalesce(p_payload->'item_enrichments','[]'))>200 or jsonb_array_length(coalesce(p_payload->'purchase_enrichments','[]'))>200 or jsonb_array_length(coalesce(p_payload->'store_enrichments','[]'))>200 then raise exception 'Too many enrichments'; end if;
 for e in select value from jsonb_array_elements(coalesce(p_payload->'item_enrichments','[]')) loop
  if jsonb_typeof(e)<>'object' or exists(select 1 from jsonb_object_keys(e) k where k not in ('item_id','manufacturer_url','diffords_url')) then raise exception 'Invalid item enrichment'; end if;
  select * into i from public.items where id=(e->>'item_id')::uuid and user_id=p_owner;
  if not found or i.id=any(seen_i) then raise exception 'Unknown, foreign or repeated item'; end if;
  seen_i:=array_append(seen_i,i.id);
  m:=boozer_import.checked_url(e->'manufacturer_url'); f:=boozer_import.checked_url(e->'diffords_url',true);
  if (m is null and f is null) or (m is not null and i.manufacturer_url is not null) or (f is not null and i.diffords_url is not null) then raise exception 'Enrichment only fills missing links'; end if;
  a:=a||jsonb_build_array(jsonb_build_object('item_id',i.id,'item_name',i.name,'category',i.category,'before_manufacturer_url',i.manufacturer_url,'before_diffords_url',i.diffords_url,'manufacturer_url',m,'diffords_url',f));
 end loop;
 for e in select value from jsonb_array_elements(coalesce(p_payload->'purchase_enrichments','[]')) loop
  if jsonb_typeof(e)<>'object' or exists(select 1 from jsonb_object_keys(e) k where k not in ('purchase_id','product_url')) then raise exception 'Invalid purchase enrichment'; end if;
  select * into p from public.purchases where id=(e->>'purchase_id')::uuid and user_id=p_owner;
  if not found or p.id=any(seen_p) then raise exception 'Unknown, foreign or repeated purchase'; end if;
  seen_p:=array_append(seen_p,p.id);
  select * into s from public.stores where id=p.store_id and user_id=p_owner;
  if not found then raise exception 'Unknown or foreign purchase store'; end if;
  select * into i from public.items where id=p.item_id and user_id=p_owner;
  if not found then raise exception 'Unknown or foreign purchase item'; end if;
  u:=boozer_import.checked_url(e->'product_url');
  if u is null or p.product_url is not null then raise exception 'Enrichment only fills missing purchase URLs'; end if;
  b:=b||jsonb_build_array(jsonb_build_object('purchase_id',p.id,'item_id',i.id,'item_name',i.name,'store_id',s.id,'store_name',s.name,'purchased_at',p.purchased_at,'unit_volume_ml',p.unit_volume_ml,'before_product_url',p.product_url,'product_url',u));
 end loop;
 for e in select value from jsonb_array_elements(coalesce(p_payload->'store_enrichments','[]')) loop
  if jsonb_typeof(e)<>'object' or exists(select 1 from jsonb_object_keys(e) k where k not in ('store_id','geo_lat','geo_lng','provenance')) then raise exception 'Invalid store enrichment'; end if;
  select * into s from public.stores where id=(e->>'store_id')::uuid and user_id=p_owner;
  if not found or s.id=any(seen_s) then raise exception 'Unknown, foreign or repeated store'; end if;
  seen_s:=array_append(seen_s,s.id);
  coords:=boozer_import.checked_coordinates(e->'geo_lat',e->'geo_lng');
  if coords is null or s.geo_lat is not null or s.geo_lng is not null then raise exception 'Store enrichment requires a full pair and both existing coordinates missing'; end if;
  c:=c||jsonb_build_array(jsonb_build_object('store_id',s.id,'store_name',s.name,'before_geo_lat',s.geo_lat,'before_geo_lng',s.geo_lng,'geo_lat',coords->0,'geo_lng',coords->1,'provenance',e->'provenance'));
 end loop;
 return jsonb_build_object('item_enrichments',a,'purchase_enrichments',b,'store_enrichments',c);
end $$;

create or replace function boozer_import.validate_payload(p_owner uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  l jsonb; w jsonb; s public.stores%rowtype; i public.items%rowtype;
  v_store uuid; v_item uuid; v_wish uuid; v_alias text; v_alias_item uuid;
  v_store_name text; v_item_name text; v_category text; v_date date;
  v_qty integer; v_volume integer; v_price numeric; v_sum numeric := 0;
  v_adjustment numeric := 0; v_expected numeric; v_currency text;
  v_lines jsonb := '[]'; v_wishlist jsonb := '[]'; v_dups jsonb;
  v_seen_stores jsonb := '{}'; v_seen_items jsonb := '{}'; v_seen_aliases jsonb := '{}';
  v_store_key text; v_item_key text; v_alias_key text;
  v_has_dups boolean := false; v_receipt_key text; v_enrichment jsonb; v_m text; v_f text; v_coords jsonb; v_new_category boolean; v_changes jsonb;
begin
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>262144
    or exists (select 1 from jsonb_object_keys(p_payload) k where k not in
      ('lines','wishlist_ids','receipt_total_eur','adjustment_eur','adjustment_note','receipt_key','duplicate_override','provenance','item_enrichments','purchase_enrichments','store_enrichments'))
  then raise exception 'Invalid import payload'; end if;
  if jsonb_typeof(p_payload->'lines') is distinct from 'array' then raise exception 'Expected lines array'; end if;
  v_enrichment:=boozer_import.validate_enrichment(p_owner,p_payload);
  if jsonb_array_length(p_payload->'lines')>200 or (jsonb_array_length(p_payload->'lines')=0 and jsonb_array_length(v_enrichment->'item_enrichments')+jsonb_array_length(v_enrichment->'purchase_enrichments')+jsonb_array_length(v_enrichment->'store_enrichments')=0) then raise exception 'Expected purchases or enrichments'; end if;
  if jsonb_array_length(p_payload->'lines')=0 and (p_payload ?| array['receipt_key','receipt_total_eur','adjustment_eur','adjustment_note','wishlist_ids','duplicate_override']) then raise exception 'Enrichment-only draft cannot change purchase totals or wishlist'; end if;
  if p_payload ? 'duplicate_override' and jsonb_typeof(p_payload->'duplicate_override') is distinct from 'boolean' then
    raise exception 'duplicate_override must be boolean';
  end if;
  if p_payload ? 'receipt_key' and p_payload->'receipt_key' <> 'null'::jsonb then
    if jsonb_typeof(p_payload->'receipt_key') is distinct from 'string' then raise exception 'Invalid receipt key'; end if;
    v_receipt_key := p_payload->>'receipt_key';
    if v_receipt_key <> btrim(v_receipt_key) or length(v_receipt_key) not between 1 and 200 then raise exception 'Invalid receipt key'; end if;
  end if;
  if p_payload ? 'adjustment_eur' then v_adjustment:=boozer_import.money(p_payload->'adjustment_eur',true); end if;
  if v_adjustment<>0 and nullif(btrim(p_payload->>'adjustment_note'),'') is null then raise exception 'Explain the adjustment'; end if;
  if p_payload ? 'receipt_total_eur' and p_payload->'receipt_total_eur' <> 'null'::jsonb then
    v_expected:=boozer_import.money(p_payload->'receipt_total_eur');
  end if;
  for l in select value from jsonb_array_elements(p_payload->'lines') loop
    if jsonb_typeof(l) is distinct from 'object' or exists (select 1 from jsonb_object_keys(l) k where k not in
      ('store_id','store_name','item_id','item_name','category','purchased_at','quantity','unit_volume_ml','unit_price_eur','fx_currency','fx_unit_price','product_url','notes','confirmed_alias','provenance','manufacturer_url','diffords_url','geo_lat','geo_lng'))
    then raise exception 'Invalid line fields'; end if;
    v_store:=null; v_item:=null; v_alias_item:=null; v_volume:=null;
    v_store_name:=nullif(btrim(l->>'store_name'),''); v_item_name:=nullif(btrim(l->>'item_name'),'');
    v_category:=nullif(btrim(l->>'category'),'');
    v_coords:=boozer_import.checked_coordinates(l->'geo_lat',l->'geo_lng');
    v_m:=boozer_import.checked_url(l->'manufacturer_url'); v_f:=boozer_import.checked_url(l->'diffords_url',true);
    if l->>'store_id' is not null then
      if v_store_name is not null then raise exception 'Choose store ID or new store name, not both'; end if;
      if v_coords is not null then raise exception 'Use store_enrichments for existing stores'; end if;
      select * into s from public.stores where id=(l->>'store_id')::uuid and user_id=p_owner;
      if not found then raise exception 'Unknown or foreign store'; end if;
      v_store:=s.id; v_store_name:=s.name;
    else
      if v_store_name is null or length(v_store_name)>300 then raise exception 'Invalid store name'; end if;
      if exists(select 1 from public.stores where user_id=p_owner and boozer_import.norm(name)=boozer_import.norm(v_store_name))
      then raise exception 'Store already exists; choose an existing ID'; end if;
    end if;
    if l->>'item_id' is not null then
      if v_item_name is not null or v_category is not null then raise exception 'Choose item ID or new item fields, not both'; end if;
      select * into i from public.items where id=(l->>'item_id')::uuid and user_id=p_owner;
      if not found then raise exception 'Unknown or foreign item'; end if;
      v_item:=i.id; v_item_name:=i.name; v_category:=i.category;
      if v_m is not null or v_f is not null then raise exception 'Use item_enrichments for existing items'; end if;
    else
      if v_item_name is null or v_category is null or length(v_item_name)>300 or length(v_category)>150 then raise exception 'Invalid new item'; end if;
      if exists(select 1 from public.items where user_id=p_owner and boozer_import.norm(name)=boozer_import.norm(v_item_name))
      then raise exception 'Item already exists; choose an existing ID'; end if;
    end if;
    v_store_key:=coalesce(v_store::text,'new:'||boozer_import.norm(v_store_name));
    v_item_key:=coalesce(v_item::text,'new:'||boozer_import.norm(v_item_name));
    if v_seen_stores ? v_store_key and v_seen_stores->v_store_key<>jsonb_build_array(v_store_name,v_coords) then raise exception 'Inconsistent store names or coordinates'; end if;
    v_seen_stores:=v_seen_stores||jsonb_build_object(v_store_key,jsonb_build_array(v_store_name,v_coords));
    v_new_category:=v_item is null and not exists(select 1 from public.items where user_id=p_owner and category=v_category);
    if v_seen_items ? v_item_key and v_seen_items->v_item_key<>jsonb_build_array(v_item_name,v_category,v_m,v_f) then raise exception 'Inconsistent item names/categories'; end if;
    v_seen_items:=v_seen_items||jsonb_build_object(v_item_key,jsonb_build_array(v_item_name,v_category,v_m,v_f));
    if coalesce(l->>'purchased_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid ISO date'; end if;
    v_date:=(l->>'purchased_at')::date;
    if v_date>current_date then raise exception 'Future purchase date'; end if;
    v_qty:=boozer_import.positive_int(l->'quantity');
    if l->>'unit_volume_ml' is not null then v_volume:=boozer_import.positive_int(l->'unit_volume_ml'); end if;
    v_price:=boozer_import.money(l->'unit_price_eur');
    v_currency:=l->>'fx_currency';
    if (v_currency is null)<>(l->>'fx_unit_price' is null) or (v_currency is not null and v_currency !~ '^[A-Z]{3}$') then raise exception 'Invalid FX pair'; end if;
    if v_currency is not null then perform boozer_import.money(l->'fx_unit_price'); end if;
    perform boozer_import.checked_url(l->'product_url');
    if length(coalesce(l->>'notes',''))>4000 then raise exception 'Notes too long'; end if;
    v_alias:=nullif(boozer_import.norm(l->>'confirmed_alias'),'');
    if l->>'confirmed_alias' is not null and (v_alias is null or length(v_alias)>300) then raise exception 'Invalid confirmed alias'; end if;
    if v_alias is not null then
      v_alias_key:=jsonb_build_array(v_store_key,v_alias)::text;
      if v_seen_aliases ? v_alias_key and v_seen_aliases->>v_alias_key<>v_item_key then raise exception 'Conflicting aliases in batch'; end if;
      v_seen_aliases:=v_seen_aliases||jsonb_build_object(v_alias_key,v_item_key);
      select item_id into v_alias_item from boozer_import.aliases where owner_id=p_owner and store_id=v_store and alias_key=v_alias;
      if found and v_alias_item is distinct from v_item then raise exception 'Alias already belongs to another item'; end if;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('purchase_id',p.id,'quantity',p.quantity,'unit_price_eur',p.unit_price_eur,'unit_volume_ml',p.unit_volume_ml) order by p.id),'[]'::jsonb)
      into v_dups from public.purchases p where p.user_id=p_owner and p.store_id=v_store and p.item_id=v_item and p.purchased_at=v_date;
    v_has_dups:=v_has_dups or jsonb_array_length(v_dups)>0;
    v_sum:=v_sum+v_qty*v_price;
    v_lines:=v_lines||jsonb_build_array(jsonb_build_object('store_id',v_store,'store_name',v_store_name,'item_id',v_item,'item_name',v_item_name,
      'category',v_category,'new_item',v_item is null,'new_store',v_store is null,'new_category',v_new_category,'geo_lat',v_coords->0,'geo_lng',v_coords->1,'manufacturer_url',v_m,'diffords_url',v_f,'purchased_at',v_date,'quantity',v_qty,'unit_volume_ml',v_volume,'unit_price_eur',v_price,
      'fx_currency',v_currency,'fx_unit_price',l->'fx_unit_price','product_url',l->>'product_url','notes',l->>'notes',
      'confirmed_alias',v_alias,'duplicate_candidates',v_dups,'alias_item_id',v_alias_item,'provenance',l->'provenance'));
  end loop;
  if v_sum+v_adjustment<0 or (v_expected is not null and v_sum+v_adjustment<>v_expected) then raise exception 'Receipt total does not reconcile'; end if;
  if jsonb_typeof(coalesce(p_payload->'wishlist_ids','[]'::jsonb)) is distinct from 'array' then raise exception 'Invalid wishlist IDs'; end if;
  for w in select value from jsonb_array_elements(coalesce(p_payload->'wishlist_ids','[]'::jsonb)) loop
    if jsonb_typeof(w) is distinct from 'string' then raise exception 'Invalid wishlist ID'; end if;
    v_wish:=(w #>> '{}')::uuid;
    if v_wishlist @> jsonb_build_array(jsonb_build_object('id',v_wish)) then raise exception 'Repeated wishlist ID'; end if;
    select jsonb_build_object('id',id,'text',text,'notes',notes,'updated_at',updated_at) into w
      from public.wishlist_entries where id=v_wish and user_id=p_owner;
    if not found then raise exception 'Unknown or foreign wishlist entry'; end if;
    v_wishlist:=v_wishlist||jsonb_build_array(w);
  end loop;
  select jsonb_build_object(
    'new_purchases',jsonb_array_length(v_lines),
    'new_items',count(distinct boozer_import.norm(x->>'item_name')) filter(where (x->>'new_item')::boolean),
    'new_categories',count(distinct x->>'category') filter(where (x->>'new_category')::boolean),
    'new_stores',count(distinct boozer_import.norm(x->>'store_name')) filter(where (x->>'new_store')::boolean),
    'enriched_items',jsonb_array_length(v_enrichment->'item_enrichments'),
    'enriched_purchases',jsonb_array_length(v_enrichment->'purchase_enrichments'),
    'enriched_stores',jsonb_array_length(v_enrichment->'store_enrichments'))
  into v_changes from jsonb_array_elements(v_lines) x;
  return v_enrichment||jsonb_build_object('contract_version',3,'catalog_changes',v_changes,'lines',v_lines,'wishlist_removals',v_wishlist,'purchase_total_eur',v_sum,'adjustment_eur',v_adjustment,
    'receipt_total_eur',v_expected,'adjustment_note',p_payload->>'adjustment_note','duplicate_candidates',v_has_dups,
    'duplicate_override',coalesce((p_payload->>'duplicate_override')::boolean,false),'receipt_key',v_receipt_key,
    'receipt_key_already_imported',exists(select 1 from boozer_import.drafts where owner_id=p_owner and status='committed' and payload->>'receipt_key'=v_receipt_key));
end $$;

create or replace function boozer_import.get_import_context(p_environment text,p_query text default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment);
begin
 return jsonb_build_object('environment',p_environment,'contract_version',3,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'manufacturer_url',manufacturer_url,'diffords_url',diffords_url) order by name,id),'[]') from public.items where user_id=o),
  'stores',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'geo_lat',geo_lat,'geo_lng',geo_lng) order by name,id),'[]') from public.stores where user_id=o),
  'categories',(select coalesce(jsonb_agg(category order by category),'[]') from (select distinct category from public.items where user_id=o) c),
  'wishlist',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'text',text,'notes',notes) order by text,id),'[]') from public.wishlist_entries where user_id=o),
  'aliases',(select coalesce(jsonb_agg(jsonb_build_object('store_id',store_id,'alias',alias_key,'item_id',item_id) order by store_id,alias_key),'[]') from boozer_import.aliases where owner_id=o),
  'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.purchased_at desc,h.id),'[]') from
    (select p.id,p.item_id,i.name as item_name,p.store_id,s.name as store_name,p.purchased_at,p.quantity,p.unit_volume_ml,p.unit_price_eur,p.fx_currency,p.fx_unit_price,p.legacy_name,p.product_url
     from public.purchases p join public.items i on i.id=p.item_id and i.user_id=o join public.stores s on s.id=p.store_id and s.user_id=o
     where p.user_id=o and (p_query is null or position(lower(p_query) in lower(concat_ws(' ',i.name,s.name,p.legacy_name)))>0)
     order by p.purchased_at desc,p.id limit 200) h),
  'history_limit',200);
end $$;

create or replace function boozer_import.commit_import(p_environment text,p_id uuid,p_revision integer,p_approval_hash text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
 o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype; v_preview jsonb; l jsonb; w jsonb;
 v_store uuid; v_item uuid; v_purchase uuid; v_alias text; v_count integer; v_deleted integer:=0;
 v_purchases jsonb:='[]'; v_items jsonb:='[]'; v_stores jsonb:='[]'; v_aliases jsonb:='[]'; v_removed jsonb:='[]'; e jsonb; v_enriched_items jsonb:='[]'; v_enriched_purchases jsonb:='[]'; v_enriched_stores jsonb:='[]';
begin
 -- Serialize import commits and manual domain writes during revalidation + commit.
 lock table public.stores,public.items,public.purchases,public.wishlist_entries,boozer_import.aliases in share row exclusive mode;
 select * into d from boozer_import.drafts where id=p_id and owner_id=o for update;
 if not found or d.revision is distinct from p_revision or d.approval_hash is distinct from p_approval_hash then raise exception 'Stale or unknown approval'; end if;
 if d.status='committed' then return d.receipt; end if;
 if d.status<>'open' or d.expires_at<=now() then raise exception 'Draft is closed or expired'; end if;
 v_preview:=boozer_import.validate_payload(o,d.payload);
 if v_preview is distinct from d.preview then raise exception 'Catalog, wishlist or duplicate context changed; revise and reconfirm'; end if;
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


revoke all on all functions in schema boozer_import from public, anon, authenticated, service_role;
grant execute on all functions in schema boozer_import to postgres;
