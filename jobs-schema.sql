-- Job application dashboard (jobs.html). Safe to run more than once.
-- Run in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Row-level security: every signed-in user only ever sees and changes their own rows.
--
-- Who writes what
--   you (jobs.html)   : job_profile, decisions (status proposed → approved/skipped), answers, CV-change keep/drop, cover-letter edits
--   sourcing agent    : inserts jobs with status 'proposed' + fit, cv_changes, cover_letter, questions
--   apply agent       : approved → preparing → ready (fills packet) → submitted
--   inbox agent       : submitted → responded / interview / offer / rejected (+ reply_summary)

-- 1. Your profile: what to look for, your base CV, and background facts agents may reuse
create table if not exists public.job_profile (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb,   -- {apply_email, titles, locations, remote, salary_min, must_have, avoid, notes}
  base_cv    text  not null default '',
  facts      jsonb not null default '[]'::jsonb,   -- [{q, a, at, from}] answers you gave to background questions
  updated_at timestamptz not null default now()
);

-- 2. One row per job advert
create table if not exists public.jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status        text not null default 'proposed' check (status in
                  ('proposed','skipped','approved','preparing','ready','submitted',
                   'responded','interview','offer','rejected','withdrawn')),
  source        text,                 -- where the agent found it
  url           text,                 -- original advert
  title         text not null,
  company       text not null,
  location      text,
  remote        text,                 -- 'remote' | 'hybrid' | 'on-site'
  salary        text,
  posted_on     date,
  deadline      date,
  description   text,
  fit_score     int check (fit_score between 0 and 100),
  fit_reasons   jsonb not null default '[]'::jsonb,  -- [{ok: true|false, text}]
  cv_changes    jsonb not null default '[]'::jsonb,  -- [{section, before, after, why, keep: null|true|false}]
  cover_letter  text,
  questions     jsonb not null default '[]'::jsonb,  -- [{id, q, kind: 'background'|'application', required, answer}]
  packet        jsonb not null default '{}'::jsonb,  -- filled by apply agent: {apply_url, cv_text, cover_letter, form_answers, notes}
  events        jsonb not null default '[]'::jsonb,  -- [{at, who: 'you'|'agent', text}]
  decided_at    timestamptz,
  submitted_at  timestamptz,
  last_reply_at timestamptz,
  reply_summary text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, url)
);

create index if not exists jobs_user_status on public.jobs (user_id, status);

alter table public.job_profile enable row level security;
alter table public.jobs        enable row level security;

drop policy if exists "own profile" on public.job_profile;
create policy "own profile" on public.job_profile
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "own jobs" on public.jobs;
create policy "own jobs" on public.jobs
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- keep updated_at fresh (same helper as supabase-schema.sql)
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists job_profile_touch on public.job_profile;
create trigger job_profile_touch before update on public.job_profile
  for each row execute function public.touch_updated_at();

drop trigger if exists jobs_touch on public.jobs;
create trigger jobs_touch before update on public.jobs
  for each row execute function public.touch_updated_at();
