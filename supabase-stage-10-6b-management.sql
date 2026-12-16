-- =====================================================================================
-- THE VAULT · Stage 10.6B · Creative Studio Management Safety RPCs
--
-- REVIEW ONLY. Do not execute this file until the current Supabase project has been
-- backed up and the Stage 10.5 schema has been verified.
--
-- This migration does not directly modify player wallets, credit balances,
-- purchase rows, inventory rows, or shop prices. It replaces purchase_item()
-- to add server-side availability and unlock-condition checks while preserving
-- the existing wallet / ledger / inventory flow. It also adds administrator
-- RPCs for safe catalogue deletion and truthful ownership / paid-purchase counts.
-- =====================================================================================

-- Extend the existing collection relationship type constraint to include icon sets.
-- Existing asset, theme and shop_item relationships are preserved.
alter table public.studio_collection_items
  drop constraint if exists studio_collection_items_item_type_check;

alter table public.studio_collection_items
  add constraint studio_collection_items_item_type_check
  check (item_type in ('asset', 'theme', 'shop_item', 'icon_set'));

-- A symbols shop listing may activate only one published icon set.
-- Abort for manual review rather than silently choosing between existing duplicates.
do $$
begin
  if exists (
    select 1
      from public.studio_icon_sets
     where shop_item_id is not null
     group by shop_item_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate icon-set shop_item_id links exist. Resolve them in Creative Studio before applying this migration.';
  end if;
end;
$$;

create unique index if not exists studio_icon_sets_shop_item_unique
  on public.studio_icon_sets (shop_item_id)
  where shop_item_id is not null;

-- The current game renderer resolves one published background per assignment target.
-- Abort for manual review if the existing catalogue contains conflicting live assignments.
do $$
begin
  if exists (
    select 1
      from public.studio_assets
     where status = 'published'
       and assignment_target is not null
     group by assignment_target
    having count(*) > 1
  ) then
    raise exception 'Duplicate published asset assignment targets exist. Resolve them in Creative Studio before applying this migration.';
  end if;
end;
$$;

create unique index if not exists studio_assets_one_published_assignment
  on public.studio_assets (assignment_target)
  where status = 'published'
    and assignment_target is not null;

-- Publish the icon-set shop_item_id mapping required by the live renderer.
-- Also include only valid published collection members in the public registry bundle.
create or replace function public.get_published_registry()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'assets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'domain', a.domain,
        'category', a.category,
        'file_type', a.file_type,
        'public_url', a.public_url,
        'assignment_target', a.assignment_target,
        'behavior_config', a.behavior_config,
        'tags', a.tags,
        'current_version', a.current_version
      ) order by a.updated_at desc)
      from public.studio_assets a
      where a.status = 'published'
        and a.visibility in ('public', 'shop_only')
    ), '[]'::jsonb),
    'themes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'slug', t.slug,
        'description', t.description,
        'palette', t.palette,
        'typography', t.typography,
        'surfaces', t.surfaces,
        'board_style', t.board_style,
        'bg_asset_id', case
          when exists (
            select 1 from public.studio_assets bg
             where bg.id = t.bg_asset_id
               and bg.status = 'published'
               and bg.visibility in ('public', 'shop_only')
          ) then t.bg_asset_id
          else null
        end,
        'icon_set_id', case
          when exists (
            select 1 from public.studio_icon_sets icons
             where icons.id = t.icon_set_id
               and icons.status = 'published'
          ) then t.icon_set_id
          else null
        end,
        'decor_asset_id', case
          when exists (
            select 1 from public.studio_assets decor
             where decor.id = t.decor_asset_id
               and decor.status = 'published'
               and decor.visibility in ('public', 'shop_only')
          ) then t.decor_asset_id
          else null
        end
      ) order by t.created_at asc)
      from public.studio_themes t
      where t.status = 'published'
    ), '[]'::jsonb),
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'slug', c.slug,
        'description', c.description,
        'cover_asset_id', case
          when exists (
            select 1 from public.studio_assets cover
             where cover.id = c.cover_asset_id
               and cover.status = 'published'
               and cover.visibility in ('public', 'shop_only')
          ) then c.cover_asset_id
          else null
        end,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'item_type', ci.item_type,
            'ref_id', ci.ref_id,
            'sort_order', ci.sort_order
          ) order by ci.sort_order asc, ci.id asc)
          from public.studio_collection_items ci
          where ci.collection_id = c.id
            and (
              (ci.item_type = 'asset' and exists (
                select 1 from public.studio_assets a
                 where a.id = ci.ref_id
                   and a.status = 'published'
                   and a.visibility in ('public', 'shop_only')
              ))
              or (ci.item_type = 'theme' and exists (
                select 1 from public.studio_themes t
                 where t.id = ci.ref_id
                   and t.status = 'published'
              ))
              or (ci.item_type = 'icon_set' and exists (
                select 1 from public.studio_icon_sets s
                 where s.id = ci.ref_id
                   and s.status = 'published'
              ))
              or (ci.item_type = 'shop_item' and exists (
                select 1 from public.shop_items si
                 where si.id = ci.ref_id
                   and si.available
                   and not coalesce(si.archived, false)
                   and (si.available_from is null or si.available_from <= now())
                   and (si.available_until is null or si.available_until >= now())
              ))
            )
        ), '[]'::jsonb)
      ) order by c.sort_order asc, c.created_at desc)
      from public.studio_collections c
      where c.status = 'published'
    ), '[]'::jsonb),
    'icon_sets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'shop_item_id', s.shop_item_id,
        'items', coalesce((
          select jsonb_object_agg(i.slot_key, i.asset_id)
          from public.studio_icon_set_items i
          join public.studio_assets a on a.id = i.asset_id
          where i.set_id = s.id
            and a.status = 'published'
            and a.visibility in ('public', 'shop_only')
        ), '{}'::jsonb)
      ) order by s.created_at asc)
      from public.studio_icon_sets s
      where s.status = 'published'
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_published_registry() from public;
grant execute on function public.get_published_registry() to anon, authenticated;

