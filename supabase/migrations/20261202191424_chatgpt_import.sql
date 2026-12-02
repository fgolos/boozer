-- ChatGPT import: admin-only interface; no changes to existing app tables.
-- The operator binds a verified profile and environment after applying the migration.
create schema boozer_import;
revoke all on schema boozer_import from public, anon, authenticated, service_role;
grant usage on schema boozer_import to postgres;
alter default privileges in schema boozer_import revoke execute on functions from public;

create table boozer_import.owner_binding (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null references public.profiles(id),
  environment text not null check (environment in ('dev','prod'))
);
create table boozer_import.drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  revision integer not null check (revision > 0),
  approval_hash text not null,
  status text not null default 'open' check (status in ('open','committed','discarded')),
  payload jsonb not null,
  preview jsonb not null,
  receipt jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index boozer_import_drafts_owner_status_idx on boozer_import.drafts(owner_id,status,updated_at desc);
create unique index boozer_import_receipt_key_idx on boozer_import.drafts(owner_id,(payload->>'receipt_key'))
  where status='committed' and payload->>'receipt_key' is not null;
create table boozer_import.aliases (
  owner_id uuid not null references public.profiles(id),
  store_id uuid not null references public.stores(id) on delete cascade,
  alias_key text not null,
  item_id uuid not null references public.items(id) on delete cascade,
  primary key(owner_id,store_id,alias_key)
);
alter table boozer_import.owner_binding enable row level security;
alter table boozer_import.drafts enable row level security;
alter table boozer_import.aliases enable row level security;
revoke all on all tables in schema boozer_import from public, anon, authenticated, service_role;

create function boozer_import.bound_owner(p_environment text)
returns uuid language plpgsql stable security invoker set search_path = pg_catalog as $$
declare v_owner uuid;
begin
  if current_user <> 'postgres' then raise exception 'Import requires the administrative connector'; end if;
  select owner_id into v_owner from boozer_import.owner_binding
    where singleton and environment=p_environment;
  if v_owner is null or (select count(*) from public.profiles) <> 1
     or not exists (select 1 from public.profiles where id=v_owner) then
    raise exception 'Missing or ambiguous verified owner/environment binding';
  end if;
  return v_owner;
end $$;

create function boozer_import.norm(p_text text)
returns text language sql immutable strict security invoker set search_path = pg_catalog as $$
  select lower(regexp_replace(btrim(p_text),'[[:space:]]+',' ','g'))
$$;

