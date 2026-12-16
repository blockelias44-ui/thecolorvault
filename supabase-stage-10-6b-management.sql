-- =====================================================================================
-- THE VAULT · Stage 10.6B · Creative Studio Management Safety RPCs
--
-- REVIEW ONLY. Do not execute this file until the current Supabase project has been
-- backed up and the Stage 10.5 schema has been verified.
--
-- This migration does not alter player wallets, credit balances, purchase rows,
-- inventory rows, shop prices, or the existing purchase_item() function.
-- It adds narrowly scoped administrator RPCs for safe catalogue deletion and
-- truthful ownership / paid-purchase counts.
-- =====================================================================================

-- Extend the existing collection relationship type constraint to include icon sets.
-- Existing asset, theme and shop_item relationships are preserved.
alter table public.studio_collection_items
  drop constraint if exists studio_collection_items_item_type_check;

alter table public.studio_collection_items
  add constraint studio_collection_items_item_type_check
  check (item_type in ('asset', 'theme', 'shop_item', 'icon_set'));

create or replace function public.studio_shop_item_usage()
returns table (
  item_id text,
  owner_count bigint,
  paid_purchase_count bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_studio_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
    select
      i.id,
      count(distinct inv.user_id)::bigint as owner_count,
      count(distinct tx.id)::bigint as paid_purchase_count
    from public.shop_items i
    left join public.player_inventory inv
      on inv.item_id = i.id
    left join public.credit_transactions tx
      on tx.transaction_type = 'purchase'
     and tx.reason = 'purchase:' || i.id
    group by i.id
    order by i.sort_order, i.id;
end;
$$;

revoke all on function public.studio_shop_item_usage() from public, anon;
grant execute on function public.studio_shop_item_usage() to authenticated;


create or replace function public.studio_delete_shop_item(p_item text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.shop_items%rowtype;
  v_owners bigint := 0;
  v_paid_purchases bigint := 0;
  v_theme_refs bigint := 0;
  v_icon_set_refs bigint := 0;
  v_collection_refs bigint := 0;
begin
  if not public.is_studio_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select *
    into v_item
    from public.shop_items
   where id = p_item
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_item.is_default then
    return jsonb_build_object('ok', false, 'code', 'default');
  end if;

  select count(*) into v_owners
    from public.player_inventory
   where item_id = p_item;

  select count(*) into v_paid_purchases
    from public.credit_transactions
   where transaction_type = 'purchase'
     and reason = 'purchase:' || p_item;

  if v_owners > 0 or v_paid_purchases > 0 then
    return jsonb_build_object(
      'ok', false,
      'code', 'owned',
      'owner_count', v_owners,
      'paid_purchase_count', v_paid_purchases
    );
  end if;

  select count(*) into v_theme_refs
    from public.studio_themes
   where shop_item_id = p_item;

  select count(*) into v_icon_set_refs
    from public.studio_icon_sets
   where shop_item_id = p_item;

  select count(*) into v_collection_refs
    from public.studio_collection_items
   where item_type = 'shop_item'
     and ref_id = p_item;

  if v_theme_refs > 0 or v_icon_set_refs > 0 or v_collection_refs > 0 then
    return jsonb_build_object(
      'ok', false,
      'code', 'referenced',
      'theme_references', v_theme_refs,
      'icon_set_references', v_icon_set_refs,
      'collection_references', v_collection_refs
    );
  end if;

  delete from public.shop_items
   where id = p_item;

  insert into public.studio_activity_log (
    actor_id, action, entity_type, entity_id, summary, details
  ) values (
    auth.uid(),
    'delete',
    'shop_item',
    p_item,
    'Deleted unused shop listing "' || v_item.name || '"',
    jsonb_build_object('name', v_item.name, 'price', v_item.price)
  );

  return jsonb_build_object('ok', true, 'item_id', p_item);
end;
$$;

revoke all on function public.studio_delete_shop_item(text) from public, anon;
grant execute on function public.studio_delete_shop_item(text) to authenticated;

-- Verification after an approved migration:
-- 1. As an ordinary player, both RPCs must fail with SQLSTATE 42501.
-- 2. As a Studio administrator, studio_shop_item_usage() returns aggregate counts.
-- 3. studio_delete_shop_item() refuses default, owned, purchased, or referenced items.
-- 4. An unused non-default listing can be deleted without touching wallets,
--    credit_transactions, or player_inventory.
