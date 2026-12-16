-- =====================================================================================
-- THE VAULT  ·  Stage 10.5  ·  Vault Creative Studio & Central Asset Infrastructure
-- Run once in the Supabase SQL editor AFTER Stage 9 (profiles, player_progress, player_settings)
-- and Stage 10 (player_wallets, credit_transactions, shop_items, player_inventory).
-- Safe to re-run: uses IF NOT EXISTS, CREATE OR REPLACE, and idempotent policies.
--
-- SECURITY ARCHITECTURE
--   * Administrator authorization is enforced server-side via `public.studio_admins` and
--     `public.is_studio_admin()`. No frontend password or client-side secret is trusted.
--   * Ordinary users and anonymous visitors can ONLY SELECT published/public rows.
--   * Only verified rows in `public.studio_admins` can INSERT, UPDATE, or DELETE Studio records,
--     manage `public.shop_items`, or upload/replace/delete objects in Supabase Storage.
--   * All admin mutations log automatically or via RPC into `public.studio_activity_log`.
-- =====================================================================================

-- 1. ADMINISTRATOR AUTHORIZATION TABLE
create table if not exists public.studio_admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  role        text not null default 'admin' check (role in ('owner', 'admin', 'editor')),
  granted_by  uuid references auth.users(id) on delete set null,
  notes       text not null default '',
  created_at  timestamptz not null default now()
);

alter table public.studio_admins enable row level security;
revoke all on public.studio_admins from anon, authenticated;
grant select on public.studio_admins to authenticated;

-- Helper function checked by RLS policies, Storage policies, and RPCs
create or replace function public.is_studio_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.studio_admins where user_id = auth.uid()
  );
$$;
revoke all on function public.is_studio_admin() from public, anon;
grant execute on function public.is_studio_admin() to authenticated;

drop policy if exists studio_admins_self_read on public.studio_admins;
create policy studio_admins_self_read on public.studio_admins
  for select to authenticated
  using (user_id = auth.uid());

-- RPC so the frontend can cleanly verify server-side admin status without leaking other admins
create or replace function public.check_studio_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.studio_admins%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('authorized', false);
  end if;
  select * into v_rec from public.studio_admins where user_id = v_uid;
  if not found then
    return jsonb_build_object('authorized', false);
  end if;
  return jsonb_build_object(
    'authorized', true,
    'role', v_rec.role,
    'created_at', v_rec.created_at
  );
end;
$$;
revoke all on function public.check_studio_access() from public, anon;
grant execute on function public.check_studio_access() to authenticated;


-- 2. CENTRAL ASSET REGISTRY (`public.studio_assets`)
create table if not exists public.studio_assets (
  id                text primary key,
  name              text not null,
  description       text not null default '',
  domain            text not null default 'library'
                      check (domain in ('library','background','icon','illustration','texture')),
  category          text not null default 'general',
  file_type         text not null check (file_type in ('svg','png','jpg','jpeg','webp')),
  mime_type         text not null,
  file_size         bigint not null default 0 check (file_size >= 0),
  width             integer,
  height            integer,
  storage_bucket    text not null default 'vault-assets-public',
  storage_path      text not null,
  public_url        text,
  checksum          text,
  status            text not null default 'draft' check (status in ('draft','published','archived')),
  visibility        text not null default 'private' check (visibility in ('public','private','shop_only')),
  assignment_target text,             -- e.g. 'bg:main_app', 'bg:game_board', 'icon:nav_shop', 'future:vault_lab'
  behavior_config   jsonb not null default '{}'::jsonb, -- background fit/position/repeat/attachment, icon sizing, etc.
  tags              text[] not null default '{}',
  current_version   integer not null default 1 check (current_version >= 1),
  created_by        uuid references auth.users(id) on delete set null,
  updated_by        uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  published_at      timestamptz
);

create index if not exists idx_studio_assets_status on public.studio_assets (status, domain, category);
create index if not exists idx_studio_assets_target on public.studio_assets (assignment_target) where status = 'published';
create index if not exists idx_studio_assets_tags on public.studio_assets using gin (tags);

alter table public.studio_assets enable row level security;
revoke all on public.studio_assets from anon, authenticated;
grant select on public.studio_assets to anon, authenticated;
grant insert, update, delete on public.studio_assets to authenticated;

drop policy if exists studio_assets_public_read on public.studio_assets;
create policy studio_assets_public_read on public.studio_assets
  for select to anon, authenticated
  using (status = 'published' and visibility in ('public', 'shop_only'));

drop policy if exists studio_assets_admin_all on public.studio_assets;
create policy studio_assets_admin_all on public.studio_assets
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());


-- 3. ASSET VERSION HISTORY (`public.studio_asset_versions`)
create table if not exists public.studio_asset_versions (
  id              bigint generated always as identity primary key,
  asset_id        text not null references public.studio_assets(id) on delete cascade,
  version_number  integer not null check (version_number >= 1),
  storage_bucket  text not null,
  storage_path    text not null,
  public_url      text,
  file_type       text not null,
  mime_type       text not null,
  file_size       bigint not null default 0,
  change_note     text not null default '',
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (asset_id, version_number)
);