create function boozer_import.money(p_value jsonb, p_signed boolean default false)
returns numeric language plpgsql immutable security invoker set search_path = pg_catalog as $$
declare v numeric;
begin
  if jsonb_typeof(p_value) is distinct from 'number' then raise exception 'Expected numeric money'; end if;
  v := (p_value #>> '{}')::numeric;
  if abs(v)>9999999999.99 or v<>round(v,2) or (not p_signed and v<0) then
    raise exception 'Invalid money (max two decimals, nonnegative unless adjustment)';
  end if;
  return v;
end $$;

create function boozer_import.positive_int(p_value jsonb)
returns integer language plpgsql immutable security invoker set search_path = pg_catalog as $$
declare v numeric;
begin
  if jsonb_typeof(p_value) is distinct from 'number' then raise exception 'Expected integer'; end if;
  v := (p_value #>> '{}')::numeric;
  if v<>trunc(v) or v<1 or v>2147483647 then raise exception 'Invalid positive integer'; end if;
  return v::integer;
end $$;

create function boozer_import.validate_payload(p_owner uuid,p_payload jsonb)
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
  v_has_dups boolean := false; v_receipt_key text;
begin
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>262144
    or exists (select 1 from jsonb_object_keys(p_payload) k where k not in
      ('lines','wishlist_ids','receipt_total_eur','adjustment_eur','adjustment_note','receipt_key','duplicate_override','provenance'))
  then raise exception 'Invalid import payload'; end if;
  if jsonb_typeof(p_payload->'lines') is distinct from 'array' then raise exception 'Expected lines array'; end if;
  if jsonb_array_length(p_payload->'lines') not between 1 and 200 then raise exception 'Expected 1..200 lines'; end if;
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
      ('store_id','store_name','item_id','item_name','category','purchased_at','quantity','unit_volume_ml','unit_price_eur','fx_currency','fx_unit_price','product_url','notes','confirmed_alias','provenance'))
    then raise exception 'Invalid line fields'; end if;
    v_store:=null; v_item:=null; v_alias_item:=null; v_volume:=null;
    v_store_name:=nullif(btrim(l->>'store_name'),''); v_item_name:=nullif(btrim(l->>'item_name'),'');
    v_category:=nullif(btrim(l->>'category'),'');
    if l->>'store_id' is not null then
      if v_store_name is not null then raise exception 'Choose store ID or new store name, not both'; end if;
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
    else
      if v_item_name is null or v_category is null or length(v_item_name)>300 or length(v_category)>150 then raise exception 'Invalid new item'; end if;
      if exists(select 1 from public.items where user_id=p_owner and boozer_import.norm(name)=boozer_import.norm(v_item_name))
      then raise exception 'Item already exists; choose an existing ID'; end if;
    end if;
    v_store_key:=coalesce(v_store::text,'new:'||boozer_import.norm(v_store_name));
    v_item_key:=coalesce(v_item::text,'new:'||boozer_import.norm(v_item_name));
    if v_seen_stores ? v_store_key and v_seen_stores->>v_store_key<>v_store_name then raise exception 'Inconsistent store names'; end if;
    v_seen_stores:=v_seen_stores||jsonb_build_object(v_store_key,v_store_name);
    if v_seen_items ? v_item_key and v_seen_items->v_item_key<>jsonb_build_array(v_item_name,v_category) then raise exception 'Inconsistent item names/categories'; end if;
    v_seen_items:=v_seen_items||jsonb_build_object(v_item_key,jsonb_build_array(v_item_name,v_category));
    if coalesce(l->>'purchased_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid ISO date'; end if;
    v_date:=(l->>'purchased_at')::date;
    if v_date>current_date then raise exception 'Future purchase date'; end if;
    v_qty:=boozer_import.positive_int(l->'quantity');
    if l->>'unit_volume_ml' is not null then v_volume:=boozer_import.positive_int(l->'unit_volume_ml'); end if;
    v_price:=boozer_import.money(l->'unit_price_eur');
    v_currency:=l->>'fx_currency';
    if (v_currency is null)<>(l->>'fx_unit_price' is null) or (v_currency is not null and v_currency !~ '^[A-Z]{3}$') then raise exception 'Invalid FX pair'; end if;
    if v_currency is not null then perform boozer_import.money(l->'fx_unit_price'); end if;
    if l->>'product_url' is not null and (l->>'product_url' !~* '^https?://[^[:space:]]+$' or length(l->>'product_url')>2000) then raise exception 'Invalid URL'; end if;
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
      'category',v_category,'purchased_at',v_date,'quantity',v_qty,'unit_volume_ml',v_volume,'unit_price_eur',v_price,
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
  return jsonb_build_object('lines',v_lines,'wishlist_removals',v_wishlist,'purchase_total_eur',v_sum,'adjustment_eur',v_adjustment,
    'receipt_total_eur',v_expected,'adjustment_note',p_payload->>'adjustment_note','duplicate_candidates',v_has_dups,
    'duplicate_override',coalesce((p_payload->>'duplicate_override')::boolean,false),'receipt_key',v_receipt_key,
    'receipt_key_already_imported',exists(select 1 from boozer_import.drafts where owner_id=p_owner and status='committed' and payload->>'receipt_key'=v_receipt_key));
end $$;

create function boozer_import.get_import_context(p_environment text,p_query text default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment);
begin
 return jsonb_build_object('environment',p_environment,'contract_version',1,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category) order by name,id),'[]') from public.items where user_id=o),
  'stores',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'geo_lat',geo_lat,'geo_lng',geo_lng) order by name,id),'[]') from public.stores where user_id=o),
  'categories',(select coalesce(jsonb_agg(category order by category),'[]') from (select distinct category from public.items where user_id=o) c),
  'wishlist',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'text',text,'notes',notes) order by text,id),'[]') from public.wishlist_entries where user_id=o),
  'aliases',(select coalesce(jsonb_agg(jsonb_build_object('store_id',store_id,'alias',alias_key,'item_id',item_id) order by store_id,alias_key),'[]') from boozer_import.aliases where owner_id=o),
  'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.purchased_at desc,h.id),'[]') from
    (select p.id,p.item_id,i.name as item_name,p.store_id,s.name as store_name,p.purchased_at,p.quantity,p.unit_volume_ml,p.unit_price_eur,p.fx_currency,p.fx_unit_price,p.legacy_name
     from public.purchases p join public.items i on i.id=p.item_id and i.user_id=o join public.stores s on s.id=p.store_id and s.user_id=o
     where p.user_id=o and (p_query is null or position(lower(p_query) in lower(concat_ws(' ',i.name,s.name,p.legacy_name)))>0)
     order by p.purchased_at desc,p.id limit 200) h),
  'history_limit',200);