-- Harden the existing Stage 10 purchase RPC so archived listings cannot be bought
-- through a direct RPC call, even if an administrator accidentally leaves available=true.
-- All existing wallet locking, price checks, ledger writes and inventory inserts are preserved.
create or replace function public.purchase_item(p_item text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v uuid := auth.uid();
  it public.shop_items%rowtype;
  bal integer;
  v_unlock jsonb;
  v_daily_wins integer := 0;
  v_required_wins integer := 0;
  v_required_item text;
begin
  if v is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Serialize purchases against administrator deletion of this catalogue row.
  select * into it
    from public.shop_items
   where id = p_item
   for update;

  if not found
     or not it.available
     or coalesce(it.archived, false)
     or (it.available_from is not null and it.available_from > now())
     or (it.available_until is not null and it.available_until < now()) then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  -- Only explicitly supported, server-enforced unlock conditions are accepted.
  v_unlock := coalesce(it.unlock_condition, '{}'::jsonb);
  if jsonb_typeof(v_unlock) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
  end if;

  if exists (
    select 1
      from jsonb_object_keys(v_unlock) as keys(key)
     where keys.key not in ('min_daily_wins', 'required_item_id')
  ) then
    return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
  end if;

  if v_unlock ? 'min_daily_wins' then
    if jsonb_typeof(v_unlock->'min_daily_wins') <> 'number'
       or translate(v_unlock->>'min_daily_wins', '0123456789', '') <> '' then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    -- Reject oversized values before casting to PostgreSQL integer.
    if length(v_unlock->>'min_daily_wins') > 10 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if (v_unlock->>'min_daily_wins')::numeric > 2147483647 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_wins := (v_unlock->>'min_daily_wins')::integer;

    select count(*)::integer
      into v_daily_wins
      from public.player_progress
     where user_id = v
       and kind = 'daily'
       and status = 'won';

    if v_daily_wins < v_required_wins then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'min_daily_wins',
        'required', v_required_wins,
        'actual', v_daily_wins
      );
    end if;
  end if;

  if v_unlock ? 'required_item_id' then
    if jsonb_typeof(v_unlock->'required_item_id') <> 'string'
       or btrim(v_unlock->>'required_item_id') = ''
       or v_unlock->>'required_item_id' = p_item then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_item := v_unlock->>'required_item_id';
    if not exists (select 1 from public.shop_items where id = v_required_item) then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if not exists (
      select 1
        from public.player_inventory
       where user_id = v
         and item_id = v_required_item
    ) then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'required_item_id',
        'required_item_id', v_required_item
      );
    end if;
  end if;

  insert into public.player_wallets (user_id)
  values (v)
  on conflict do nothing;

  select balance into bal
    from public.player_wallets
   where user_id = v
   for update;

  if it.is_default
     or exists (
       select 1
         from public.player_inventory
        where user_id = v
          and item_id = p_item
     ) then
    return jsonb_build_object('ok', false, 'code', 'owned', 'balance', bal);
  end if;

  if bal < it.price then
    return jsonb_build_object('ok', false, 'code', 'insufficient', 'balance', bal, 'needed', it.price - bal);
  end if;

  if it.price > 0 then
    insert into public.credit_transactions (user_id, amount, transaction_type, reason, related_puzzle_id)
    values (v, -it.price, 'purchase', 'purchase:' || it.id, null);

    update public.player_wallets
       set balance = balance - it.price,
           updated_at = now()
     where user_id = v;
  end if;

  insert into public.player_inventory (user_id, item_id, slot)
  values (v, it.id, it.slot);

  return jsonb_build_object('ok', true, 'balance', bal - it.price, 'item_id', it.id);
