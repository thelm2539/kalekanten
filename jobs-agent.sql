-- Agent access for the job dashboard. Run AFTER jobs-schema.sql. Safe to run more than once.
-- Run in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- How it works
--   jobs.html (profile tab → "agent access") makes a random token, shows it to you once,
--   and stores only its SHA-256 hash here. The agents on your Mac send the token to the
--   functions below. They can only act for that one user, and only do this:
--     agent_get_profile  read the profile + which adverts are already known
--     agent_add_jobs     add new proposals (status 'proposed')
--     agent_list_jobs    read jobs that are proposed / approved / preparing / ready
--     agent_update_job   narrow updates: how-to-apply info; questions on proposals (your answers are kept);
--                        approved → preparing → ready with the application packet; ready → submitted
--   No service_role key is needed anywhere. Make a new token in the page to revoke the old one.

-- how-to-apply snapshot, written by the sourcing agent after it reads the real application page:
-- {method, apply_url, needs_account, minutes, checked: 'form'|'advert'|'not_seen', checked_at, steps:[text], fields:[{label, required, type}], notes}
alter table public.jobs add column if not exists apply_info jsonb not null default '{}'::jsonb;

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
                           cover_letter, questions, apply_info, events)
  select uid, 'proposed', j->>'source', j->>'url', j->>'title', j->>'company', j->>'location', j->>'remote', j->>'salary',
         nullif(j->>'posted_on','')::date, nullif(j->>'deadline','')::date, j->>'description',
         nullif(j->>'fit_score','')::int,
         coalesce(j->'fit_reasons', '[]'::jsonb), coalesce(j->'cv_changes', '[]'::jsonb),
         j->>'cover_letter', coalesce(j->'questions', '[]'::jsonb), coalesce(j->'apply_info', '{}'::jsonb),
         jsonb_build_array(jsonb_build_object('at', now(), 'who', 'agent',
           'text', 'found and scored (' || coalesce(j->>'fit_score', '?') || ')'))
    from jsonb_array_elements(p_jobs) j
   where coalesce(j->>'url', '') ~* '^https?://'
  on conflict (user_id, url) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3. read jobs in the stages agents work on
create or replace function public.agent_list_jobs(p_token text, p_status text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  if not (p_status <@ array['proposed','approved','preparing','ready']) then
    raise exception 'agents may only list proposed, approved, preparing or ready jobs';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'status', status, 'url', url, 'title', title, 'company', company, 'location', location,
      'description', description, 'cv_changes', cv_changes, 'cover_letter', cover_letter,
      'questions', questions, 'apply_info', apply_info, 'packet', packet, 'decided_at', decided_at)
      order by decided_at nulls last, created_at)
    from public.jobs where user_id = uid and status = any (p_status)), '[]'::jsonb);
end $$;

-- 4. narrow updates. p_patch keys allowed: apply_info, questions, status, packet, event (text added to history)
create or replace function public.agent_update_job(p_token text, p_id uuid, p_patch jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token); cur text; nxt text := p_patch->>'status';
begin
  select status into cur from public.jobs where id = p_id and user_id = uid for update;
  if cur is null then raise exception 'job not found'; end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('apply_info','questions','status','packet','event')) then
    raise exception 'allowed keys: apply_info, questions, status, packet, event';
  end if;
  if p_patch ? 'apply_info' and cur not in ('proposed','approved','preparing','ready') then
    raise exception 'apply_info can only change before submission'; end if;
  if p_patch ? 'questions' and cur <> 'proposed' then
    raise exception 'questions can only change while the job is a proposal'; end if;
  if p_patch ? 'packet' and cur not in ('approved','preparing') then
    raise exception 'packet can only be written while approved or preparing'; end if;
  if nxt is not null and not ((cur in ('approved','preparing') and nxt in ('preparing','ready'))
                              or (cur = 'ready' and nxt = 'submitted')) then
    raise exception 'agents cannot move a job from % to %', cur, nxt; end if;

  update public.jobs t set
    apply_info   = coalesce(p_patch->'apply_info', t.apply_info) ||
                   case when p_patch ? 'apply_info' then jsonb_build_object('checked_at', now()) else '{}'::jsonb end,
    -- new question list, but any answer you already typed is kept (matched on id), and answered
    -- questions the agent left out are kept too
    questions    = case when p_patch ? 'questions' then
                     coalesce((select jsonb_agg(case when coalesce(o->>'answer','') <> '' then n || jsonb_build_object('answer', o->>'answer') else n end)
                                 from jsonb_array_elements(p_patch->'questions') n
                                 left join lateral (select o from jsonb_array_elements(t.questions) o where o->>'id' = n->>'id' limit 1) x on true), '[]'::jsonb)
                     || coalesce((select jsonb_agg(o) from jsonb_array_elements(t.questions) o
                                   where coalesce(o->>'answer','') <> ''
                                     and not exists (select 1 from jsonb_array_elements(p_patch->'questions') n where n->>'id' = o->>'id')), '[]'::jsonb)
                   else t.questions end,
    packet       = coalesce(p_patch->'packet', t.packet),
    status       = coalesce(nxt, t.status),
    submitted_at = case when nxt = 'submitted' then now() else t.submitted_at end,
    events       = t.events || case
                     when p_patch ? 'event' then jsonb_build_array(jsonb_build_object('at', now(), 'who', 'agent', 'text', p_patch->>'event'))
                     when nxt is not null then jsonb_build_array(jsonb_build_object('at', now(), 'who', 'agent', 'text', 'status → ' || nxt))
                     else '[]'::jsonb end
  where t.id = p_id;
  return coalesce(nxt, cur);
