-- Move planner (move.html). Run AFTER jobs-agent.sql: it reuses that agent token. Safe to run more than once.
-- Run in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Row-level security: every signed-in user only ever sees and changes their own rows.
--
-- Who writes what
--   you (move.html)        : move_profile (weights, passports, lifestyle), each town's status and notes, sessions
--   data script / agent    : towns and their surf spots, computed climate + surf, researched facts (phase 2–3)
--                            through the move_agent_* functions below, with the same token as the job agents
--                            (agents/.env → KK_AGENT_TOKEN). It never changes a town's status or your notes.

-- 1. Your settings: {passports, currency, household, lifestyle, weights, rules}
create table if not exists public.move_profile (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. One row per candidate town
create table if not exists public.move_places (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  country     text not null,               -- ISO 3166 alpha-2, e.g. PT
  town        text not null,
  region      text,
  lat         double precision not null,
  lon         double precision not null,
  status      text not null default 'candidate' check (status in ('candidate','shortlist','dropped')),
  notes       text,
  spots       jsonb not null default '[]'::jsonb,  -- [{id, name, lat, lon, facing, levels, bottom, exposure, best_tide, notes, checked}]
  climate     jsonb not null default '{}'::jsonb,  -- computed monthly: {sun, tmax, rain, rain_days, sea, years, sea_years, model}
  surf        jsonb not null default '{}'::jsonb,  -- computed monthly good days: {beginner, intermediate, spots:{id:{…}}, years, rules}
  research    jsonb not null default '{}'::jsonb,  -- phase 2–3: residency, allowance lines, station sun hours, local safety; each with source + date
  computed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, country, town)
);

-- 3. Surf sessions you log (phase 4: tunes the "good day" rules, the Lazy Surfer way)
create table if not exists public.move_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  place_id   uuid references public.move_places (id) on delete set null,
  spot       text,                          -- spot id within the town, or a free-text name for a beach you surf now
  lat        double precision,
  lon        double precision,
  surfed_at  timestamptz not null,
  who        text,
  level      text check (level in ('beginner','intermediate')),
  rating     int check (rating between 1 and 5),
  notes      text,
  conditions jsonb not null default '{}'::jsonb, -- filled from the model for that hour
  created_at timestamptz not null default now()
);

alter table public.move_profile  enable row level security;
alter table public.move_places   enable row level security;
alter table public.move_sessions enable row level security;

drop policy if exists "own move profile" on public.move_profile;
create policy "own move profile" on public.move_profile
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "own move places" on public.move_places;
create policy "own move places" on public.move_places
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "own move sessions" on public.move_sessions;
create policy "own move sessions" on public.move_sessions
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- keep updated_at fresh (same helper as supabase-schema.sql)
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists move_profile_touch on public.move_profile;
create trigger move_profile_touch before update on public.move_profile
  for each row execute function public.touch_updated_at();

drop trigger if exists move_places_touch on public.move_places;
create trigger move_places_touch before update on public.move_places
  for each row execute function public.touch_updated_at();

-- 4. Agent access. Same token as the job agents (public.job_agent_user from jobs-agent.sql).

-- read: your settings + every town with its spots (so the script knows what to compute)
create or replace function public.move_agent_get(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  return jsonb_build_object(
    'prefs',  coalesce((select prefs from public.move_profile where user_id = uid), '{}'::jsonb),
    'places', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', id, 'country', country, 'town', town, 'region', region, 'lat', lat, 'lon', lon,
                 'status', status, 'spots', spots, 'research', research, 'computed_at', computed_at)
                 order by country, town)
               from public.move_places where user_id = uid), '[]'::jsonb));
end $$;

-- write: add towns or update them, matched on (country, town). Only the keys given change.
-- Taken: region, lat, lon, spots, climate, surf, research. Never status or notes.
create or replace function public.move_agent_put(p_token text, p_places jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token); p jsonb; n int := 0;
begin
  if jsonb_typeof(p_places) <> 'array' then raise exception 'p_places must be a JSON array'; end if;
  if jsonb_array_length(p_places) > 60 then raise exception 'at most 60 towns per call'; end if;
  for p in select * from jsonb_array_elements(p_places) loop
    if coalesce(p->>'country','') !~ '^[A-Z]{2}$' or coalesce(p->>'town','') = '' then
      raise exception 'each town needs country (2 capital letters) and town'; end if;
    insert into public.move_places as t (user_id, country, town, region, lat, lon, spots, climate, surf, research, computed_at)
    values (uid, p->>'country', p->>'town', p->>'region', (p->>'lat')::float8, (p->>'lon')::float8,
            coalesce(p->'spots', '[]'::jsonb), coalesce(p->'climate', '{}'::jsonb), coalesce(p->'surf', '{}'::jsonb),
            coalesce(p->'research', '{}'::jsonb),
            case when p ? 'climate' or p ? 'surf' then now() end)
    on conflict (user_id, country, town) do update set
      region      = case when p ? 'region'   then p->>'region'             else t.region end,
      lat         = case when p ? 'lat'      then (p->>'lat')::float8      else t.lat end,
      lon         = case when p ? 'lon'      then (p->>'lon')::float8      else t.lon end,
      spots       = case when p ? 'spots'    then p->'spots'               else t.spots end,
      climate     = case when p ? 'climate'  then p->'climate'             else t.climate end,
      surf        = case when p ? 'surf'     then p->'surf'                else t.surf end,
      research    = case when p ? 'research' then t.research || p->'research' else t.research end,
      computed_at = case when p ? 'climate' or p ? 'surf' then now()     else t.computed_at end;
    n := n + 1;
  end loop;
  return n;
end $$;