end;
$$;

revoke all on function public.purchase_item(text) from public, anon;
grant execute on function public.purchase_item(text) to authenticated;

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
 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    -- Keep the length guard separate so oversized values are rejected before casting.
    if length(v_unlock->>'min_daily_wins') > 10 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if (v_unlock->>'min_daily_wins')::numeric > 2147483647 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_wins := (v_unlock->>'min_daily_wins')::integer;
    select count(*)::integer
      into v_daily_wins
      from public.player_progress
     where user_id = v
       and kind = 'daily'
       and status = 'won';

    if v_daily_wins < v_required_wins then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'min_daily_wins',
        'required', v_required_wins,
        'actual', v_daily_wins
      );
    end if;
  end if;

  if v_unlock ? 'required_item_id' then
    if jsonb_typeof(v_unlock->'required_item_id') <> 'string'
       or btrim(v_unlock->>'required_item_id') = ''
       or v_unlock->>'required_item_id' = p_item then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_item := v_unlock->>'required_item_id';
    if not exists (select 1 from public.shop_items where id = v_required_item) then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if not exists (
      select 1
        from public.player_inventory
       where user_id = v
         and item_id = v_required_item
    ) then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'required_item_id',
        'required_item_id', v_required_item
      );
    end if;
  end if;

  insert into public.player_wallets (user_id)
  values (v)
  on conflict do nothing;

  select balance into bal
    from public.player_wallets
   where user_id = v
   for update;

  if it.is_default
     or exists (
       select 1
         from public.player_inventory
        where user_id = v
          and item_id = p_item
     ) then
    return jsonb_build_object('ok', false, 'code', 'owned', 'balance', bal);
  end if;

  if bal < it.price then
    return jsonb_build_object('ok', false, 'code', 'insufficient', 'balance', bal, 'needed', it.price - bal);
  end if;

  if it.price > 0 then
    insert into public.credit_transactions (user_id, amount, transaction_type, reason, related_puzzle_id)
    values (v, -it.price, 'purchase', 'purchase:' || it.id, null);

    update public.player_wallets
       set balance = balance - it.price,
           updated_at = now()
     where user_id = v;
  end if;

  insert into public.player_inventory (user_id, item_id, slot)
  values (v, it.id, it.slot);

  return jsonb_build_object('ok', true, 'balance', bal - it.price, 'item_id', it.id);
end;
$$;

