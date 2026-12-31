-- My Bar V1: one row per physical bottle, atomic purchase + stock creation, and MCP support.
-- Import preview contract v6 adds per-line bar_quantity; management preview contract v5 adds
-- add_bottles/update_bottle. Read context and analytics remain contract v4.
begin;

-- Older baselines lack this table. Both paths install the same indexes, triggers and policies below.
create table if not exists public.bar_bottles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- No cascade: an Item still referenced by bottles cannot be deleted.
  item_id uuid not null references public.items(id),
  purchase_id uuid references public.purchases(id) on delete set null,
  volume_ml integer check (volume_ml > 0),
  status text not null default 'sealed' check (status in ('sealed', 'open', 'low', 'finished', 'removed')),
  source text not null check (source in ('purchase', 'gift', 'initial')),
  opened_at date,
  finished_at date,
  notes text check (notes is null or (length(notes) <= 4000 and btrim(notes) <> '')),
  removal_note text check (removal_note is null or (length(removal_note) <= 1000 and btrim(removal_note) <> '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bar_bottles_opened_check check (opened_at is null or status <> 'sealed'),
  constraint bar_bottles_finished_check check (finished_at is null or (status = 'finished' and (opened_at is null or finished_at >= opened_at))),
  constraint bar_bottles_removal_check check (removal_note is null or status = 'removed'),
  constraint bar_bottles_gift_check check (source <> 'gift' or purchase_id is null)
);

create index bar_bottles_user_status_idx on public.bar_bottles(user_id, status);
create index bar_bottles_item_id_idx on public.bar_bottles(item_id);
create index bar_bottles_purchase_id_idx on public.bar_bottles(purchase_id);

create trigger bar_bottles_updated_at before update on public.bar_bottles
  for each row execute function public.set_updated_at();
create trigger bar_bottles_data_revision after insert or update or delete on public.bar_bottles
  for each row execute function public.bump_data_revision();

-- Owner-scoped references and purchase capacity; foreign keys alone ignore ownership.
create function public.check_bar_bottle()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  b public.bar_bottles%rowtype;
  p public.purchases%rowtype;
  linked integer;
begin
  -- A cascading owner deletion may already have removed the row.
  select * into b from public.bar_bottles where id = new.id;
  if not found then return null; end if;
  if not exists (select 1 from public.items where id = b.item_id and user_id = b.user_id) then
    raise exception 'Item not found.' using errcode = '23503';
  end if;
  if b.purchase_id is not null then
    select * into p from public.purchases where id = b.purchase_id for no key update;
    if not found or p.user_id <> b.user_id or p.item_id <> b.item_id then
      raise exception 'The linked purchase must be for the same item.' using errcode = '23514';
    end if;
    select count(*) into linked from public.bar_bottles where purchase_id = p.id;
    if linked > p.quantity then
      raise exception 'This purchase has % bottle(s); % would be linked in My Bar.', p.quantity, linked using errcode = '23514';
    end if;
  end if;
  return null;
end;
$$;

create trigger bar_bottles_integrity after insert or update of user_id, item_id, purchase_id on public.bar_bottles
  for each row execute function public.check_bar_bottle();

-- Purchase corrections must not silently change physical stock.
create function public.check_purchase_bar_links()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  linked integer;
begin
  select count(*) into linked from public.bar_bottles where purchase_id = new.id;
  if linked > 0 and (new.item_id <> old.item_id or new.quantity < linked) then
    raise exception 'This purchase is linked to % My Bar bottle(s). Change or unlink those bottles first.', linked
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create trigger purchases_bar_links after update of item_id, quantity on public.purchases
  for each row execute function public.check_purchase_bar_links();

alter table public.bar_bottles enable row level security;
create policy "own bar bottles" on public.bar_bottles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy deny_direct_oauth on public.bar_bottles as restrictive for all to authenticated
  using ((current_setting('request.jwt.claims', true)::jsonb ? 'client_id') is false)
  with check ((current_setting('request.jwt.claims', true)::jsonb ? 'client_id') is false);

-- Mistaken bottles are marked Removed; there is no physical delete in the app.
revoke all on public.bar_bottles from public, anonymous, authenticated;
grant select, insert, update on public.bar_bottles to authenticated;
revoke all on function public.check_bar_bottle(), public.check_purchase_bar_links() from public, anonymous, authenticated;

-- PWA: purchase and its My Bar bottles in one transaction. A retry with the same
-- client-generated purchase ID returns the saved purchase without new stock; a retry
-- with changed details is refused, because only an explicit edit may change it.
create function public.create_purchase_atomic(p_id uuid, p_purchase jsonb, p_bar_quantity integer default 0)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  purchase public.purchases%rowtype;
  v_user uuid := (p_purchase->>'user_id')::uuid;
  v_store_id uuid := (p_purchase->>'store_id')::uuid;
  v_item_id uuid := (p_purchase->>'item_id')::uuid;
  store_name text := btrim(p_purchase->>'new_store_name');
  item_name text := btrim(p_purchase->>'new_item_name');
  item_category text := btrim(p_purchase->>'new_item_category');
  result jsonb;
begin
  if p_id is null or jsonb_typeof(p_purchase) is distinct from 'object' then
    raise exception 'Invalid purchase.';
  end if;

  select * into purchase from public.purchases where id = p_id;
  if found then
    if purchase.store_id is distinct from coalesce(v_store_id, purchase.store_id)
      or purchase.item_id is distinct from coalesce(v_item_id, purchase.item_id)
      or purchase.legacy_name is distinct from p_purchase->>'legacy_name'
      or purchase.purchased_at is distinct from (p_purchase->>'purchased_at')::date
      or purchase.quantity is distinct from (p_purchase->>'quantity')::integer
      or purchase.unit_volume_ml is distinct from (p_purchase->>'unit_volume_ml')::integer
      or purchase.unit_price_eur is distinct from (p_purchase->>'unit_price_eur')::numeric(12,2)
      or purchase.fx_currency is distinct from p_purchase->>'fx_currency'
      or purchase.fx_unit_price is distinct from (p_purchase->>'fx_unit_price')::numeric(12,2)
      or purchase.product_url is distinct from p_purchase->>'product_url'
      or purchase.notes is distinct from p_purchase->>'notes'
      or (v_store_id is null and not exists (select 1 from public.stores s where s.id = purchase.store_id and s.name = store_name
        and s.geo_lat is not distinct from (p_purchase->>'new_store_geo_lat')::double precision
        and s.geo_lng is not distinct from (p_purchase->>'new_store_geo_lng')::double precision))
      or (v_item_id is null and not exists (select 1 from public.items i
        where i.id = purchase.item_id and i.name = item_name and i.category = item_category))
      or p_bar_quantity is distinct from (select count(*)::integer from public.bar_bottles b where b.purchase_id = p_id) then
      raise exception 'This purchase was already saved. Open it from Purchases to change it.';
    end if;
  else
    if p_bar_quantity is null or p_bar_quantity < 0 or p_bar_quantity > (p_purchase->>'quantity')::integer then
      raise exception 'My Bar bottles must be between 0 and the purchase quantity.';
    end if;
    if v_store_id is null and coalesce(store_name, '') <> '' then
      insert into public.stores(user_id, name, geo_lat, geo_lng)
      values (v_user, store_name, (p_purchase->>'new_store_geo_lat')::double precision,
        (p_purchase->>'new_store_geo_lng')::double precision) returning id into v_store_id;
    end if;
    if v_item_id is null and coalesce(item_name, '') <> '' then
      if coalesce(item_category, '') = '' then
        raise exception 'Category is required for new items.';
      end if;
      insert into public.items(user_id, name, category)
      values (v_user, item_name, item_category) returning id into v_item_id;
    end if;
    if not exists (select 1 from public.stores s where s.id = v_store_id and s.user_id = v_user) then
      raise exception 'Store is required.';
    end if;
    if not exists (select 1 from public.items i where i.id = v_item_id and i.user_id = v_user) then
      raise exception 'Item is required.';
    end if;

    insert into public.purchases(id, user_id, store_id, item_id, legacy_name, purchased_at, quantity, unit_volume_ml,
      unit_price_eur, fx_currency, fx_unit_price, product_url, notes)
    values (p_id, v_user, v_store_id, v_item_id, p_purchase->>'legacy_name', (p_purchase->>'purchased_at')::date,
      (p_purchase->>'quantity')::integer, (p_purchase->>'unit_volume_ml')::integer, (p_purchase->>'unit_price_eur')::numeric,
      p_purchase->>'fx_currency', (p_purchase->>'fx_unit_price')::numeric, p_purchase->>'product_url', p_purchase->>'notes')
    returning * into purchase;

    insert into public.bar_bottles(user_id, item_id, purchase_id, volume_ml, status, source)
    select purchase.user_id, purchase.item_id, purchase.id, purchase.unit_volume_ml, 'sealed', 'purchase'
    from generate_series(1, p_bar_quantity);
  end if;

  select to_jsonb(purchase) || jsonb_build_object('store', to_jsonb(s), 'item', to_jsonb(i),
      'bar_bottle_count', (select count(*) from public.bar_bottles b where b.purchase_id = purchase.id))
    into result from public.stores s, public.items i where s.id = purchase.store_id and i.id = purchase.item_id;
  return result;
end;
$$;

-- PWA: add 1..50 identical bottles, optionally creating the Item. Client-generated
-- bottle IDs make retries idempotent; a retry must repeat exactly the saved batch.
create function public.add_bar_bottles(p_ids uuid[], p_bottle jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_user uuid := (p_bottle->>'user_id')::uuid;
  v_item_id uuid := (p_bottle->>'item_id')::uuid;
  item_name text := btrim(p_bottle->>'new_item_name');
  item_category text := btrim(p_bottle->>'new_item_category');
  v_status text := coalesce(p_bottle->>'status', 'sealed');
  v_opened_at date := case when v_status = 'sealed' then null else (p_bottle->>'opened_at')::date end;
  existing integer;
begin
  if jsonb_typeof(p_bottle) is distinct from 'object' or coalesce(cardinality(p_ids), 0) not between 1 and 50
    or array_position(p_ids, null) is not null
    or (select count(distinct x) from unnest(p_ids) x) <> cardinality(p_ids) then
    raise exception 'Add 1 to 50 bottles.';
  end if;
  select count(*) into existing from public.bar_bottles where id = any(p_ids);
  if existing = cardinality(p_ids) then
    -- One call inserts its batch of one Item in one transaction, so the batch shares item_id and created_at.
    if exists (select 1 from public.bar_bottles b where b.id = any(p_ids) and (
          b.item_id is distinct from coalesce(v_item_id, b.item_id)
          or b.purchase_id is distinct from (p_bottle->>'purchase_id')::uuid
          or b.volume_ml is distinct from (p_bottle->>'volume_ml')::integer
          or b.status is distinct from v_status
          or b.source is distinct from p_bottle->>'source'
          or b.opened_at is distinct from v_opened_at
          or b.notes is distinct from nullif(btrim(p_bottle->>'notes'), '')))
      or (v_item_id is null and not exists (select 1 from public.bar_bottles b join public.items i on i.id = b.item_id
          where b.id = p_ids[1] and i.name = item_name and i.category = item_category))
      or (select count(*) from public.bar_bottles b, public.bar_bottles first
          where first.id = p_ids[1] and b.item_id = first.item_id and b.created_at = first.created_at) <> existing then
      raise exception 'These bottles were already saved. Reload My Bar to check them.';
    end if;
    return jsonb_build_object('count', existing,
      'item_id', (select item_id from public.bar_bottles where id = p_ids[1]));
  end if;
  if existing > 0 then
    raise exception 'Some of these bottles were already saved. Reload My Bar.';
  end if;
  if v_status not in ('sealed', 'open', 'low') then
    raise exception 'New bottles must be sealed, open or low.';
  end if;
  if v_item_id is null and coalesce(item_name, '') <> '' then
    if coalesce(item_category, '') = '' then
      raise exception 'Category is required for new items.';
    end if;
    insert into public.items(user_id, name, category)
    values (v_user, item_name, item_category) returning id into v_item_id;
  end if;
  if v_item_id is null then raise exception 'Item is required.'; end if;

  insert into public.bar_bottles(id, user_id, item_id, purchase_id, volume_ml, status, source, opened_at, notes)
  select x, v_user, v_item_id, (p_bottle->>'purchase_id')::uuid, (p_bottle->>'volume_ml')::integer, v_status,
    p_bottle->>'source', v_opened_at, nullif(btrim(p_bottle->>'notes'), '')
  from unnest(p_ids) x;
  return jsonb_build_object('count', cardinality(p_ids), 'item_id', v_item_id);
end;
$$;

revoke all on function public.create_purchase_atomic(uuid, jsonb, integer), public.add_bar_bottles(uuid[], jsonb) from public, anonymous;
grant execute on function public.create_purchase_atomic(uuid, jsonb, integer), public.add_bar_bottles(uuid[], jsonb) to authenticated;

-- MCP ---------------------------------------------------------------------

create or replace function boozer_import.management_record(o uuid,k text,rid uuid)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare v jsonb;
begin
 case k
 when 'item' then select to_jsonb(t)-'user_id' into v from public.items t where t.id=rid and t.user_id=o;
 when 'store' then select to_jsonb(t)-'user_id' into v from public.stores t where t.id=rid and t.user_id=o;
 when 'purchase' then select to_jsonb(t)-'user_id'-'photo_urls' into v from public.purchases t where t.id=rid and t.user_id=o;
 when 'wish' then select to_jsonb(t)-'user_id' into v from public.wishlist_entries t where t.id=rid and t.user_id=o;
 when 'bottle' then select to_jsonb(t)-'user_id' into v from public.bar_bottles t where t.id=rid and t.user_id=o;
 else raise exception 'Unknown record kind';
 end case;
 if v is null then raise exception 'Unknown or foreign record'; end if;
 return v;
end $$;

-- Optional bottle text: null or trimmed, nonblank text.
create function boozer_import.bar_text(v jsonb,p_max integer)
returns jsonb language plpgsql immutable security invoker set search_path=pg_catalog as $$
begin
 if v is null or v='null'::jsonb then return 'null'::jsonb; end if;
 return to_jsonb(boozer_import.checked_text(v,p_max));
end $$;

-- Optional bottle date: null or an ISO date no later than tomorrow (owner time zone allowance).
create function boozer_import.bar_date(v jsonb)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare d date;
begin
 if v is null or v='null'::jsonb then return 'null'::jsonb; end if;
 d:=boozer_import.checked_date(v);
 if d>current_date+1 then raise exception 'Future My Bar date'; end if;
 return to_jsonb(d);
end $$;

create function boozer_import.validate_bar_changes(o uuid,p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare
 e jsonb; u jsonb; b jsonb; a jsonb; refs jsonb; op text; rid uuid; n integer; v_status text; t text; c text; key text;
 result jsonb:='[]'; seen text[]:='{}'; new_items jsonb:='{}'; planned jsonb:='{}'; pur jsonb; linked integer;
begin
 for e in select value from jsonb_array_elements(p_changes) loop
  if exists(select 1 from jsonb_object_keys(e) x where x not in ('op','id','set','provenance')) then raise exception 'Invalid management operation'; end if;
  op:=e->>'op'; u:=e->'set'; rid:=null; b:=null; refs:='{}';
  if jsonb_typeof(u) is distinct from 'object' or u='{}'::jsonb then raise exception 'Expected nonempty set object'; end if;
  if op='add_bottles' then
   if e ? 'id' then raise exception 'New bottles cannot specify an ID'; end if;
   if exists(select 1 from jsonb_object_keys(u) x where x not in ('item_id','item_name','category','manufacturer_url','diffords_url','quantity','status','source','volume_ml','purchase_id','opened_at','notes')) then raise exception 'Unsupported bottle field'; end if;
   n:=boozer_import.positive_int(u->'quantity');
   if n>50 then raise exception 'Add at most 50 bottles per change'; end if;
   v_status:=coalesce(u->>'status','sealed');
   if v_status not in ('sealed','open','low') then raise exception 'New bottles must be sealed, open or low'; end if;
   a:=jsonb_build_object('quantity',n,'status',v_status,'source',u->'source',
     'volume_ml',case when coalesce(u->'volume_ml','null'::jsonb)='null'::jsonb then null else to_jsonb(boozer_import.positive_int(u->'volume_ml')) end,
     'purchase_id',coalesce(u->'purchase_id','null'::jsonb),'opened_at',boozer_import.bar_date(u->'opened_at'),'notes',boozer_import.bar_text(u->'notes',4000));
   if u ? 'item_id' then
    if u ?| array['item_name','category','manufacturer_url','diffords_url'] then raise exception 'Choose item ID or new item fields, not both'; end if;
    if jsonb_typeof(u->'item_id') is distinct from 'string' then raise exception 'Exact item ID required'; end if;
    refs:=jsonb_build_object('item',boozer_import.management_record(o,'item',(u->>'item_id')::uuid));
    a:=a||jsonb_build_object('item_id',u->'item_id');
   else
    t:=boozer_import.checked_text(u->'item_name',300); c:=boozer_import.checked_text(u->'category',150);
    if exists(select 1 from public.items x where x.user_id=o and boozer_import.norm(x.name)=boozer_import.norm(t)) then raise exception 'Item already exists; choose an existing ID'; end if;
    a:=a||jsonb_build_object('item_id',null,'item_name',t,'category',c,
      'manufacturer_url',boozer_import.checked_url(u->'manufacturer_url'),'diffords_url',boozer_import.checked_url(u->'diffords_url',true));
    key:=boozer_import.norm(t);
    if new_items ? key and new_items->key is distinct from a-array['quantity','status','source','volume_ml','purchase_id','opened_at','notes'] then raise exception 'Inconsistent new item fields in batch'; end if;
    new_items:=new_items||jsonb_build_object(key,a-array['quantity','status','source','volume_ml','purchase_id','opened_at','notes']);
    refs:=jsonb_build_object('new_item',true);
   end if;
  elsif op='update_bottle' then
   if jsonb_typeof(e->'id') is distinct from 'string' then raise exception 'Exact record ID required'; end if;
   rid:=(e->>'id')::uuid; key:='bottle:'||rid::text;
   if key=any(seen) then raise exception 'Repeated record in management batch'; end if;
   seen:=array_append(seen,key);
   if exists(select 1 from jsonb_object_keys(u) x where x not in ('status','opened_at','finished_at','removal_note','notes','volume_ml','source','purchase_id','item_id')) then raise exception 'Unsupported bottle field'; end if;
   b:=boozer_import.management_record(o,'bottle',rid); a:=b;
   if u ? 'status' then
    v_status:=u->>'status';
    if v_status is null or v_status not in ('sealed','open','low','finished','removed') then raise exception 'Invalid bottle status'; end if;
    -- Automatic dates follow the action: opening a sealed bottle stamps today, while reopening
    -- keeps its known opening date or leaves it unknown; an unknown date is never invented.
    if v_status is distinct from b->>'status' then
     a:=a||case v_status
      when 'sealed' then jsonb_build_object('status',v_status,'opened_at',null,'finished_at',null,'removal_note',null)
      when 'open' then jsonb_build_object('status',v_status,'opened_at',case when b->>'status'='sealed' then to_jsonb(current_date) else b->'opened_at' end,'finished_at',null,'removal_note',null)
      when 'low' then jsonb_build_object('status',v_status,'finished_at',null,'removal_note',null)
      when 'finished' then jsonb_build_object('status',v_status,'finished_at',to_jsonb(current_date),'removal_note',null)
      else jsonb_build_object('status',v_status,'finished_at',null) end;
    end if;
   end if;
   if u ? 'opened_at' then a:=a||jsonb_build_object('opened_at',boozer_import.bar_date(u->'opened_at')); end if;
   if u ? 'finished_at' then a:=a||jsonb_build_object('finished_at',boozer_import.bar_date(u->'finished_at')); end if;
   if u ? 'removal_note' then a:=a||jsonb_build_object('removal_note',boozer_import.bar_text(u->'removal_note',1000)); end if;
   if u ? 'notes' then a:=a||jsonb_build_object('notes',boozer_import.bar_text(u->'notes',4000)); end if;
   if u ? 'volume_ml' then a:=a||jsonb_build_object('volume_ml',case when u->'volume_ml'='null'::jsonb then null else to_jsonb(boozer_import.positive_int(u->'volume_ml')) end); end if;
   if u ? 'source' then a:=a||jsonb_build_object('source',u->'source'); end if;
   if u ? 'purchase_id' then a:=a||jsonb_build_object('purchase_id',u->'purchase_id'); end if;
   if u ? 'item_id' then
    if jsonb_typeof(u->'item_id') is distinct from 'string' then raise exception 'Exact item ID required'; end if;
    a:=a||jsonb_build_object('item_id',u->'item_id');
   end if;
   refs:=jsonb_build_object('item',boozer_import.management_record(o,'item',(a->>'item_id')::uuid));
   if a->'item_id' is distinct from b->'item_id' then refs:=refs||jsonb_build_object('before_item',boozer_import.management_record(o,'item',(b->>'item_id')::uuid)); end if;
   if a=b then raise exception 'No effective change'; end if;
  else
   raise exception 'Unsupported management operation';
  end if;
  if a->>'opened_at' is not null and a->>'status'='sealed' then raise exception 'A sealed bottle has no opening date'; end if;
  if a->>'finished_at' is not null and a->>'status'<>'finished' then raise exception 'Only a finished bottle has a finishing date'; end if;
  if (a->>'finished_at')::date<(a->>'opened_at')::date then raise exception 'Finishing date is before opening date'; end if;
  if a->>'removal_note' is not null and a->>'status'<>'removed' then raise exception 'Only a removed bottle has a removal note'; end if;
  if a->>'source' is null or a->>'source' not in ('purchase','gift','initial') then raise exception 'Bottle source must be purchase, gift or initial'; end if;
  if jsonb_typeof(a->'purchase_id') not in ('string','null') then raise exception 'Invalid purchase ID'; end if;
  if a->>'purchase_id' is not null then
   if a->>'source'='gift' then raise exception 'A gift bottle cannot link a purchase'; end if;
   pur:=boozer_import.management_record(o,'purchase',(a->>'purchase_id')::uuid);
   if pur->'item_id' is distinct from a->'item_id' then raise exception 'The linked purchase must be for the same item'; end if;
   -- Capacity: saved links plus links planned earlier in this batch.
   if b is null or b->'purchase_id' is distinct from a->'purchase_id' then
    select count(*) into linked from public.bar_bottles where user_id=o and purchase_id=(a->>'purchase_id')::uuid;
    linked:=linked+coalesce((planned->>(a->>'purchase_id'))::integer,0)+coalesce(n,1);
    if linked>(pur->>'quantity')::integer then raise exception 'Purchase quantity % cannot cover % linked bottles',pur->>'quantity',linked; end if;
    planned:=planned||jsonb_build_object(a->>'purchase_id',linked-(select count(*) from public.bar_bottles where user_id=o and purchase_id=(a->>'purchase_id')::uuid));
   end if;
   refs:=refs||jsonb_build_object('purchase',pur,'purchase_store',(select s.name from public.stores s where s.id=(pur->>'store_id')::uuid and s.user_id=o),
     'purchase_linked_bottles',(select count(*) from public.bar_bottles where user_id=o and purchase_id=(a->>'purchase_id')::uuid));
  end if;
  if a->>'item_id' is not null then
   refs:=refs||(select jsonb_build_object('item_active_bottles',count(*) filter(where status in ('sealed','open','low')),'item_tracked_bottles',count(*))
     from public.bar_bottles where user_id=o and item_id=(a->>'item_id')::uuid);
  end if;
  n:=null;
  result:=result||jsonb_build_array(jsonb_build_object('op',op,'kind','bottle','id',rid,'before',b,'after',a,
   'fields',case when b is null then (select coalesce(jsonb_agg(x order by x),'[]') from jsonb_object_keys(u) x)
     else (select coalesce(jsonb_agg(x order by x),'[]') from jsonb_object_keys(a) x where b->x is distinct from a->x) end,
   'references',refs,'provenance',e->'provenance'));
 end loop;
 return result;
end $$;

alter function boozer_import.validate_payload(uuid,jsonb) rename to validate_payload_v5;

create function boozer_import.validate_payload(p_owner uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare
 preview jsonb; l jsonb; e jsonb; bar jsonb; other jsonb; m jsonb; result jsonb:='[]'; lines jsonb:='[]';
 quantities integer[]:='{}'; q integer; total integer:=0; linked integer; bi integer:=0; mi integer:=0; i integer;
begin
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Invalid payload'; end if;
 if p_payload ? 'changes' then
  if octet_length(p_payload::text)>262144 or exists(select 1 from jsonb_object_keys(p_payload) x where x not in ('changes','provenance'))
    or jsonb_typeof(p_payload->'changes') is distinct from 'array' then raise exception 'Invalid management payload'; end if;
  if jsonb_array_length(p_payload->'changes') not between 1 and 100 then raise exception 'Expected 1..100 explicit management changes'; end if;
  select coalesce(jsonb_agg(value order by ordinality) filter(where value->>'op' in ('add_bottles','update_bottle')),'[]'),
         coalesce(jsonb_agg(value order by ordinality) filter(where (value->>'op' in ('add_bottles','update_bottle')) is not true),'[]')
   into bar,other from jsonb_array_elements(p_payload->'changes') with ordinality;
  if jsonb_array_length(other)>0 then
   m:=boozer_import.validate_management(p_owner,jsonb_build_object('changes',other));
   for e in select value from jsonb_array_elements(m->'changes') where value->>'op'='update_purchase' loop
    select count(*) into linked from public.bar_bottles where user_id=p_owner and purchase_id=(e->>'id')::uuid;
    if linked>0 and (e->'after'->'item_id' is distinct from e->'before'->'item_id' or (e->'after'->>'quantity')::integer<linked) then
     raise exception 'This purchase is linked to % My Bar bottle(s); change or unlink those bottles first',linked;
    end if;
   end loop;
  end if;
  if jsonb_array_length(bar)>0 then bar:=boozer_import.validate_bar_changes(p_owner,bar); end if;
  for e in select value from jsonb_array_elements(p_payload->'changes') loop
   if e->>'op' in ('add_bottles','update_bottle') then result:=result||jsonb_build_array(bar->bi); bi:=bi+1;
   else result:=result||jsonb_build_array(m->'changes'->mi); mi:=mi+1; end if;
  end loop;
  return jsonb_build_object('contract_version',5,'mode','management','changes',result,'change_count',jsonb_array_length(result));
 end if;
 if jsonb_typeof(p_payload->'lines')='array' then
  for l in select value from jsonb_array_elements(p_payload->'lines') loop
   q:=0;
   if jsonb_typeof(l)='object' and l ? 'bar_quantity' then
    if jsonb_typeof(l->'bar_quantity') is distinct from 'number' or (l->>'bar_quantity') !~ '^[0-9]{1,6}$' then raise exception 'Invalid bar_quantity'; end if;
    q:=(l->>'bar_quantity')::integer; l:=l-'bar_quantity';
   end if;
   quantities:=quantities||q; lines:=lines||jsonb_build_array(l);
  end loop;
  p_payload:=jsonb_set(p_payload,'{lines}',lines);
 end if;
 preview:=boozer_import.validate_payload_v5(p_owner,p_payload);
 lines:='[]';
 for l,i in select value,ordinality from jsonb_array_elements(preview->'lines') with ordinality loop
  q:=quantities[i];
  if q>(l->>'quantity')::integer then raise exception 'bar_quantity exceeds the purchase quantity on line %',i; end if;
  lines:=lines||jsonb_build_array(l||jsonb_build_object('bar_quantity',q)); total:=total+q;
 end loop;
 return preview||jsonb_build_object('contract_version',6,'lines',lines,'bar_bottle_count',total);
end $$;

create or replace function boozer_import.commit_import(p_environment text,p_id uuid,p_revision integer,p_approval_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare
 o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype; v_preview jsonb; v_receipt jsonb;
 e jsonb; a jsonb; rid uuid; op text; k text; v_count integer; output jsonb:='[]'; actual jsonb; v_item uuid;
 i public.items%rowtype; s public.stores%rowtype; p public.purchases%rowtype; w public.wishlist_entries%rowtype; b public.bar_bottles%rowtype;
 l jsonb; pr jsonb; v_bottles jsonb:='[]'; v_total integer:=0;
begin
 -- Serialize commits with manual domain writes; bar_bottles is locked last.
 lock table public.stores,public.items,public.purchases,public.wishlist_entries,boozer_import.aliases,public.bar_bottles in share row exclusive mode;
 select * into d from boozer_import.drafts where id=p_id and owner_id=o for update;
 if not found or d.revision is distinct from p_revision or d.approval_hash is distinct from p_approval_hash then raise exception 'Stale or unknown approval'; end if;
 if d.status='committed' then return d.receipt; end if;
 if d.status<>'open' or d.expires_at<=now() then raise exception 'Draft is closed or expired'; end if;
 if d.preview->>'mode'='management' then
  if d.preview->>'contract_version' is distinct from '5' then raise exception 'Revise the draft for the current management contract'; end if;
  v_preview:=boozer_import.validate_payload(o,d.payload);
  if v_preview is distinct from d.preview then raise exception 'Catalog, wishlist or duplicate context changed; revise and reconfirm'; end if;
  for e in select value from jsonb_array_elements(v_preview->'changes') loop
   op:=e->>'op'; k:=e->>'kind'; rid:=(e->>'id')::uuid; a:=e->'after'; v_count:=1;
   if op='update_item' then
    i:=jsonb_populate_record(null::public.items,a);
    update public.items set name=i.name,category=i.category,manufacturer_url=i.manufacturer_url,diffords_url=i.diffords_url where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   elsif op='update_store' then
    s:=jsonb_populate_record(null::public.stores,a);
    update public.stores set name=s.name,geo_lat=s.geo_lat,geo_lng=s.geo_lng where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   elsif op='update_purchase' then
    p:=jsonb_populate_record(null::public.purchases,a);
    update public.purchases set item_id=p.item_id,store_id=p.store_id,purchased_at=p.purchased_at,quantity=p.quantity,unit_volume_ml=p.unit_volume_ml,unit_price_eur=p.unit_price_eur,fx_currency=p.fx_currency,fx_unit_price=p.fx_unit_price,product_url=p.product_url,notes=p.notes,legacy_name=p.legacy_name where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   elsif op='add_wish' then
    insert into public.wishlist_entries(user_id,text,notes) values(o,a->>'text',a->>'notes') returning id into rid;
   elsif op='update_wish' then
    w:=jsonb_populate_record(null::public.wishlist_entries,a);
    update public.wishlist_entries set text=w.text,notes=w.notes where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   elsif op='remove_wish' then
    delete from public.wishlist_entries where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   elsif op='add_bottles' then
    v_item:=(a->>'item_id')::uuid;
    if v_item is null then
     -- Repeated new items in one batch are created once.
     select id into v_item from public.items where user_id=o and boozer_import.norm(name)=boozer_import.norm(a->>'item_name');
     if not found then
      insert into public.items(user_id,name,category,manufacturer_url,diffords_url)
      values(o,a->>'item_name',a->>'category',a->>'manufacturer_url',a->>'diffords_url') returning id into v_item;
     end if;
    end if;
    with created as (
     insert into public.bar_bottles(user_id,item_id,purchase_id,volume_ml,status,source,opened_at,notes)
     select o,v_item,(a->>'purchase_id')::uuid,(a->>'volume_ml')::integer,a->>'status',a->>'source',(a->>'opened_at')::date,a->>'notes'
     from generate_series(1,(a->>'quantity')::integer) returning *)
    select jsonb_agg(to_jsonb(created)-'user_id' order by created.id) into actual from created;
    if jsonb_array_length(actual) is distinct from (a->>'quantity')::integer then raise exception 'Management mutation failed'; end if;
   elsif op='update_bottle' then
    b:=jsonb_populate_record(null::public.bar_bottles,a);
    update public.bar_bottles set item_id=b.item_id,purchase_id=b.purchase_id,volume_ml=b.volume_ml,status=b.status,source=b.source,
      opened_at=b.opened_at,finished_at=b.finished_at,notes=b.notes,removal_note=b.removal_note where id=rid and user_id=o;
    get diagnostics v_count=row_count;
   else raise exception 'Unsupported management operation';
   end if;
   if v_count<>1 then raise exception 'Management mutation failed'; end if;
   if op not in ('remove_wish','add_bottles') then actual:=boozer_import.management_record(o,k,rid);
   elsif op='remove_wish' then actual:=null; end if;
   output:=output||jsonb_build_array(e||jsonb_build_object('id',rid,'actual',actual));
  end loop;
  update boozer_import.drafts set status='committed',updated_at=now(),receipt=jsonb_build_object(
    'id',d.id,'revision',d.revision,'approval_hash',d.approval_hash,'status','committed','environment',p_environment,
    'mode','management','changes',output,'change_count',jsonb_array_length(output))
  where id=d.id returning * into d;
  return d.receipt;
 end if;
 if d.preview->>'contract_version' is distinct from '6' or jsonb_typeof(d.preview->'completeness') is distinct from 'array' then
  raise exception 'Revise the draft to check catalog completeness and My Bar quantities';
 end if;
 if exists(select 1 from jsonb_array_elements(d.preview->'completeness') c where c->>'status'='unresolved') then
  raise exception 'Resolve catalog completeness findings before committing';
 end if;
 v_receipt:=boozer_import.commit_import_v4(p_environment,p_id,p_revision,p_approval_hash);
 -- Receipt purchases follow preview line order.
 for l,pr in select x.line,y.purchase from jsonb_array_elements(d.preview->'lines') with ordinality as x(line,n)
   join jsonb_array_elements(v_receipt->'purchases') with ordinality as y(purchase,n) using (n) loop
  if (l->>'bar_quantity')::integer>0 then
   with created as (
    insert into public.bar_bottles(user_id,item_id,purchase_id,volume_ml,status,source)
    select o,(pr->>'item_id')::uuid,(pr->>'id')::uuid,(l->>'unit_volume_ml')::integer,'sealed','purchase'
    from generate_series(1,(l->>'bar_quantity')::integer) returning id)
   select jsonb_agg(id order by id) into actual from created;
   v_bottles:=v_bottles||jsonb_build_array(jsonb_build_object('purchase_id',pr->'id','item_id',pr->'item_id','bottle_ids',actual));
   v_total:=v_total+jsonb_array_length(actual);
  end if;
 end loop;
 if v_total is distinct from (d.preview->>'bar_bottle_count')::integer then raise exception 'My Bar addition failed'; end if;
 v_receipt:=v_receipt||jsonb_build_object('bar_bottles',v_bottles,'bar_bottle_count',v_total);
 update boozer_import.drafts set receipt=v_receipt where id=d.id;
 return v_receipt;
end $$;

-- Read-only inventory. Items without bottles are untracked (unknown), never absent.
create function boozer_import.get_bar_inventory(p_environment text,p_args jsonb)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare
 o uuid:=boozer_import.bound_owner(p_environment); args jsonb:=coalesce(p_args,'{}'); q text; ids uuid[]; st text; v_limit integer; v_offset integer;
 v_items jsonb; v_matched integer; v_untracked jsonb;
begin
 if jsonb_typeof(args) is distinct from 'object' or exists(select 1 from jsonb_object_keys(args) x where x not in ('query','item_ids','status','limit','offset')) then raise exception 'Invalid My Bar inventory arguments'; end if;
 if jsonb_typeof(args->'query') not in ('string','null') or length(args->>'query')>200 then raise exception 'Invalid My Bar query'; end if;
 q:=nullif(boozer_import.norm(args->>'query'),'');
 if args->'item_ids' is not null and args->'item_ids'<>'null'::jsonb then
  if jsonb_typeof(args->'item_ids')<>'array' or jsonb_array_length(args->'item_ids') not between 1 and 100
    or exists(select 1 from jsonb_array_elements(args->'item_ids') x where jsonb_typeof(x)<>'string') then raise exception 'Invalid My Bar item IDs'; end if;
  ids:=array(select (x#>>'{}')::uuid from jsonb_array_elements(args->'item_ids') x);
 end if;
 st:=coalesce(args->>'status','active');
 if st not in ('active','open','sealed','low','finished','removed','out_of_stock','all') then raise exception 'Invalid My Bar status filter'; end if;
 if args->'limit' is not null and args->'limit'<>'null'::jsonb and (jsonb_typeof(args->'limit')<>'number' or (args->>'limit') !~ '^[0-9]{1,3}$') then raise exception 'Invalid limit'; end if;
 if args->'offset' is not null and args->'offset'<>'null'::jsonb and (jsonb_typeof(args->'offset')<>'number' or (args->>'offset') !~ '^[0-9]{1,6}$') then raise exception 'Invalid offset'; end if;
 v_limit:=coalesce((args->>'limit')::integer,50); v_offset:=coalesce((args->>'offset')::integer,0);
 if v_limit not between 1 and 100 then raise exception 'Limit must be 1..100'; end if;
 with tracked as (
  select i.id,i.name,i.category,i.manufacturer_url,i.diffords_url,
   count(*) filter(where b.status='sealed') as n_sealed,count(*) filter(where b.status='open') as n_open,
   count(*) filter(where b.status='low') as n_low,count(*) filter(where b.status='finished') as n_finished,
   count(*) filter(where b.status='removed') as n_removed,count(*) filter(where b.status in ('sealed','open','low')) as n_active
  from public.bar_bottles b join public.items i on i.id=b.item_id and i.user_id=o
  where b.user_id=o and (q is null or position(q in boozer_import.norm(concat_ws(' ',i.name,i.category)))>0) and (ids is null or i.id=any(ids))
  group by i.id
 ), matched as (
  select * from tracked t where case st when 'active' then t.n_active>0 when 'out_of_stock' then t.n_active=0 when 'all' then true
   when 'sealed' then t.n_sealed>0 when 'open' then t.n_open>0 when 'low' then t.n_low>0 when 'finished' then t.n_finished>0 else t.n_removed>0 end
 ), page as (
  select * from matched order by lower(category),lower(name),id limit v_limit offset v_offset
 )
 select (select count(*) from matched),
  coalesce(jsonb_agg(jsonb_build_object('item_id',pg.id,'name',pg.name,'category',pg.category,'manufacturer_url',pg.manufacturer_url,'diffords_url',pg.diffords_url,
   'counts',jsonb_build_object('sealed',pg.n_sealed,'open',pg.n_open,'low',pg.n_low,'finished',pg.n_finished,'removed',pg.n_removed,'active',pg.n_active),
   'out_of_stock',pg.n_active=0,
   'bottles',(select coalesce(jsonb_agg(x.bottle order by x.rank,x.created_at,x.id),'[]') from (
     select b.id,b.created_at,array_position(array['open','low','sealed','finished','removed'],b.status) rank,
      jsonb_build_object('id',b.id,'status',b.status,'volume_ml',b.volume_ml,'source',b.source,'opened_at',b.opened_at,'finished_at',b.finished_at,
       'notes',b.notes,'removal_note',b.removal_note,'purchase_id',b.purchase_id,'purchased_at',p.purchased_at,'store_name',s.name,
       'created_at',b.created_at,'updated_at',b.updated_at) bottle
     from public.bar_bottles b left join public.purchases p on p.id=b.purchase_id and p.user_id=o left join public.stores s on s.id=p.store_id and s.user_id=o
     where b.user_id=o and b.item_id=pg.id and case when st='active' then b.status in ('sealed','open','low') when st in ('out_of_stock','all') then true else b.status=st end
     order by rank,b.created_at,b.id limit 50) x),
   'bottles_truncated',(select count(*) from public.bar_bottles b where b.user_id=o and b.item_id=pg.id
     and case when st='active' then b.status in ('sealed','open','low') when st in ('out_of_stock','all') then true else b.status=st end)>50)
   order by lower(pg.category),lower(pg.name),pg.id),'[]')
 into v_matched,v_items from page pg;
 if q is not null or ids is not null then
  select coalesce(jsonb_agg(jsonb_build_object('item_id',x.id,'name',x.name,'category',x.category) order by lower(x.category),lower(x.name),x.id),'[]') into v_untracked
  from (select i.id,i.name,i.category from public.items i where i.user_id=o
   and (q is null or position(q in boozer_import.norm(concat_ws(' ',i.name,i.category)))>0) and (ids is null or i.id=any(ids))
   and not exists(select 1 from public.bar_bottles b where b.item_id=i.id and b.user_id=o)
   order by lower(i.category),lower(i.name),i.id limit 20) x;
 end if;
 return jsonb_build_object('environment',p_environment,'status',st,'query',args->'query','inventory_tracked',exists(select 1 from public.bar_bottles where user_id=o),
  'matched',v_matched,'next_offset',case when v_offset+v_limit<v_matched then v_offset+v_limit end,'items',v_items,
  'untracked_items',v_untracked,
  'note','Only items with My Bar bottles are tracked. untracked_items have no bottle records: their availability is unknown, not absent.');
end $$;

revoke all on all functions in schema boozer_import from public, anonymous, authenticated;
grant execute on all functions in schema boozer_import to neondb_owner;

create or replace function boozer_mcp.call(
  p_environment text, p_owner uuid, p_client text, p_session uuid, p_resource text,
  p_tool text, p_args jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare b boozer_mcp.binding%rowtype; allowed text[];
begin
  select * into b from boozer_mcp.binding where singleton and enabled;
  if b.owner_id is null or b.environment is distinct from p_environment
     or b.owner_id is distinct from p_owner or b.client_id is distinct from p_client
     or b.resource is distinct from p_resource
     or boozer_import.bound_owner(p_environment) is distinct from p_owner
     or not exists (
       select 1 from neon_auth.session s
       join neon_auth."user" u on u.id = s."userId"
       join neon_auth."oauthClient" c on c."clientId" = p_client
       join neon_auth."oauthConsent" consent on consent."clientId" = c."clientId" and consent."userId" = u.id
       where s.id = p_session and s."userId" = p_owner and s."expiresAt" > now()
         and not coalesce(u.banned, false) and not coalesce(c.disabled, false)
         and consent.scopes ? 'openid' and consent.resources ? p_resource
     )
  then raise exception 'MCP authorization denied' using errcode = '42501'; end if;

  if jsonb_typeof(p_args) is distinct from 'object' or octet_length(p_args::text) > 300000 then
    raise exception 'Invalid MCP arguments';
  end if;
  allowed := case p_tool
    when 'check_access' then array[]::text[]
    when 'get_import_context' then array['query']
    when 'query_purchases' then array['filters','group_by','order','limit','offset','snapshot']
    when 'get_bar_inventory' then array['query','item_ids','status','limit','offset']
    when 'get_management_record' then array['kind','id']
    when 'list_import_drafts' then array[]::text[]
    when 'get_import_draft' then array['id']
    when 'prepare_import' then array['payload','id','expected_revision']
    when 'discard_import' then array['id','expected_revision']
    when 'commit_import' then array['id','revision','approval_hash']
    else null end;
  if allowed is null or exists(select 1 from jsonb_object_keys(p_args) k where not(k = any(allowed))) then
    raise exception 'Unknown MCP tool or argument';
  end if;
  case p_tool
    when 'check_access' then return jsonb_build_object('authorized', true, 'environment', p_environment);
    when 'get_import_context' then return boozer_import.get_import_context(p_environment, p_args->>'query');
    when 'query_purchases' then return boozer_import.query_purchases(p_environment, coalesce(p_args->'filters','{}'::jsonb),
      array(select jsonb_array_elements_text(coalesce(p_args->'group_by','[]'::jsonb))),
      coalesce(p_args->>'order','default'), coalesce((p_args->>'limit')::int,100),
      coalesce((p_args->>'offset')::int,0), p_args->>'snapshot');
    when 'get_bar_inventory' then return boozer_import.get_bar_inventory(p_environment, p_args);
    when 'get_management_record' then return boozer_import.get_management_record(p_environment, p_args->>'kind', (p_args->>'id')::uuid);
    when 'list_import_drafts' then return boozer_import.list_import_drafts(p_environment);
    when 'get_import_draft' then return boozer_import.get_import_draft(p_environment, (p_args->>'id')::uuid);
    when 'prepare_import' then
      if (p_args->>'id' is null) <> (p_args->>'expected_revision' is null) then
        raise exception 'A revision requires both id and expected_revision';
      end if;
      return boozer_import.prepare_import(p_environment, p_args->'payload', (p_args->>'id')::uuid, (p_args->>'expected_revision')::int);
    when 'discard_import' then return boozer_import.discard_import(p_environment, (p_args->>'id')::uuid, (p_args->>'expected_revision')::int);
    when 'commit_import' then return boozer_import.commit_import(p_environment, (p_args->>'id')::uuid, (p_args->>'revision')::int, p_args->>'approval_hash');
    else raise exception 'Unknown MCP tool';
  end case;
end $$;
revoke all on function boozer_mcp.call(text,uuid,text,uuid,text,text,jsonb) from public, anonymous, authenticated;
grant execute on function boozer_mcp.call(text,uuid,text,uuid,text,text,jsonb) to boozer_mcp_gateway;

commit;
