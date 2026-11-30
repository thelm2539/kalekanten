-- Agent access for the job dashboard. Run AFTER jobs-schema.sql. Safe to run more than once.
-- Run in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- How it works
--   jobs.html (profile tab → "agent access") makes a random token, shows it to you once,
--   and stores only its SHA-256 hash here. The agents on your Mac send the token to the
--   two functions below. Those functions can do exactly two things for that one user:
--   read the profile, and add new job proposals (status 'proposed'). Nothing else.
--   No service_role key is needed anywhere. Make a new token in the page to revoke the old one.

create table if not exists public.job_agent_tokens (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.job_agent_tokens enable row level security;

drop policy if exists "own agent token" on public.job_agent_tokens;
create policy "own agent token" on public.job_agent_tokens
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- token → user, or an error. Internal helper: not callable from the API.
create or replace function public.job_agent_user(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  update public.job_agent_tokens
     set last_used_at = now()
   where token_hash = encode(pg_catalog.sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  returning user_id into uid;
  if uid is null then raise exception 'invalid agent token' using errcode = '28000'; end if;
  return uid;
end $$;
revoke all on function public.job_agent_user(text) from public, anon, authenticated;

-- 1. read: profile + the advert URLs already known (so the agent never proposes a job twice)
create or replace function public.agent_get_profile(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  return jsonb_build_object(
    'prefs',   coalesce((select prefs   from public.job_profile where user_id = uid), '{}'::jsonb),
    'base_cv', coalesce((select base_cv from public.job_profile where user_id = uid), ''),
    'facts',   coalesce((select facts   from public.job_profile where user_id = uid), '[]'::jsonb),
    'known',   coalesce((select jsonb_agg(jsonb_build_object('url', url, 'title', title, 'company', company, 'status', status))
                           from public.jobs where user_id = uid), '[]'::jsonb));
end $$;

-- 2. write: add proposals. Only these columns are taken; status is always 'proposed'.
--    Duplicate URLs are ignored. Returns how many were added.
create or replace function public.agent_add_jobs(p_token text, p_jobs jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token); n int;
begin
  if jsonb_typeof(p_jobs) <> 'array' then raise exception 'p_jobs must be a JSON array'; end if;
  if jsonb_array_length(p_jobs) > 25 then raise exception 'at most 25 jobs per call'; end if;
  insert into public.jobs (user_id, status, source, url, title, company, location, remote, salary,
                           posted_on, deadline, description, fit_score, fit_reasons, cv_changes,
                           cover_letter, questions, events)
  select uid, 'proposed', j->>'source', j->>'url', j->>'title', j->>'company', j->>'location', j->>'remote', j->>'salary',
         nullif(j->>'posted_on','')::date, nullif(j->>'deadline','')::date, j->>'description',
         nullif(j->>'fit_score','')::int,
         coalesce(j->'fit_reasons', '[]'::jsonb), coalesce(j->'cv_changes', '[]'::jsonb),
         j->>'cover_letter', coalesce(j->'questions', '[]'::jsonb),
         jsonb_build_array(jsonb_build_object('at', now(), 'who', 'agent',
           'text', 'found and scored (' || coalesce(j->>'fit_score', '?') || ')'))
    from jsonb_array_elements(p_jobs) j
   where coalesce(j->>'url', '') ~* '^https?://'
  on conflict (user_id, url) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.agent_get_profile(text)      from public;
revoke all on function public.agent_add_jobs(text, jsonb)  from public;
grant execute on function public.agent_get_profile(text)     to anon, authenticated;
grant execute on function public.agent_add_jobs(text, jsonb) to anon, authenticated;
