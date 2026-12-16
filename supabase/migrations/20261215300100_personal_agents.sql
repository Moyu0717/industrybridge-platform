-- IndustryBridge · T2.4 (#26), celine's part: personal agents and the procurement agent (PLAN 8.7.1, M30).
-- Builds on Kai Li's offers table + make_offer floor check (20261215100100_offers.sql).
--   * agent_settings: the owner's "My agent" card (handle, topics, availability, auto answers, pause). A person has a
--     personal agent only after saving this card (opt-in). The floor stays in offer_floors (Kai Li), never here.
--   * public_agent(handle): the public card the personal agent network is built from (no email, no floor).
--   * procurement_limits: the company's private target and ceiling for its procurement agent (only the owner reads it).
--   * start_negotiation(challenge): the company asks its procurement agent to negotiate with the shortlisted solvers'
--     personal agents (job offers.negotiate). Agents offer and counter; only a person can accept (respond_offer).
-- Safe to run again.

create table if not exists public.agent_settings (
  owner_id      uuid primary key references public.profiles (id) on delete cascade,
  handle        text not null unique check (handle ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  topics        text[] not null default '{}',             -- empty = any topic
  availability  text,                                     -- e.g. "from March, 1 day a week"
  auto_answer   boolean not null default false,           -- may answer questions about the owner's public work alone
  paused        boolean not null default false,
  updated_at    timestamptz not null default now(),
  is_demo       boolean not null default false
);
alter table public.agent_settings enable row level security;
drop policy if exists agent_settings_own on public.agent_settings;
create policy agent_settings_own on public.agent_settings for select to authenticated using (owner_id = auth.uid());
revoke all on public.agent_settings from anon, authenticated;
grant select on public.agent_settings to authenticated;

create table if not exists public.procurement_limits (
  challenge_id  uuid primary key references public.challenges (id) on delete cascade,
  target_rm     numeric(14, 2) check (target_rm > 0),
  max_rm        numeric(14, 2) check (max_rm > 0),
  set_by        uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now(),
  constraint procurement_limits_order check (max_rm is null or target_rm is null or max_rm >= target_rm)
);
alter table public.procurement_limits enable row level security;
drop policy if exists procurement_limits_own on public.procurement_limits;
create policy procurement_limits_own on public.procurement_limits for select to authenticated
  using (public.owns_challenge(challenge_id));
revoke all on public.procurement_limits from anon, authenticated;
grant select on public.procurement_limits to authenticated;

-- ---------- the "My agent" card ----------
create or replace function public.save_my_agent(
  p_handle text, p_topics text[] default '{}', p_availability text default null,
  p_auto_answer boolean default false, p_paused boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_handle text := lower(trim(p_handle)); r public.agent_settings;
begin
  if auth.uid() is null then raise exception 'Log in to set up your agent.' using errcode = 'P0001'; end if;
  if v_handle is null or v_handle !~ '^[a-z0-9][a-z0-9-]{2,39}$' then
    raise exception 'The handle needs 3-40 lowercase letters, digits or dashes.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.agent_settings where handle = v_handle and owner_id <> auth.uid()) then
    raise exception 'That handle is taken.' using errcode = 'P0001'; end if;
  insert into public.agent_settings (owner_id, handle, topics, availability, auto_answer, paused, is_demo)
  values (auth.uid(), v_handle, coalesce(p_topics, '{}'), left(p_availability, 200), coalesce(p_auto_answer, false),
          coalesce(p_paused, false), coalesce((select is_demo from public.profiles where id = auth.uid()), false))
  on conflict (owner_id) do update set handle = excluded.handle, topics = excluded.topics, availability = excluded.availability,
    auto_answer = excluded.auto_answer, paused = excluded.paused, updated_at = now()
  returning * into r;
  return jsonb_build_object('handle', r.handle, 'topics', r.topics, 'availability', r.availability,
    'auto_answer', r.auto_answer, 'paused', r.paused);
end $$;

-- ---------- the public card a personal agent network is built from (anyone may read it) ----------
create or replace function public.public_agent(p_handle text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'handle', s.handle, 'name', coalesce(e.name, pa.company, pr.full_name, s.handle),
    'kind', case when e.id is not null then 'expert' when pa.id is not null then 'partner' else 'person' end,
    'title', coalesce(e.title, pr.title), 'organisation', coalesce(e.university, pr.university),
    'fields', case when e.id is not null then to_jsonb(e.fields) when pa.id is not null then to_jsonb(array[pa.services])
                   else to_jsonb(pr.skills) end,
    'topics', to_jsonb(s.topics), 'availability', s.availability, 'auto_answer', s.auto_answer, 'paused', s.paused,
    'is_demo', s.is_demo)
  from public.agent_settings s
  join public.profiles pr on pr.id = s.owner_id
  left join lateral (select * from public.experts x where x.claimed_by = s.owner_id and not x.hidden limit 1) e on true
  left join lateral (select * from public.partners y where y.claimed_by = s.owner_id and not y.hidden limit 1) pa on true
  where s.handle = lower(trim(p_handle))
$$;

-- ---------- the company asks its procurement agent to negotiate ----------
create or replace function public.start_negotiation(p_ch uuid, p_target_rm numeric default null, p_max_rm numeric default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare ch public.challenges; v_job uuid;
begin
  if auth.uid() is null or not public.owns_challenge(p_ch) then
    raise exception 'Only the client can start a negotiation.' using errcode = 'P0001'; end if;
  select * into ch from public.challenges where id = p_ch;
  if ch.status not in ('invited', 'receiving', 'comparing', 'selecting', 'negotiating') then
    raise exception 'This challenge is not open for offers (%).', ch.status using errcode = 'P0001'; end if;
  if p_target_rm is not null and p_target_rm <= 0 or p_max_rm is not null and p_max_rm <= 0
     or p_target_rm is not null and p_max_rm is not null and p_max_rm < p_target_rm then
    raise exception 'Give a target and a ceiling above zero, ceiling at least the target.' using errcode = 'P0001'; end if;
  if p_target_rm is not null or p_max_rm is not null then
    insert into public.procurement_limits (challenge_id, target_rm, max_rm, set_by) values (p_ch, p_target_rm, p_max_rm, auth.uid())
    on conflict (challenge_id) do update set target_rm = excluded.target_rm, max_rm = excluded.max_rm, set_by = excluded.set_by, updated_at = now();
  end if;
  select id into v_job from public.jobs
   where kind = 'offers.negotiate' and status in ('queued', 'running') and payload ->> 'challenge_id' = p_ch::text;
  if v_job is not null then return v_job; end if;
  insert into public.jobs (kind, payload) values ('offers.negotiate', jsonb_build_object('challenge_id', p_ch, 'is_demo', ch.is_demo))
  returning id into v_job;
  return v_job;
end $$;

revoke all on function public.save_my_agent(text, text[], text, boolean, boolean) from public, anon;
grant execute on function public.save_my_agent(text, text[], text, boolean, boolean) to authenticated;
revoke all on function public.public_agent(text) from public;
grant execute on function public.public_agent(text) to anon, authenticated, service_role;
revoke all on function public.start_negotiation(uuid, numeric, numeric) from public, anon;
grant execute on function public.start_negotiation(uuid, numeric, numeric) to authenticated;
