-- Contract v4: read-only analytics and explicitly approved, allowlisted management.
-- No new tables, no schema/data changes to public application tables.
-- The same draft/revision/hash, owner, locking, rollback and receipt replay rules apply.
create function boozer_import.checked_text(v jsonb,p_max integer,p_nullable boolean default false)
returns text language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare t text;
begin
 if v is null or v='null'::jsonb then
  if p_nullable then return null; end if;
  raise exception 'Required text';
 end if;
 if jsonb_typeof(v)<>'string' then raise exception 'Expected text'; end if;
 t:=v#>>'{}';
 if length(t)>p_max or (not p_nullable and (btrim(t)='' or t<>btrim(t))) then raise exception 'Invalid text length or surrounding whitespace'; end if;
 return t;
end $$;

create function boozer_import.checked_date(v jsonb)
returns date language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare t text;
begin
 t:=boozer_import.checked_text(v,10);
 if t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Expected ISO date'; end if;
 return t::date;
end $$;

-- Snapshot only explicitly supported domain fields; no photo URLs, credentials or user_id.
create function boozer_import.management_record(o uuid,k text,rid uuid)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare v jsonb;
begin
 case k
 when 'item' then select to_jsonb(t)-'user_id' into v from public.items t where t.id=rid and t.user_id=o;
 when 'store' then select to_jsonb(t)-'user_id' into v from public.stores t where t.id=rid and t.user_id=o;
 when 'purchase' then select to_jsonb(t)-'user_id'-'photo_urls' into v from public.purchases t where t.id=rid and t.user_id=o;
 when 'wish' then select to_jsonb(t)-'user_id' into v from public.wishlist_entries t where t.id=rid and t.user_id=o;
 else raise exception 'Unknown record kind';
 end case;
 if v is null then raise exception 'Unknown or foreign record'; end if;
 return v;
end $$;

create function boozer_import.get_management_record(p_environment text,p_kind text,p_id uuid)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment);
begin
 return boozer_import.management_record(o,p_kind,p_id);
end $$;