create index if not exists idx_studio_asset_versions_asset on public.studio_asset_versions (asset_id, version_number desc);

alter table public.studio_asset_versions enable row level security;
revoke all on public.studio_asset_versions from anon, authenticated;
grant select, insert, update, delete on public.studio_asset_versions to authenticated;

drop policy if exists studio_versions_admin_all on public.studio_asset_versions;
create policy studio_versions_admin_all on public.studio_asset_versions
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());


-- 4. VISUAL THEMES (`public.studio_themes`)
create table if not exists public.studio_themes (
  id              text primary key,
  name            text not null,
  slug            text not null unique,
  description     text not null default '',
  status          text not null default 'draft' check (status in ('draft','published','archived')),
  is_default      boolean not null default false,
  palette         jsonb not null default '{}'::jsonb,
  typography      jsonb not null default '{}'::jsonb,
  surfaces        jsonb not null default '{}'::jsonb,
  board_style     jsonb not null default '{}'::jsonb,
  bg_asset_id     text references public.studio_assets(id) on delete set null,
  icon_set_id     text,
  decor_asset_id  text references public.studio_assets(id) on delete set null,
  shop_item_id    text references public.shop_items(id) on delete set null,
  created_by      uuid references auth.users(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  published_at    timestamptz
);

create index if not exists idx_studio_themes_status on public.studio_themes (status);

alter table public.studio_themes enable row level security;
revoke all on public.studio_themes from anon, authenticated;
grant select on public.studio_themes to anon, authenticated;
grant insert, update, delete on public.studio_themes to authenticated;

drop policy if exists studio_themes_public_read on public.studio_themes;
create policy studio_themes_public_read on public.studio_themes
  for select to anon, authenticated
  using (status = 'published');

drop policy if exists studio_themes_admin_all on public.studio_themes;
create policy studio_themes_admin_all on public.studio_themes
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());


-- 5. ICON SETS (`public.studio_icon_sets` & `public.studio_icon_set_items`)
create table if not exists public.studio_icon_sets (
  id              text primary key,
  name            text not null,
  description     text not null default '',
  status          text not null default 'draft' check (status in ('draft','published','archived')),
  shop_item_id    text references public.shop_items(id) on delete set null,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.studio_icon_set_items (
  set_id          text not null references public.studio_icon_sets(id) on delete cascade,
  slot_key        text not null, -- e.g. 'nav_account', 'nav_calendar', 'nav_shop', 'sym_crimson', etc.
  asset_id        text not null references public.studio_assets(id) on delete cascade,
  primary key (set_id, slot_key)
);

alter table public.studio_icon_sets enable row level security;
alter table public.studio_icon_set_items enable row level security;
revoke all on public.studio_icon_sets, public.studio_icon_set_items from anon, authenticated;
grant select on public.studio_icon_sets, public.studio_icon_set_items to anon, authenticated;
grant insert, update, delete on public.studio_icon_sets, public.studio_icon_set_items to authenticated;

drop policy if exists studio_icon_sets_public_read on public.studio_icon_sets;
create policy studio_icon_sets_public_read on public.studio_icon_sets
  for select to anon, authenticated using (status = 'published');
drop policy if exists studio_icon_sets_admin_all on public.studio_icon_sets;
create policy studio_icon_sets_admin_all on public.studio_icon_sets
  for all to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());

drop policy if exists studio_icon_set_items_public_read on public.studio_icon_set_items;
create policy studio_icon_set_items_public_read on public.studio_icon_set_items
  for select to anon, authenticated
  using (exists (select 1 from public.studio_icon_sets s where s.id = set_id and s.status = 'published'));
drop policy if exists studio_icon_set_items_admin_all on public.studio_icon_set_items;
create policy studio_icon_set_items_admin_all on public.studio_icon_set_items
  for all to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());


-- 6. COLLECTIONS (`public.studio_collections` & `public.studio_collection_items`)
create table if not exists public.studio_collections (
  id              text primary key,
  name            text not null,
  slug            text not null unique,
  description     text not null default '',
  cover_asset_id  text references public.studio_assets(id) on delete set null,
  status          text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order      integer not null default 0,
  created_by      uuid references auth.users(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  published_at    timestamptz
);

create table if not exists public.studio_collection_items (
  id              bigint generated always as identity primary key,
  collection_id   text not null references public.studio_collections(id) on delete cascade,
  item_type       text not null check (item_type in ('asset','theme','shop_item')),
  ref_id          text not null,
  sort_order      integer not null default 0,
  added_at        timestamptz not null default now(),
  unique (collection_id, item_type, ref_id)
);

alter table public.studio_collections enable row level security;
alter table public.studio_collection_items enable row level security;
revoke all on public.studio_collections, public.studio_collection_items from anon, authenticated;
grant select on public.studio_collections, public.studio_collection_items to anon, authenticated;
grant insert, update, delete on public.studio_collections, public.studio_collection_items to authenticated;

drop policy if exists studio_collections_public_read on public.studio_collections;
create policy studio_collections_public_read on public.studio_collections
  for select to anon, authenticated using (status = 'published');
drop policy if exists studio_collections_admin_all on public.studio_collections;
create policy studio_collections_admin_all on public.studio_collections
  for all to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());