revoke all on function public.purchase_item(text) from public, anon;
grant execute on function public.purchase_item(text) to authenticated;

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
 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    -- Reject oversized values before casting to PostgreSQL integer.
    if length(v_unlock->>'min_daily_wins') > 10 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if (v_unlock->>'min_daily_wins')::numeric > 2147483647 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_wins := (v_unlock->>'min_daily_wins')::integer;

    select count(*)::integer
      into v_daily_wins
      from public.player_progress
     where user_id = v
       and kind = 'daily'
       and status = 'won';

    if v_daily_wins < v_required_wins then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'min_daily_wins',
        'required', v_required_wins,
        'actual', v_daily_wins
      );
    end if;
  end if;

  if v_unlock ? 'required_item_id' then
    if jsonb_typeof(v_unlock->'required_item_id') <> 'string'
       or btrim(v_unlock->>'required_item_id') = ''
       or v_unlock->>'required_item_id' = p_item then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_item := v_unlock->>'required_item_id';
    if not exists (select 1 from public.shop_items where id = v_required_item) then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if not exists (
      select 1
        from public.player_inventory
       where user_id = v
         and item_id = v_required_item
    ) then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'required_item_id',
        'required_item_id', v_required_item
      );
    end if;
  end if;

  insert into public.player_wallets (user_id)
  values (v)
  on conflict do nothing;

  select balance into bal
    from public.player_wallets
   where user_id = v
   for update;

  if it.is_default
     or exists (
       select 1
         from public.player_inventory
        where user_id = v
          and item_id = p_item
     ) then
    return jsonb_build_object('ok', false, 'code', 'owned', 'balance', bal);
  end if;

  if bal < it.price then
    return jsonb_build_object('ok', false, 'code', 'insufficient', 'balance', bal, 'needed', it.price - bal);
  end if;

  if it.price > 0 then
    insert into public.credit_transactions (user_id, amount, transaction_type, reason, related_puzzle_id)
    values (v, -it.price, 'purchase', 'purchase:' || it.id, null);

    update public.player_wallets
       set balance = balance - it.price,
           updated_at = now()
     where user_id = v;
  end if;

  insert into public.player_inventory (user_id, item_id, slot)
  values (v, it.id, it.slot);

  return jsonb_build_object('ok', true, 'balance', bal - it.price, 'item_id', it.id);
end;
$$;

revoke all on function public.purchase_item(text) from public, anon;
grant execute on function public.purchase_item(text) to authenticated;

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
 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    -- Keep the length guard separate so oversized values are rejected before casting.
    if length(v_unlock->>'min_daily_wins') > 10 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if (v_unlock->>'min_daily_wins')::numeric > 2147483647 then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_wins := (v_unlock->>'min_daily_wins')::integer;
    select count(*)::integer
      into v_daily_wins
      from public.player_progress
     where user_id = v
       and kind = 'daily'
       and status = 'won';

    if v_daily_wins < v_required_wins then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'min_daily_wins',
        'required', v_required_wins,
        'actual', v_daily_wins
      );
    end if;
  end if;

  if v_unlock ? 'required_item_id' then
    if jsonb_typeof(v_unlock->'required_item_id') <> 'string'
       or btrim(v_unlock->>'required_item_id') = ''
       or v_unlock->>'required_item_id' = p_item then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    v_required_item := v_unlock->>'required_item_id';
    if not exists (select 1 from public.shop_items where id = v_required_item) then
      return jsonb_build_object('ok', false, 'code', 'invalid_unlock_condition');
    end if;

    if not exists (
      select 1
        from public.player_inventory
       where user_id = v
         and item_id = v_required_item
    ) then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'condition', 'required_item_id',
        'required_item_id', v_required_item
      );
    end if;
  end if;

  insert into public.player_wallets (user_id)
  values (v)
  on conflict do nothing;

  select balance into bal
    from public.player_wallets
   where user_id = v
   for update;

  if it.is_default
     or exists (
       select 1
         from public.player_inventory
        where user_id = v
          and item_id = p_item
     ) then
    return jsonb_build_object('ok', false, 'code', 'owned', 'balance', bal);
  end if;

  if bal < it.price then
    return jsonb_build_object('ok', false, 'code', 'insufficient', 'balance', bal, 'needed', it.price - bal);
  end if;

  if it.price > 0 then
    insert into public.credit_transactions (user_id, amount, transaction_type, reason, related_puzzle_id)
    values (v, -it.price, 'purchase', 'purchase:' || it.id, null);

    update public.player_wallets
       set balance = balance - it.price,
           updated_at = now()
     where user_id = v;
  end if;

  insert into public.player_inventory (user_id, item_id, slot)
  values (v, it.id, it.slot);

  return jsonb_build_object('ok', true, 'balance', bal - it.price, 'item_id', it.id);
end;
$$;

revoke all on function public.purchase_item(text) from public, anon;
grant execute on function public.purchase_item(text) to authenticated;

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