end $$;

create function boozer_import.get_import_draft(p_environment text,p_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype;
begin
 select * into d from boozer_import.drafts where id=p_id and owner_id=o;
 if not found then raise exception 'Unknown import draft'; end if;
 return to_jsonb(d)-'owner_id'||jsonb_build_object('expired',d.status='open' and d.expires_at<=now());
end $$;

create function boozer_import.list_import_drafts(p_environment text)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment);
begin
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'updated_at',updated_at,'expires_at',expires_at,'expired',expires_at<=now(),'preview',preview) order by updated_at desc),'[]')
 from boozer_import.drafts where owner_id=o and status='open');
end $$;

create function boozer_import.prepare_import(p_environment text,p_payload jsonb,p_id uuid default null,p_expected_revision integer default null)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype; v_preview jsonb; v_hash text;
begin
 if p_id is not null then
   select * into d from boozer_import.drafts where id=p_id and owner_id=o for update;
   if not found or d.status<>'open' or d.expires_at<=now() or d.revision is distinct from p_expected_revision then raise exception 'Draft is stale, closed, missing or expired'; end if;
 elsif p_expected_revision is not null then raise exception 'New draft has no expected revision'; end if;
 v_preview:=boozer_import.validate_payload(o,p_payload);
 v_hash:=encode(sha256(convert_to(jsonb_build_object('payload',p_payload,'preview',v_preview)::text,'UTF8')),'hex');
 if p_id is null then
   insert into boozer_import.drafts(owner_id,revision,approval_hash,payload,preview) values(o,1,v_hash,p_payload,v_preview) returning * into d;
 else
   update boozer_import.drafts set revision=revision+1,approval_hash=v_hash,payload=p_payload,preview=v_preview,
     updated_at=now(),expires_at=now()+interval '30 days' where id=p_id returning * into d;
 end if;
 return to_jsonb(d)-'owner_id';
end $$;

create function boozer_import.discard_import(p_environment text,p_id uuid,p_expected_revision integer)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype;
begin
 update boozer_import.drafts set status='discarded',payload='{}',preview='{}',updated_at=now()
 where id=p_id and owner_id=o and status='open' and revision=p_expected_revision returning * into d;
 if not found then raise exception 'Unknown, stale or closed draft'; end if;
 return jsonb_build_object('id',d.id,'status',d.status);
end $$;

create function boozer_import.commit_import(p_environment text,p_id uuid,p_revision integer,p_approval_hash text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
 o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype; v_preview jsonb; l jsonb; w jsonb;
 v_store uuid; v_item uuid; v_purchase uuid; v_alias text; v_count integer; v_deleted integer:=0;
 v_purchases jsonb:='[]'; v_items jsonb:='[]'; v_stores jsonb:='[]'; v_aliases jsonb:='[]'; v_removed jsonb:='[]';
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
       insert into public.stores(user_id,name) values(o,l->>'store_name') returning id into v_store;
       v_stores:=v_stores||jsonb_build_array(v_store);
     end if;
   end if;
   if v_item is null then
     select id into v_item from public.items where user_id=o and boozer_import.norm(name)=boozer_import.norm(l->>'item_name');
     if not found then
       insert into public.items(user_id,name,category) values(o,l->>'item_name',l->>'category') returning id into v_item;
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
 for w in select value from jsonb_array_elements(v_preview->'wishlist_removals') loop
   delete from public.wishlist_entries where id=(w->>'id')::uuid and user_id=o;
   get diagnostics v_count=row_count;
   if v_count<>1 then raise exception 'Wishlist changed'; end if;
   v_removed:=v_removed||jsonb_build_array(w->'id'); v_deleted:=v_deleted+1;
 end loop;
 update boozer_import.drafts set status='committed',updated_at=now(),receipt=jsonb_build_object(
   'id',d.id,'revision',d.revision,'approval_hash',d.approval_hash,'status','committed','environment',p_environment,
   'purchases',v_purchases,'purchase_count',jsonb_array_length(v_purchases),'new_item_ids',v_items,'new_store_ids',v_stores,
   'aliases',v_aliases,'wishlist_removed_ids',v_removed,'wishlist_removed_count',v_deleted,
   'purchase_total_eur',v_preview->'purchase_total_eur','adjustment_eur',v_preview->'adjustment_eur','receipt_total_eur',v_preview->'receipt_total_eur')
 where id=d.id returning * into d;
 return d.receipt;
end $$;

revoke all on all functions in schema boozer_import from public, anon, authenticated, service_role;
grant execute on all functions in schema boozer_import to postgres;