drop policy if exists studio_collection_items_public_read on public.studio_collection_items;
create policy studio_collection_items_public_read on public.studio_collection_items
  for select to anon, authenticated
  using (exists (select 1 from public.studio_collections c where c.id = collection_id and c.status = 'published'));
drop policy if exists studio_collection_items_admin_all on public.studio_collection_items;
create policy studio_collection_items_admin_all on public.studio_collection_items
  for all to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());


-- 7. EXTEND EXISTING `public.shop_items` WITHOUT BREAKING STAGE 10
-- Adds optional links to Studio assets, themes, and collections, plus admin RLS policies.
alter table public.shop_items
  add column if not exists asset_id text references public.studio_assets(id) on delete set null,
  add column if not exists theme_id text references public.studio_themes(id) on delete set null,
  add column if not exists unlock_condition jsonb not null default '{}'::jsonb,
  add column if not exists archived boolean not null default false;

-- Allow admins to manage shop_items while preserving existing player read policy
grant insert, update, delete on public.shop_items to authenticated;

drop policy if exists items_read on public.shop_items;
create policy items_read on public.shop_items
  for select to anon, authenticated
  using ((available and not archived) or public.is_studio_admin());

drop policy if exists items_admin_write on public.shop_items;
create policy items_admin_write on public.shop_items
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());


-- 8. STUDIO SETTINGS & ADMINISTRATIVE ACTIVITY LOG
create table if not exists public.studio_settings (
  id                  integer primary key default 1 check (id = 1),
  max_upload_bytes    bigint not null default 5242880, -- 5 MB default
  allowed_formats     text[] not null default array['svg','png','jpg','jpeg','webp'],
  default_category    text not null default 'general',
  require_description boolean not null default false,
  auto_version_backup boolean not null default true,
  preview_default_vp  text not null default 'desktop' check (preview_default_vp in ('desktop','tablet','mobile')),
  updated_by          uuid references auth.users(id) on delete set null,
  updated_at          timestamptz not null default now()
);

insert into public.studio_settings (id) values (1) on conflict (id) do nothing;

alter table public.studio_settings enable row level security;
revoke all on public.studio_settings from anon, authenticated;
grant select, update on public.studio_settings to authenticated;

drop policy if exists studio_settings_admin_all on public.studio_settings;
create policy studio_settings_admin_all on public.studio_settings
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());

create table if not exists public.studio_activity_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references auth.users(id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text not null,
  summary     text not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_studio_activity_created on public.studio_activity_log (created_at desc);

alter table public.studio_activity_log enable row level security;
revoke all on public.studio_activity_log from anon, authenticated;
grant select, insert on public.studio_activity_log to authenticated;

drop policy if exists studio_activity_admin_all on public.studio_activity_log;
create policy studio_activity_admin_all on public.studio_activity_log
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());



-- Explicit sequence permissions for identity columns (studio_asset_versions, studio_collection_items, studio_activity_log)
grant usage, select on all sequences in schema public to authenticated;

-- 9. CENTRAL ASSET REGISTRY PUBLIC BUNDLE RPC (Fast single-call hydration for the game)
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


-- 10. SUPABASE STORAGE BUCKETS & POLICIES
-- Two buckets:
--   1. `vault-assets-public`  (public = true): serves published game assets with CDN caching.
--   2. `vault-assets-private` (public = false): stores draft/archived files and historical versions.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('vault-assets-public', 'vault-assets-public', true, 10485760, array['image/svg+xml','image/png','image/jpeg','image/webp']),
  ('vault-assets-private', 'vault-assets-private', false, 10485760, array['image/svg+xml','image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access ONLY for `vault-assets-public`
drop policy if exists "Vault public assets readable by all" on storage.objects;
create policy "Vault public assets readable by all"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'vault-assets-public');

-- Admins have full read/insert/update/delete on both buckets
drop policy if exists "Studio admins full access to vault buckets" on storage.objects;
create policy "Studio admins full access to vault buckets"
  on storage.objects for all
  to authenticated
  using (bucket_id in ('vault-assets-public', 'vault-assets-private') and public.is_studio_admin())
  with check (bucket_id in ('vault-assets-public', 'vault-assets-private') and public.is_studio_admin());

-- =====================================================================================
-- POST-MIGRATION: GRANT YOURSELF ADMINISTRATOR ACCESS
-- Replace YOUR_USER_UUID_HERE with your UUID from Supabase > Authentication > Users:
--
--   insert into public.studio_admins (user_id, role, notes)
--   values ('YOUR_USER_UUID_HERE', 'owner', 'Primary Vault Creative Director')
--   on conflict (user_id) do update set role = 'owner';
-- =====================================================================================
