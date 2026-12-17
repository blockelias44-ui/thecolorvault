-- =====================================================================================
-- THE VAULT · Stage 10.6D · Seasonal Vault Pass
-- REVIEW ONLY. Do not execute against production until reviewed and backed up.
--
-- Player XP is derived from the existing daily player_progress rows. This prevents
-- duplicate XP writes, but the existing game sync permits players to edit their own
-- progress rows; this migration does NOT make puzzle outcomes tamper-proof. A future
-- server-validated puzzle engine is required for that stronger guarantee.
--
-- Premium track unlocks use existing in-game Vault Credits only. No real-money
-- payments, subscriptions, or external payment integration are introduced.
-- =====================================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.vault_pass_seasons (
  id text primary key,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','scheduled','active','ended')),
  max_level integer not null default 30 check (max_level between 1 and 100),
  xp_per_level integer not null default 100 check (xp_per_level between 25 and 1000),
  premium_price_credits integer not null default 250 check (premium_price_credits between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vault_pass_season_dates check (ends_at > starts_at)
);
create unique index if not exists vault_pass_one_active_season
  on public.vault_pass_seasons ((status))
  where status = 'active';

create table if not exists public.vault_pass_rewards (
  id text primary key,
  season_id text not null references public.vault_pass_seasons(id) on delete cascade,
  level integer not null check (level between 1 and 100),
  track text not null check (track in ('free','premium')),
  reward_type text not null check (reward_type in ('credits','shop_item')),
  reward_value text not null,
  label text not null check (char_length(label) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (season_id, level, track)
);
create index if not exists vault_pass_rewards_season_level_idx
  on public.vault_pass_rewards (season_id, level, track, sort_order);

create table if not exists public.vault_pass_missions (
  id text primary key,
  season_id text not null references public.vault_pass_seasons(id) on delete cascade,
  cadence text not null check (cadence in ('daily','weekly')),
  metric text not null check (metric in ('daily_wins','expert_wins','perfect_wins')),
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '' check (char_length(description) <= 240),
  target_count integer not null default 1 check (target_count between 1 and 20),
  xp_reward integer not null default 25 check (xp_reward between 1 and 1000),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists vault_pass_missions_season_idx
  on public.vault_pass_missions (season_id, active, cadence, sort_order);

create table if not exists public.vault_pass_players (
  user_id uuid not null references auth.users(id) on delete cascade,
  season_id text not null references public.vault_pass_seasons(id) on delete cascade,
  premium_unlocked boolean not null default false,
  premium_unlocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, season_id)
);

create table if not exists public.vault_pass_claims (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  season_id text not null references public.vault_pass_seasons(id) on delete cascade,
  reward_id text not null references public.vault_pass_rewards(id) on delete restrict,
  claimed_at timestamptz not null default now(),
  unique (user_id, reward_id)
);
create index if not exists vault_pass_claims_user_season_idx
  on public.vault_pass_claims (user_id, season_id, claimed_at desc);

alter table public.vault_pass_seasons enable row level security;
alter table public.vault_pass_rewards enable row level security;
alter table public.vault_pass_missions enable row level security;
alter table public.vault_pass_players enable row level security;
alter table public.vault_pass_claims enable row level security;

drop policy if exists vault_pass_seasons_public_read on public.vault_pass_seasons;
create policy vault_pass_seasons_public_read on public.vault_pass_seasons
  for select to anon, authenticated
  using (status <> 'draft');
drop policy if exists vault_pass_seasons_admin_all on public.vault_pass_seasons;
create policy vault_pass_seasons_admin_all on public.vault_pass_seasons
  for all to authenticated using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists vault_pass_rewards_public_read on public.vault_pass_rewards;
create policy vault_pass_rewards_public_read on public.vault_pass_rewards
  for select to anon, authenticated
  using (exists (
    select 1 from public.vault_pass_seasons s
    where s.id = season_id and s.status <> 'draft'
  ));
drop policy if exists vault_pass_rewards_admin_all on public.vault_pass_rewards;
create policy vault_pass_rewards_admin_all on public.vault_pass_rewards
  for all to authenticated using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists vault_pass_missions_public_read on public.vault_pass_missions;
create policy vault_pass_missions_public_read on public.vault_pass_missions
  for select to anon, authenticated
  using (exists (
    select 1 from public.vault_pass_seasons s
    where s.id = season_id and s.status <> 'draft'
  ));
drop policy if exists vault_pass_missions_admin_all on public.vault_pass_missions;
create policy vault_pass_missions_admin_all on public.vault_pass_missions
  for all to authenticated using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists vault_pass_players_self_read on public.vault_pass_players;
create policy vault_pass_players_self_read on public.vault_pass_players
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists vault_pass_claims_self_read on public.vault_pass_claims;
create policy vault_pass_claims_self_read on public.vault_pass_claims
  for select to authenticated using (user_id = (select auth.uid()));

grant select on public.vault_pass_seasons, public.vault_pass_rewards, public.vault_pass_missions to anon, authenticated;
grant select on public.vault_pass_players, public.vault_pass_claims to authenticated;
grant insert, update, delete on public.vault_pass_seasons, public.vault_pass_rewards, public.vault_pass_missions to authenticated;
revoke insert, update, delete on public.vault_pass_players, public.vault_pass_claims from anon, authenticated;
revoke all on public.vault_pass_players, public.vault_pass_claims from anon;

create or replace function private.vault_pass_xp(p_user uuid, p_season text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.vault_pass_seasons%rowtype;
  v_base integer := 0;
  v_daily integer := 0;
  v_weekly integer := 0;
  v_today date := (now() at time zone 'UTC')::date;
  v_start date;
  v_end date;
begin
  select * into s from public.vault_pass_seasons where id = p_season;
  if not found then return 0; end if;
  v_start := (s.starts_at at time zone 'UTC')::date;
  v_end := least(v_today, (s.ends_at at time zone 'UTC')::date);

  select
    count(*) filter (where pp.status = 'won')::integer * 20
    + count(*) filter (where pp.status = 'won' and pp.difficulty = 'EXPERT')::integer * 10
    + count(*) filter (where pp.status = 'won' and pp.rank = 'PERFECT')::integer * 10
  into v_base
  from public.player_progress pp
  where pp.user_id = p_user
    and pp.kind = 'daily'
    and pp.puzzle_date between v_start and v_end
    and pp.status = 'won';

  select coalesce(sum(m.xp_reward), 0)::integer into v_daily
  from public.vault_pass_missions m
  cross join generate_series(v_start, v_end, interval '1 day') as d(day)
  where m.season_id = p_season and m.active and m.cadence = 'daily'
    and (
      select count(*) from public.player_progress pp
      where pp.user_id = p_user and pp.kind = 'daily'
        and pp.puzzle_date = d.day::date and pp.status = 'won'
        and (
          (m.metric = 'daily_wins')
          or (m.metric = 'expert_wins' and pp.difficulty = 'EXPERT')
          or (m.metric = 'perfect_wins' and pp.rank = 'PERFECT')
        )
    ) >= m.target_count;

  select coalesce(sum(m.xp_reward), 0)::integer into v_weekly
  from public.vault_pass_missions m
  cross join generate_series(
    date_trunc('week', v_start::timestamp)::date,
    date_trunc('week', v_end::timestamp)::date,
    interval '7 days'
  ) as w(week_start)
  where m.season_id = p_season and m.active and m.cadence = 'weekly'
    and (
      select count(*) from public.player_progress pp
      where pp.user_id = p_user and pp.kind = 'daily'
        and pp.puzzle_date >= greatest(w.week_start::date, v_start)
        and pp.puzzle_date < least(w.week_start::date + 7, v_end + 1)
        and pp.status = 'won'
        and (
          (m.metric = 'daily_wins')
          or (m.metric = 'expert_wins' and pp.difficulty = 'EXPERT')
          or (m.metric = 'perfect_wins' and pp.rank = 'PERFECT')
        )
    ) >= m.target_count;

  return least(s.max_level * s.xp_per_level, coalesce(v_base,0) + v_daily + v_weekly);
end;
$$;
revoke all on function private.vault_pass_xp(uuid, text) from public, anon, authenticated;

create or replace function public.vault_pass_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  s public.vault_pass_seasons%rowtype;
  v_xp integer;
  v_level integer;
  v_premium boolean := false;
  v_today date := (now() at time zone 'UTC')::date;
  v_week_start date := date_trunc('week', (now() at time zone 'UTC'))::date;
  v_season_start date;
  v_season_end date;
  v_missions jsonb;
  v_rewards jsonb;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  select * into s
  from public.vault_pass_seasons
  where status = 'active' and now() between starts_at and ends_at
  order by starts_at desc limit 1;

  if not found then
    return jsonb_build_object('season', null, 'xp', 0, 'level', 0, 'missions', '[]'::jsonb, 'rewards', '[]'::jsonb, 'premium_unlocked', false);
  end if;

  v_season_start := (s.starts_at at time zone 'UTC')::date;
  v_season_end := least(v_today, (s.ends_at at time zone 'UTC')::date);
  v_xp := private.vault_pass_xp(v_user, s.id);
  v_level := least(s.max_level, floor(v_xp::numeric / s.xp_per_level)::integer + 1);
  select coalesce(bool_or(premium_unlocked), false) into v_premium
  from public.vault_pass_players where user_id = v_user and season_id = s.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'cadence', m.cadence, 'metric', m.metric, 'title', m.title,
    'description', m.description, 'target', m.target_count, 'xp_reward', m.xp_reward,
    'progress', least(m.target_count, (
      select count(*) from public.player_progress pp
      where pp.user_id = v_user and pp.kind = 'daily' and pp.status = 'won'
        and pp.puzzle_date between v_season_start and v_season_end
        and (
          (m.cadence = 'daily' and pp.puzzle_date = v_today)
          or (m.cadence = 'weekly' and pp.puzzle_date >= v_week_start and pp.puzzle_date < v_week_start + 7)
        )
        and (
          m.metric = 'daily_wins'
          or (m.metric = 'expert_wins' and pp.difficulty = 'EXPERT')
          or (m.metric = 'perfect_wins' and pp.rank = 'PERFECT')
        )
    )), 'completed', (
      select count(*) from public.player_progress pp
      where pp.user_id = v_user and pp.kind = 'daily' and pp.status = 'won'
        and pp.puzzle_date between v_season_start and v_season_end
        and (
          (m.cadence = 'daily' and pp.puzzle_date = v_today)
          or (m.cadence = 'weekly' and pp.puzzle_date >= v_week_start and pp.puzzle_date < v_week_start + 7)
        )
        and (
          m.metric = 'daily_wins'
          or (m.metric = 'expert_wins' and pp.difficulty = 'EXPERT')
          or (m.metric = 'perfect_wins' and pp.rank = 'PERFECT')
        )
    ) >= m.target_count
  ) order by m.cadence, m.sort_order, m.id), '[]'::jsonb)
  into v_missions
  from public.vault_pass_missions m
  where m.season_id = s.id and m.active;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'level', r.level, 'track', r.track, 'reward_type', r.reward_type,
    'reward_value', r.reward_value, 'label', r.label, 'description', r.description,
    'claimed', exists (
      select 1 from public.vault_pass_claims c
      where c.user_id = v_user and c.reward_id = r.id
    )
  ) order by r.level, r.track), '[]'::jsonb)
  into v_rewards
  from public.vault_pass_rewards r where r.season_id = s.id;

  return jsonb_build_object(
    'season', jsonb_build_object('id',s.id,'name',s.name,'description',s.description,
      'starts_at',s.starts_at,'ends_at',s.ends_at,'max_level',s.max_level,
      'xp_per_level',s.xp_per_level,'premium_price_credits',s.premium_price_credits),
    'xp',v_xp,'level',v_level,'level_xp',mod(v_xp,s.xp_per_level),
    'xp_per_level',s.xp_per_level,'premium_unlocked',v_premium,
    'missions',v_missions,'rewards',v_rewards
  );