end $$;

-- 5. "prepare applications now" button: the page sets apply_requested_at; the watcher on the
--    Mac polls for it, runs the apply agent, and reports progress into apply_run
--    ({state: 'running'|'done'|'failed', started_at, finished_at, summary}).
alter table public.job_profile add column if not exists apply_requested_at timestamptz;
alter table public.job_profile add column if not exists apply_run jsonb not null default '{}'::jsonb;

create or replace function public.agent_apply_poll(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  return coalesce((select jsonb_build_object('requested_at', apply_requested_at, 'run', apply_run)
                     from public.job_profile where user_id = uid), '{}'::jsonb);
end $$;

create or replace function public.agent_apply_report(p_token text, p_run jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  if jsonb_typeof(p_run) <> 'object' then raise exception 'p_run must be an object'; end if;
  update public.job_profile set apply_run = p_run where user_id = uid;
end $$;

revoke all on function public.agent_apply_poll(text)          from public;
revoke all on function public.agent_apply_report(text, jsonb) from public;
grant execute on function public.agent_apply_poll(text)          to anon, authenticated;
grant execute on function public.agent_apply_report(text, jsonb) to anon, authenticated;

-- 6. "search for jobs now" button: same pattern as 5, for the sourcing agent.
--    The page sets search_requested_at; the watcher runs agents/sourcing.md and reports into search_run.
alter table public.job_profile add column if not exists search_requested_at timestamptz;
alter table public.job_profile add column if not exists search_run jsonb not null default '{}'::jsonb;

create or replace function public.agent_search_poll(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  return coalesce((select jsonb_build_object('requested_at', search_requested_at, 'run', search_run)
                     from public.job_profile where user_id = uid), '{}'::jsonb);
end $$;

create or replace function public.agent_search_report(p_token text, p_run jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.job_agent_user(p_token);
begin
  if jsonb_typeof(p_run) <> 'object' then raise exception 'p_run must be an object'; end if;
  update public.job_profile set search_run = p_run where user_id = uid;
end $$;

revoke all on function public.agent_search_poll(text)          from public;
revoke all on function public.agent_search_report(text, jsonb) from public;
grant execute on function public.agent_search_poll(text)          to anon, authenticated;
grant execute on function public.agent_search_report(text, jsonb) to anon, authenticated;

revoke all on function public.agent_get_profile(text)             from public;
revoke all on function public.agent_add_jobs(text, jsonb)         from public;
revoke all on function public.agent_list_jobs(text, text[])       from public;
revoke all on function public.agent_update_job(text, uuid, jsonb) from public;
grant execute on function public.agent_get_profile(text)             to anon, authenticated;
grant execute on function public.agent_add_jobs(text, jsonb)         to anon, authenticated;
grant execute on function public.agent_list_jobs(text, text[])       to anon, authenticated;
grant execute on function public.agent_update_job(text, uuid, jsonb) to anon, authenticated;
