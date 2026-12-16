-- Stage 10.6B: expose the shop item linked to each published icon set.
-- Run this once in the Supabase SQL Editor after merging Stage 10.6B.
-- This changes only the published registry payload; it does not alter player data.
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
        'id', id,
        'name', name,
        'domain', domain,
        'category', category,
        'file_type', file_type,
        'public_url', public_url,
        'assignment_target', assignment_target,
        'behavior_config', behavior_config,
        'tags', tags,
        'current_version', current_version
      ) order by updated_at desc)
      from public.studio_assets
      where status = 'published' and visibility in ('public', 'shop_only')
    ), '[]'::jsonb),
    'themes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'name', name,
        'slug', slug,
        'description', description,
        'palette', palette,
        'typography', typography,
        'surfaces', surfaces,
        'board_style', board_style,
        'bg_asset_id', bg_asset_id,
        'icon_set_id', icon_set_id,
        'decor_asset_id', decor_asset_id
      ) order by created_at asc)
      from public.studio_themes
      where status = 'published'
    ), '[]'::jsonb),
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'name', name,
        'slug', slug,
        'description', description,
        'cover_asset_id', cover_asset_id
      ) order by sort_order asc, created_at desc)
      from public.studio_collections
      where status = 'published'
    ), '[]'::jsonb),
    'icon_sets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'shop_item_id', s.shop_item_id,
        'items', coalesce((
          select jsonb_object_agg(i.slot_key, i.asset_id)
          from public.studio_icon_set_items i
          where i.set_id = s.id
        ), '{}'::jsonb)
      ))
      from public.studio_icon_sets s
      where s.status = 'published'
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_published_registry() from public;
grant execute on function public.get_published_registry() to anon, authenticated;
