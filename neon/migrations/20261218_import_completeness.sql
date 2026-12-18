-- Import preview contract v5; read and management contracts remain v4.
begin;

alter function boozer_import.validate_payload(uuid,jsonb) rename to validate_payload_v4;

create function boozer_import.validate_payload(p_owner uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare
 preview jsonb; l jsonb; r jsonb; e jsonb; item_row public.items%rowtype;
 store_row public.stores%rowtype; line_no bigint; field_name text;
 effective jsonb; value_present boolean; reason text; checks jsonb:='[]';
 reasons jsonb:=coalesce(p_payload->'metadata_unavailable','[]'::jsonb);
 used_reasons integer:=0;
begin
 if p_payload ? 'changes' then
  return boozer_import.validate_payload_v4(p_owner,p_payload);
 end if;
 if jsonb_typeof(reasons) is distinct from 'array' or jsonb_array_length(reasons)>800 then
  raise exception 'Invalid metadata_unavailable array';
 end if;
 for r in select value from jsonb_array_elements(reasons) loop
  if jsonb_typeof(r) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(r) k where k not in ('line','field','reason'))
   or jsonb_typeof(r->'line') is distinct from 'number'
   or (r->>'line') !~ '^[1-9][0-9]{0,2}$'
   or coalesce(r->>'field','') not in ('manufacturer_url','diffords_url','store_coordinates','product_url')
   or jsonb_typeof(r->'reason') is distinct from 'string'
   or length(btrim(r->>'reason')) not between 20 and 1000
   or btrim(r->>'reason') !~ '[^[:space:][:punct:][:digit:]]'
  then raise exception 'Invalid metadata unavailable reason'; end if;
  if (select count(*) from jsonb_array_elements(reasons) x
      where x->'line'=r->'line' and x->>'field'=r->>'field')<>1 then
   raise exception 'Repeated metadata unavailable reason';
  end if;
 end loop;
 preview:=boozer_import.validate_payload_v4(p_owner,p_payload-'metadata_unavailable');
 for l,line_no in select value,ordinality from jsonb_array_elements(preview->'lines') with ordinality loop
  item_row:=null; store_row:=null;
  if l->>'item_id' is not null then
   select * into item_row from public.items where id=(l->>'item_id')::uuid and user_id=p_owner;
  end if;
  if l->>'store_id' is not null then
   select * into store_row from public.stores where id=(l->>'store_id')::uuid and user_id=p_owner;
  end if;
  for field_name in select unnest(array['manufacturer_url','diffords_url','store_coordinates','product_url']) loop
   if field_name='store_coordinates' then
    select value into e from jsonb_array_elements(preview->'store_enrichments')
      where value->>'store_id'=l->>'store_id';
    effective:=jsonb_build_array(coalesce(nullif(e->'geo_lat','null'::jsonb),to_jsonb(store_row.geo_lat),nullif(l->'geo_lat','null'::jsonb)),
                                 coalesce(nullif(e->'geo_lng','null'::jsonb),to_jsonb(store_row.geo_lng),nullif(l->'geo_lng','null'::jsonb)));
    value_present:=effective->0<>'null'::jsonb and effective->1<>'null'::jsonb;
   elsif field_name='product_url' then
    effective:=coalesce(l->'product_url','null'::jsonb);
    value_present:=nullif(btrim(effective#>>'{}'),'') is not null;
   else
    select value into e from jsonb_array_elements(preview->'item_enrichments')
      where value->>'item_id'=l->>'item_id';
    effective:=coalesce(e->field_name,to_jsonb(case field_name when 'manufacturer_url'
      then item_row.manufacturer_url else item_row.diffords_url end),l->field_name,'null'::jsonb);
    -- Enrichment previews contain explicit JSON nulls for unchanged fields.
    if effective='null'::jsonb then
     effective:=coalesce(to_jsonb(case field_name when 'manufacturer_url'
       then item_row.manufacturer_url else item_row.diffords_url end),l->field_name,'null'::jsonb);
    end if;
    value_present:=nullif(btrim(effective#>>'{}'),'') is not null;
   end if;
   select btrim(value->>'reason') into reason from jsonb_array_elements(reasons)
     where (value->>'line')::integer=line_no and value->>'field'=field_name;
   if reason is not null then
    if value_present then raise exception 'Unavailable reason supplied for populated metadata'; end if;
    used_reasons:=used_reasons+1;
   end if;
   checks:=checks||jsonb_build_array(jsonb_build_object(
    'line',line_no,'field',field_name,
    'entity',case when field_name='store_coordinates' then 'store' when field_name='product_url' then 'purchase' else 'item' end,
    'id',case when field_name='store_coordinates' then l->'store_id' when field_name='product_url' then null else l->'item_id' end,
    'name',case when field_name='store_coordinates' then l->'store_name' else l->'item_name' end,
    'value',effective,'status',case when value_present then 'complete' when reason is not null then 'unavailable' else 'unresolved' end,
    'reason',reason));
  end loop;
 end loop;
 if used_reasons<>jsonb_array_length(reasons) then raise exception 'Unavailable reason does not match an import line'; end if;
 return preview||jsonb_build_object('contract_version',5,'completeness',checks);
end $$;

alter function boozer_import.commit_import(text,uuid,integer,text) rename to commit_import_v4;

create function boozer_import.commit_import(p_environment text,p_id uuid,p_revision integer,p_approval_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare o uuid:=boozer_import.bound_owner(p_environment); d boozer_import.drafts%rowtype;
begin
 lock table public.stores,public.items,public.purchases,public.wishlist_entries,boozer_import.aliases in share row exclusive mode;
 select * into d from boozer_import.drafts where id=p_id and owner_id=o for update;
 if not found or d.revision is distinct from p_revision or d.approval_hash is distinct from p_approval_hash then
  raise exception 'Stale or unknown approval';
 end if;
 if d.status='open' and d.preview->>'mode' is distinct from 'management' then
  if d.preview->>'contract_version' is distinct from '5' or jsonb_typeof(d.preview->'completeness') is distinct from 'array' then
   raise exception 'Revise the draft to check catalog completeness';
  end if;
  if exists(select 1 from jsonb_array_elements(d.preview->'completeness') c where c->>'status'='unresolved') then
   raise exception 'Resolve catalog completeness findings before committing';
  end if;
 end if;
 return boozer_import.commit_import_v4(p_environment,p_id,p_revision,p_approval_hash);
end $$;

revoke all on function boozer_import.validate_payload(uuid,jsonb), boozer_import.commit_import(text,uuid,integer,text) from public, anonymous, authenticated;
grant execute on function boozer_import.validate_payload(uuid,jsonb), boozer_import.commit_import(text,uuid,integer,text) to neondb_owner;
commit;
