begin;

create function public.update_purchase_atomic(
  p_id uuid, p_updates jsonb, p_expected_updated_at timestamptz default null
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  purchase public.purchases%rowtype;
  v_store_id uuid;
  v_item_id uuid;
  store_name text := p_updates->>'new_store_name';
  item_name text := p_updates->>'new_item_name';
  item_category text := btrim(p_updates->>'new_item_category');
  result jsonb;
begin
  if jsonb_typeof(p_updates) is distinct from 'object' then
    raise exception 'Purchase updates must be an object';
  end if;

  select * into purchase from public.purchases where id = p_id for update;
  if not found or (p_expected_updated_at is not null and purchase.updated_at <> p_expected_updated_at) then
    return null;
  end if;

  v_store_id := case when p_updates ? 'store_id'
    then (p_updates->>'store_id')::uuid
    when coalesce(store_name, '') <> '' then null else purchase.store_id end;
  v_item_id := case when p_updates ? 'item_id'
    then (p_updates->>'item_id')::uuid
    when coalesce(item_name, '') <> '' then null else purchase.item_id end;

  if coalesce(store_name, '') <> '' and v_store_id is null then
    insert into public.stores(user_id, name, geo_lat, geo_lng)
    values (purchase.user_id, store_name, (p_updates->>'new_store_geo_lat')::double precision,
      (p_updates->>'new_store_geo_lng')::double precision) returning id into v_store_id;
  end if;
  if coalesce(item_name, '') <> '' and v_item_id is null then
    if coalesce(item_category, '') = '' then
      raise exception 'Category is required for new items.';
    end if;
    insert into public.items(user_id, name, category)
    values (purchase.user_id, item_name, item_category) returning id into v_item_id;
  end if;

  if not exists (select 1 from public.stores s where s.id = v_store_id and s.user_id = purchase.user_id) then
    raise exception 'Store not found.';
  end if;
  if not exists (select 1 from public.items i where i.id = v_item_id and i.user_id = purchase.user_id) then
    raise exception 'Item not found.';
  end if;

  update public.purchases p set
    store_id = v_store_id,
    item_id = v_item_id,
    legacy_name = case when p_updates ? 'legacy_name' then p_updates->>'legacy_name' else p.legacy_name end,
    purchased_at = case when p_updates ? 'purchased_at' then (p_updates->>'purchased_at')::date else p.purchased_at end,
    quantity = case when p_updates ? 'quantity' then (p_updates->>'quantity')::integer else p.quantity end,
    unit_volume_ml = case when p_updates ? 'unit_volume_ml' then (p_updates->>'unit_volume_ml')::integer else p.unit_volume_ml end,
    unit_price_eur = case when p_updates ? 'unit_price_eur' then (p_updates->>'unit_price_eur')::numeric else p.unit_price_eur end,
    fx_currency = case when p_updates ? 'fx_currency' then p_updates->>'fx_currency' else p.fx_currency end,
    fx_unit_price = case when p_updates ? 'fx_unit_price' then (p_updates->>'fx_unit_price')::numeric else p.fx_unit_price end,
    product_url = case when p_updates ? 'product_url' then p_updates->>'product_url' else p.product_url end,
    notes = case when p_updates ? 'notes' then p_updates->>'notes' else p.notes end
  where p.id = p_id
  returning p.* into purchase;

  select to_jsonb(purchase) || jsonb_build_object('store', to_jsonb(s), 'item', to_jsonb(i))
    into result from public.stores s, public.items i where s.id = purchase.store_id and i.id = purchase.item_id;
  return result;
end;
$$;

revoke all on function public.update_purchase_atomic(uuid, jsonb, timestamptz) from public, anonymous;
grant execute on function public.update_purchase_atomic(uuid, jsonb, timestamptz) to authenticated;

commit;