end;
$$;

create or replace function public.claim_vault_pass_reward(p_reward_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.vault_pass_rewards%rowtype;
  s public.vault_pass_seasons%rowtype;
  v_xp integer;
  v_level integer;
  v_premium boolean := false;
  v_claim_id bigint;
  v_amount integer;
  v_slot text;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  select * into r from public.vault_pass_rewards where id = p_reward_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  select * into s from public.vault_pass_seasons where id = r.season_id;
  if not found or s.status <> 'active' or now() not between s.starts_at and s.ends_at then
    return jsonb_build_object('ok',false,'code','season_inactive');
  end if;

  v_xp := private.vault_pass_xp(v_user, s.id);
  v_level := least(s.max_level, floor(v_xp::numeric / s.xp_per_level)::integer + 1);
  if r.level > v_level then return jsonb_build_object('ok',false,'code','level_locked','level',v_level); end if;

  select coalesce(bool_or(premium_unlocked),false) into v_premium
  from public.vault_pass_players where user_id = v_user and season_id = s.id;
  if r.track = 'premium' and not v_premium then
    return jsonb_build_object('ok',false,'code','premium_locked');
  end if;

  insert into public.vault_pass_claims(user_id,season_id,reward_id)
  values(v_user,s.id,r.id)
  on conflict(user_id,reward_id) do nothing
  returning id into v_claim_id;
  if v_claim_id is null then return jsonb_build_object('ok',false,'code','already_claimed'); end if;

  if r.reward_type = 'credits' then
    if r.reward_value !~ '^[0-9]{1,6}$' then raise exception 'invalid_reward_configuration'; end if;
    v_amount := r.reward_value::integer;
    if v_amount < 1 then raise exception 'invalid_reward_configuration'; end if;
    insert into public.player_wallets(user_id,balance) values(v_user,0) on conflict(user_id) do nothing;
    update public.player_wallets set balance = balance + v_amount, updated_at = now() where user_id = v_user;
    insert into public.credit_transactions(user_id,amount,transaction_type,reason,related_puzzle_id)
    values(v_user,v_amount,'reward','vault_pass:' || s.id || ':' || r.id,null);
  elsif r.reward_type = 'shop_item' then
    select slot into v_slot from public.shop_items where id = r.reward_value;
    if not found then raise exception 'invalid_reward_item'; end if;
    if exists(select 1 from public.player_inventory where user_id = v_user and item_id = r.reward_value) then
      raise exception 'reward_item_already_owned';
    end if;
    insert into public.player_inventory(user_id,item_id,slot) values(v_user,r.reward_value,v_slot);
  else
    raise exception 'invalid_reward_configuration';
  end if;

  return jsonb_build_object('ok',true,'reward_id',r.id,'level',r.level);
end;
$$;

create or replace function public.unlock_vault_pass_premium(p_season_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  s public.vault_pass_seasons%rowtype;
  v_balance integer;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.vault_pass_seasons where id = p_season_id for update;
  if not found or s.status <> 'active' or now() not between s.starts_at and s.ends_at then
    return jsonb_build_object('ok',false,'code','season_inactive');
  end if;
  if exists(select 1 from public.vault_pass_players where user_id = v_user and season_id = s.id and premium_unlocked) then
    return jsonb_build_object('ok',true,'code','already_unlocked');
  end if;
  if s.premium_price_credits > 0 then
    insert into public.player_wallets(user_id,balance) values(v_user,0) on conflict(user_id) do nothing;
    select balance into v_balance from public.player_wallets where user_id = v_user for update;
    if v_balance < s.premium_price_credits then
      return jsonb_build_object('ok',false,'code','insufficient_credits','balance',v_balance,'needed',s.premium_price_credits);
    end if;
    update public.player_wallets set balance = balance - s.premium_price_credits, updated_at = now() where user_id = v_user;
    insert into public.credit_transactions(user_id,amount,transaction_type,reason,related_puzzle_id)
    values(v_user,-s.premium_price_credits,'purchase','vault_pass_premium:' || s.id,null);
  end if;
  insert into public.vault_pass_players(user_id,season_id,premium_unlocked,premium_unlocked_at,updated_at)
  values(v_user,s.id,true,now(),now())
  on conflict(user_id,season_id) do update
    set premium_unlocked = true, premium_unlocked_at = now(), updated_at = now();
  return jsonb_build_object('ok',true,'premium_unlocked',true);
end;
$$;

revoke all on function public.vault_pass_state() from public, anon;
revoke all on function public.claim_vault_pass_reward(text) from public, anon;
revoke all on function public.unlock_vault_pass_premium(text) from public, anon;
grant execute on function public.vault_pass_state() to authenticated;
grant execute on function public.claim_vault_pass_reward(text) to authenticated;
grant execute on function public.unlock_vault_pass_premium(text) to authenticated;

-- Verification after an approved migration:
-- 1. Anonymous users cannot call player-state, unlock, or claim RPCs.
-- 2. A player sees only their own pass state/claims and cannot write those tables directly.
-- 3. Duplicate claims return already_claimed and cannot grant a second item/credit reward.
-- 4. Rewards cannot be claimed above the derived level or before the season is active.
-- 5. Premium unlock deducts only in-game Vault Credits and is serialized by wallet row locking.
-- 6. Studio admins can manage season/reward/mission catalogue rows through RLS.