create function boozer_import.validate_management(o uuid,p jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare e jsonb; k text; op text; rid uuid; b jsonb; a jsonb; u jsonb; v jsonb; t text; coords jsonb; refs jsonb; result jsonb:='[]'; seen text[]:='{}'; name_keys text[]:='{}'; key text; allowed text[]; n bigint;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>262144
   or exists(select 1 from jsonb_object_keys(p) x where x not in ('changes','provenance'))
   or jsonb_typeof(p->'changes') is distinct from 'array' then raise exception 'Invalid management payload'; end if;
 if jsonb_array_length(p->'changes') not between 1 and 20 then raise exception 'Expected 1..20 explicit management changes'; end if;
 for e in select value from jsonb_array_elements(p->'changes') loop
  if jsonb_typeof(e) is distinct from 'object' or exists(select 1 from jsonb_object_keys(e) x where x not in ('op','id','set','provenance')) then raise exception 'Invalid management operation'; end if;
  op:=e->>'op'; k:=case op when 'update_item' then 'item' when 'update_store' then 'store' when 'update_purchase' then 'purchase' when 'add_wish' then 'wish' when 'update_wish' then 'wish' when 'remove_wish' then 'wish' else null end;
  if k is null then raise exception 'Unsupported management operation'; end if;
  refs:='{}'; rid:=null; b:=null; a:=null;
  if op='add_wish' then
   if e ? 'id' then raise exception 'New wish cannot specify an ID'; end if;
   b:=null;
  else
   if jsonb_typeof(e->'id') is distinct from 'string' then raise exception 'Exact record ID required'; end if;
   rid:=(e->>'id')::uuid; key:=k||':'||rid::text;
   if key=any(seen) then raise exception 'Repeated record in management batch'; end if;
   seen:=array_append(seen,key);
   b:=boozer_import.management_record(o,k,rid);
  end if;
  if op='remove_wish' then
   if e ? 'set' then raise exception 'Remove wish has no set fields'; end if;
  else
   u:=e->'set';
   if jsonb_typeof(u) is distinct from 'object' or u='{}'::jsonb then raise exception 'Expected nonempty set object'; end if;
   allowed:=case k when 'item' then array['name','category','manufacturer_url','diffords_url']
      when 'store' then array['name','geo_lat','geo_lng']
      when 'purchase' then array['item_id','store_id','purchased_at','quantity','unit_volume_ml','unit_price_eur','fx_currency','fx_unit_price','product_url','notes','legacy_name']
      else array['text','notes'] end;
   if exists(select 1 from jsonb_object_keys(u) x where not x=any(allowed)) then raise exception 'Unsupported management field'; end if;
   a:=coalesce(b,'{}')||u;
   if k in ('item','store') then
    if u ? 'name' then
     t:=boozer_import.checked_text(u->'name',300);
     if k='item' and exists(select 1 from public.items x where x.user_id=o and x.id<>rid and boozer_import.norm(x.name)=boozer_import.norm(t)) then raise exception 'Item name already exists; merging is not supported'; end if;
     if k='store' and exists(select 1 from public.stores x where x.user_id=o and x.id<>rid and boozer_import.norm(x.name)=boozer_import.norm(t)) then raise exception 'Store name already exists; merging is not supported'; end if;
     key:=k||':'||boozer_import.norm(t);
     if key=any(name_keys) then raise exception 'Conflicting names in management batch'; end if;
     name_keys:=array_append(name_keys,key);
    end if;
    if k='item' then
     if u ? 'category' then perform boozer_import.checked_text(u->'category',150); end if;
     if u ? 'manufacturer_url' then perform boozer_import.checked_url(u->'manufacturer_url'); end if;
     if u ? 'diffords_url' then perform boozer_import.checked_url(u->'diffords_url',true); end if;
     select count(*) into n from public.purchases where user_id=o and item_id=rid;
     refs:=jsonb_build_object('linked_purchases',n,'confirmed_aliases',(select count(*) from boozer_import.aliases where owner_id=o and item_id=rid));
    else
     if u ?| array['geo_lat','geo_lng'] then
      if not (u ? 'geo_lat' and u ? 'geo_lng') then raise exception 'Explicit full coordinate pair required'; end if;
      coords:=boozer_import.checked_coordinates(u->'geo_lat',u->'geo_lng');
      a:=a||jsonb_build_object('geo_lat',coords->0,'geo_lng',coords->1);
     end if;
     select count(*) into n from public.purchases where user_id=o and store_id=rid;
     refs:=jsonb_build_object('linked_purchases',n,'confirmed_aliases',(select count(*) from boozer_import.aliases where owner_id=o and store_id=rid));
    end if;
   elsif k='purchase' then
    if u ? 'purchased_at' then if boozer_import.checked_date(u->'purchased_at')>current_date then raise exception 'Future purchase date'; end if; end if;
    if u ? 'quantity' then perform boozer_import.positive_int(u->'quantity'); end if;
    if u ? 'unit_volume_ml' and u->'unit_volume_ml'<>'null'::jsonb then perform boozer_import.positive_int(u->'unit_volume_ml'); end if;
    if u ? 'unit_price_eur' then perform boozer_import.money(u->'unit_price_eur'); end if;
    if u ?| array['fx_currency','fx_unit_price'] then
     if not (u ? 'fx_currency' and u ? 'fx_unit_price') then raise exception 'Explicit FX pair required'; end if;
     if (a->>'fx_currency' is null)<>(a->>'fx_unit_price' is null) then raise exception 'Invalid FX pair'; end if;
     if a->>'fx_currency' is not null then
      if boozer_import.checked_text(a->'fx_currency',3) !~ '^[A-Z]{3}$' then raise exception 'Invalid FX currency'; end if;
      perform boozer_import.money(a->'fx_unit_price');
     end if;
    end if;
    if u ? 'product_url' then perform boozer_import.checked_url(u->'product_url'); end if;
    if u ? 'notes' then perform boozer_import.checked_text(u->'notes',4000,true); end if;
    if u ? 'legacy_name' then perform boozer_import.checked_text(u->'legacy_name',300,true); end if;
    if jsonb_typeof(a->'item_id') is distinct from 'string' or jsonb_typeof(a->'store_id') is distinct from 'string' then raise exception 'Exact item and store IDs required'; end if;
    refs:=jsonb_build_object('before_item',boozer_import.management_record(o,'item',(b->>'item_id')::uuid),'before_store',boozer_import.management_record(o,'store',(b->>'store_id')::uuid),
     'after_item',boozer_import.management_record(o,'item',(a->>'item_id')::uuid),'after_store',boozer_import.management_record(o,'store',(a->>'store_id')::uuid));
    if (a->'item_id',a->'store_id',a->'purchased_at') is distinct from (b->'item_id',b->'store_id',b->'purchased_at')
      and exists(select 1 from public.purchases x where x.user_id=o and x.id<>rid and x.item_id=(a->>'item_id')::uuid and x.store_id=(a->>'store_id')::uuid and x.purchased_at=(a->>'purchased_at')::date) then raise exception 'Purchase correction would collide with another purchase'; end if;
    refs:=refs||jsonb_build_object('before_total_eur',(b->>'quantity')::numeric*(b->>'unit_price_eur')::numeric,'after_total_eur',(a->>'quantity')::numeric*(a->>'unit_price_eur')::numeric);
   else
    t:=boozer_import.checked_text(a->'text',1000);
    if u ? 'notes' then perform boozer_import.checked_text(u->'notes',4000,true); end if;
    if op='add_wish' then a:=jsonb_build_object('text',t,'notes',u->'notes'); end if;
    if op='add_wish' or u ? 'text' then
     if exists(select 1 from public.wishlist_entries x where x.user_id=o and x.id is distinct from rid and boozer_import.norm(x.text)=boozer_import.norm(t)) then raise exception 'Wishlist entry already exists'; end if;
     key:='wish:'||boozer_import.norm(t);
     if key=any(name_keys) then raise exception 'Conflicting wishlist text in management batch'; end if;
     name_keys:=array_append(name_keys,key);
    end if;
   end if;
   if b is not null and a=b then raise exception 'No effective change'; end if;
  end if;
  result:=result||jsonb_build_array(jsonb_build_object('op',op,'kind',k,'id',rid,'before',b,'after',a,'fields',case when op='remove_wish' then '[]'::jsonb else (select coalesce(jsonb_agg(x order by x),'[]') from jsonb_object_keys(u) x where b is null or b->x is distinct from a->x) end,'references',refs,'provenance',e->'provenance'));
 end loop;
 -- No hidden cross-operation collisions: check final purchase identities in the batch.
 if exists(select 1 from jsonb_array_elements(result) x join jsonb_array_elements(result) y on x->>'id'<y->>'id'
   where x->>'kind'='purchase' and y->>'kind'='purchase'
   and (x->'after'->'item_id',x->'after'->'store_id',x->'after'->'purchased_at')=(y->'after'->'item_id',y->'after'->'store_id',y->'after'->'purchased_at')
   and ((x->'before'->'item_id',x->'before'->'store_id',x->'before'->'purchased_at') is distinct from (x->'after'->'item_id',x->'after'->'store_id',x->'after'->'purchased_at') or (y->'before'->'item_id',y->'before'->'store_id',y->'before'->'purchased_at') is distinct from (y->'after'->'item_id',y->'after'->'store_id',y->'after'->'purchased_at'))) then raise exception 'Conflicting corrected purchases in batch'; end if;
 return jsonb_build_object('contract_version',4,'mode','management','changes',result,'change_count',jsonb_array_length(result));
end $$;

-- Internal helper invoked only by commit_import after locked revalidation.
-- Reject arbitrary owner/role and do not expose this as a normal conversational operation.
create function boozer_import.apply_management(o uuid,changes jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare e jsonb; a jsonb; rid uuid; op text; k text; v_count integer; output jsonb:='[]'; actual jsonb; i public.items%rowtype; s public.stores%rowtype; p public.purchases%rowtype; w public.wishlist_entries%rowtype;
begin
 for e in select value from jsonb_array_elements(changes) loop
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
 return output;
end $$;

-- Typed full-history query: no dynamic SQL. Group results and totals are calculated
-- before pagination. Snapshot detects changes between detail or aggregate pages.
create function boozer_import.query_purchases(p_environment text,p_filters jsonb default '{}',p_group_by text[] default '{}',p_order text default 'default',p_limit integer default 100,p_offset integer default 0,p_snapshot text default null)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment); f jsonb:=p_filters; dims text[]:=p_group_by; dfrom date; dto date; q text; a text; snap text; n bigint; groups bigint; totals jsonb; rows jsonb;
begin
 if jsonb_typeof(f) is distinct from 'object' or octet_length(f::text)>32768 or exists(select 1 from jsonb_object_keys(f) x where x not in ('from','through','query','item_ids','store_ids','purchase_ids','categories','unit_volume_ml','fx_currency')) then raise exception 'Invalid analytics filter'; end if;
 if dims is null or cardinality(dims)>4 or exists(select 1 from unnest(dims) x where x is null or x not in ('year','month','day','item','category','store','volume','currency')) or cardinality(dims)<>(select count(distinct x) from unnest(dims) x) then raise exception 'Invalid grouping dimensions'; end if;
 if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 or p_order is null or p_order not in ('default','group_asc','spend_desc','quantity_desc','count_desc','date_desc','date_asc') then raise exception 'Invalid analytics paging or sort'; end if;
 if cardinality(dims)=0 and p_order not in ('default','date_desc','date_asc','spend_desc','quantity_desc') then raise exception 'Invalid detail sort'; end if;
 if cardinality(dims)>0 and p_order in ('date_desc','date_asc') then raise exception 'Invalid grouped sort'; end if;
 if f ? 'from' then dfrom:=boozer_import.checked_date(f->'from'); end if;
 if f ? 'through' then dto:=boozer_import.checked_date(f->'through'); end if;
 if dfrom>dto then raise exception 'Invalid date range'; end if;
 if f ? 'query' then q:=lower(boozer_import.checked_text(f->'query',300)); end if;
 foreach a in array array['item_ids','store_ids','purchase_ids','categories'] loop
  if f ? a then
   if jsonb_typeof(f->a) is distinct from 'array' or jsonb_array_length(f->a) not between 1 and 500 or exists(select 1 from jsonb_array_elements(f->a) x where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 300) then raise exception 'Invalid filter array'; end if;
   if a<>'categories' then perform (x#>>'{}')::uuid from jsonb_array_elements(f->a) x; end if;
  end if;
 end loop;
 if f ? 'unit_volume_ml' and f->'unit_volume_ml'<>'null'::jsonb then perform boozer_import.positive_int(f->'unit_volume_ml'); end if;
 if f ? 'fx_currency' and f->'fx_currency'<>'null'::jsonb then if boozer_import.checked_text(f->'fx_currency',3) !~ '^[A-Z]{3}$' then raise exception 'Invalid currency'; end if; end if;
 with matched as materialized (
  select p.id,p.item_id,i.name item_name,i.category,p.store_id,s.name store_name,p.purchased_at,p.quantity,p.unit_volume_ml,p.unit_price_eur,p.fx_currency,p.fx_unit_price,p.product_url,p.notes,p.legacy_name,
     p.quantity::numeric*p.unit_price_eur total_eur,case when p.unit_volume_ml>0 then p.quantity::numeric*p.unit_volume_ml/1000 end liters
  from public.purchases p join public.items i on i.id=p.item_id and i.user_id=o join public.stores s on s.id=p.store_id and s.user_id=o
  where p.user_id=o and (dfrom is null or p.purchased_at>=dfrom) and (dto is null or p.purchased_at<=dto)
    and (q is null or position(q in lower(concat_ws(' ',i.name,i.category,s.name,p.legacy_name,p.notes)))>0)
    and (not f ? 'item_ids' or p.item_id in (select x::uuid from jsonb_array_elements_text(f->'item_ids') x))
    and (not f ? 'store_ids' or p.store_id in (select x::uuid from jsonb_array_elements_text(f->'store_ids') x))
    and (not f ? 'purchase_ids' or p.id in (select x::uuid from jsonb_array_elements_text(f->'purchase_ids') x))
    and (not f ? 'categories' or i.category in (select x from jsonb_array_elements_text(f->'categories') x))
    and (not f ? 'unit_volume_ml' or p.unit_volume_ml is not distinct from (f->>'unit_volume_ml')::integer)
    and (not f ? 'fx_currency' or p.fx_currency is not distinct from f->>'fx_currency')
 ), grouped as (
  select key,count(*) purchase_count,sum(quantity::bigint) quantity, sum(total_eur) spend_eur,
    min(unit_price_eur) min_unit_price_eur,max(unit_price_eur) max_unit_price_eur,round(sum(total_eur)/nullif(sum(quantity::numeric),0),4) avg_unit_price_eur,
    sum(liters) known_liters,count(*) filter(where liters is null) unknown_volume_count,
    round(sum(total_eur) filter(where liters is not null)/nullif(sum(liters),0),4) price_per_known_liter_eur,
    min(purchased_at) first_date,max(purchased_at) last_date
  from matched m cross join lateral (select coalesce(jsonb_object_agg(dim,val),'{}'::jsonb) key from
    (select dim,case dim when 'year' then to_jsonb(to_char(m.purchased_at,'YYYY')) when 'month' then to_jsonb(to_char(m.purchased_at,'YYYY-MM')) when 'day' then to_jsonb(m.purchased_at)
     when 'item' then jsonb_build_object('id',m.item_id,'name',m.item_name) when 'category' then to_jsonb(m.category)
     when 'store' then jsonb_build_object('id',m.store_id,'name',m.store_name) when 'volume' then to_jsonb(m.unit_volume_ml)
     when 'currency' then to_jsonb(coalesce(m.fx_currency,'EUR')) end val from unnest(dims) dim) z) k
  where cardinality(dims)>0 group by key
 ), records as (
  select to_jsonb(m) row, m.total_eur spend,m.quantity::numeric qty,1::bigint cnt,m.purchased_at dt,m.id::text tie,null::jsonb key from matched m where cardinality(dims)=0
  union all
  select to_jsonb(g),g.spend_eur,g.quantity,g.purchase_count,g.last_date,g.key::text,g.key from grouped g
 ), page as (
  select row,row_number() over(order by case when p_order='spend_desc' then spend end desc nulls last,
    case when p_order='quantity_desc' then qty end desc nulls last,case when p_order='count_desc' then cnt end desc nulls last,
    case when p_order='date_asc' then dt end asc nulls last,case when cardinality(dims)=0 and p_order in ('default','date_desc') then dt end desc nulls last,
    case when cardinality(dims)>0 then key end asc nulls last,tie) rn
  from records
 )
 select (select count(*) from matched),(select count(*) from records),
   (select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(m) order by id),'[]')::text,'UTF8')),'hex') from matched m),
   (select jsonb_build_object('purchase_count',count(*),'quantity',coalesce(sum(quantity::bigint),0),'spend_eur',coalesce(sum(total_eur),0),
    'min_unit_price_eur',min(unit_price_eur),'max_unit_price_eur',max(unit_price_eur),'avg_unit_price_eur',round(sum(total_eur)/nullif(sum(quantity::numeric),0),4),
    'known_liters',sum(liters),'unknown_volume_count',count(*) filter(where liters is null),'price_per_known_liter_eur',round(sum(total_eur) filter(where liters is not null)/nullif(sum(liters),0),4),'first_date',min(purchased_at),'last_date',max(purchased_at)) from matched),
   (select coalesce(jsonb_agg(row order by rn),'[]') from page where rn>p_offset and rn<=p_offset::bigint+p_limit)
 into n,groups,snap,totals,rows;
 if p_snapshot is not null and p_snapshot<>snap then raise exception 'Analytics snapshot changed; restart query'; end if;
 return jsonb_build_object('environment',p_environment,'contract_version',4,'filters',f,'group_by',to_jsonb(dims),'order',p_order,'matched_purchases',n,'result_count',groups,'totals',totals,'rows',rows,'snapshot',snap,'next_offset',case when p_offset::bigint+p_limit<groups then p_offset::bigint+p_limit else null end);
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
  if p_payload ? 'changes' then return boozer_import.validate_management(p_owner,p_payload); end if;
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
  return v_enrichment||jsonb_build_object('contract_version',4,'catalog_changes',v_changes,'lines',v_lines,'wishlist_removals',v_wishlist,'purchase_total_eur',v_sum,'adjustment_eur',v_adjustment,
    'receipt_total_eur',v_expected,'adjustment_note',p_payload->>'adjustment_note','duplicate_candidates',v_has_dups,
    'duplicate_override',coalesce((p_payload->>'duplicate_override')::boolean,false),'receipt_key',v_receipt_key,
    'receipt_key_already_imported',exists(select 1 from boozer_import.drafts where owner_id=p_owner and status='committed' and payload->>'receipt_key'=v_receipt_key));
end $$;

create or replace function boozer_import.get_import_context(p_environment text,p_query text default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment);
begin
 return jsonb_build_object('environment',p_environment,'contract_version',4,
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
 if v_preview->>'mode'='management' then
   update boozer_import.drafts set status='committed',updated_at=now(),receipt=jsonb_build_object(
     'id',d.id,'revision',d.revision,'approval_hash',d.approval_hash,'status','committed','environment',p_environment,
     'mode','management','changes',boozer_import.apply_management(o,v_preview->'changes'),'change_count',jsonb_array_length(v_preview->'changes'))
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


revoke all on all functions in schema boozer_import from public, anon, authenticated, service_role;
grant execute on all functions in schema boozer_import to postgres;
