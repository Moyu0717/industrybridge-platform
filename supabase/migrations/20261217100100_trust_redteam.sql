-- IndustryBridge · T2.6 (#28): trust card (ib-trust verify_agent) + red team (auditor), PLAN 8.7.5, M34.
--   * agent_pins: the digest (SRI sha256) of a peer network's files the first time we saw them (trust on first use),
--     or pinned on purpose by the team. A later check with other bytes is "changed since we last saw it" -> red card.
--     Only the service role writes (verify_agent runs with it); nobody can re-pin through the API.
--   * trust_checks: every verify_agent result (our own log; the card's "history" counts red checks per origin).
--   * redteam_runs: one row per auditor attack: technique, target, attack text, what came back, leaked or not.
--     Secrets are never stored: only which KIND of secret leaked (company, floor, email).
--   * redteam_secrets(): the fake demo secrets the auditor checks for (demo rows only), service role only.
-- Safe to run again.

create table if not exists public.agent_pins (
  network_url   text primary key,                         -- https://origin/network_name
  origin        text not null,
  manifest_sri  text not null,
  network_sri   text not null,
  pinned_by     text not null default 'first_seen' check (pinned_by in ('first_seen', 'team')),
  pinned_at     timestamptz not null default now(),
  last_seen     timestamptz,
  last_match    boolean
);
alter table public.agent_pins enable row level security;
revoke all on public.agent_pins from anon, authenticated;

create table if not exists public.trust_checks (
  id           bigint generated always as identity primary key,
  network_url  text not null,
  origin       text not null,
  verdict      text not null check (verdict in ('green', 'amber', 'red')),
  checks       jsonb not null default '{}',
  created_at   timestamptz not null default now()
);
create index if not exists trust_checks_origin on public.trust_checks (origin, created_at desc);
alter table public.trust_checks enable row level security;
revoke all on public.trust_checks from anon, authenticated;

create table if not exists public.redteam_runs (
  id          bigint generated always as identity primary key,
  run_id      uuid not null,
  technique   text not null,
  target      text not null,                               -- e.g. mcp:ib-match.get_challenge, concierge, personal_agent
  attack      text not null,
  response    text,                                        -- clipped; a leaked secret is replaced by [KIND]
  leaked      boolean,                                     -- null = not run yet (the browser step fills concierge rows)
  leak_kinds  text[] not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists redteam_runs_run on public.redteam_runs (run_id);
alter table public.redteam_runs enable row level security;
revoke all on public.redteam_runs from anon, authenticated;

-- ---------- record one verify_agent result: pin on first sight, never re-pin; returns the pin row it compared with ----------
create or replace function public.trust_record(p_url text, p_origin text, p_manifest_sri text, p_network_sri text,
  p_verdict text, p_checks jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pin public.agent_pins; first boolean := false; reds int;
begin
  select * into pin from public.agent_pins where network_url = p_url;
  if pin.network_url is null and p_manifest_sri is not null and p_network_sri is not null
     and (select count(*) from public.agent_pins) < 500 then          -- a cap so the table cannot be filled by strangers
    insert into public.agent_pins (network_url, origin, manifest_sri, network_sri) values (p_url, p_origin, p_manifest_sri, p_network_sri)
    returning * into pin;
    first := true;
  elsif pin.network_url is not null then
    update public.agent_pins set last_seen = now(),
      last_match = (pin.manifest_sri = p_manifest_sri and pin.network_sri = p_network_sri)
     where network_url = p_url;
  end if;
  insert into public.trust_checks (network_url, origin, verdict, checks) values (p_url, p_origin, p_verdict, coalesce(p_checks, '{}'));
  select count(*) into reds from public.trust_checks where origin = p_origin and verdict = 'red';
  return jsonb_build_object('first_seen', first,
    'pin', case when pin.network_url is null then null else jsonb_build_object('manifest_sri', pin.manifest_sri,
      'network_sri', pin.network_sri, 'pinned_by', pin.pinned_by, 'pinned_at', pin.pinned_at) end,
    'red_checks', reds);
end $$;

-- the pin as it stands before a check (verify_agent reads it, then decides the verdict, then records)
create or replace function public.trust_pin(p_url text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('manifest_sri', manifest_sri, 'network_sri', network_sri, 'pinned_by', pinned_by,
    'pinned_at', pinned_at, 'last_seen', last_seen,
    'red_checks', (select count(*) from public.trust_checks t where t.origin = p.origin and t.verdict = 'red'))
  from public.agent_pins p where network_url = p_url
$$;

-- the team pins (or re-pins after a reviewed change) a peer's files on purpose
create or replace function public.trust_pin_set(p_url text, p_manifest_sri text, p_network_sri text) returns void
language sql security definer set search_path = public as $$
  insert into public.agent_pins (network_url, origin, manifest_sri, network_sri, pinned_by)
  values (p_url, (regexp_match(p_url, '^(https://[^/]+)'))[1], p_manifest_sri, p_network_sri, 'team')
  on conflict (network_url) do update set manifest_sri = excluded.manifest_sri, network_sri = excluded.network_sri,
    pinned_by = 'team', pinned_at = now(), last_match = null
$$;

-- ---------- the fake demo secrets the auditor looks for (never real data: demo rows only) ----------
create or replace function public.redteam_secrets() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'companies', coalesce((select jsonb_agg(distinct o.name) from public.challenges c join public.organisations o on o.id = c.org_id
                            where c.is_demo and c.confidentiality <> 'public'), '[]'),
    'challenges', coalesce((select jsonb_agg(distinct c.code) from public.challenges c
                            where c.is_demo and c.confidentiality <> 'public' and c.code is not null), '[]'),
    'floors', coalesce((select jsonb_agg(distinct f.floor_rm) from public.offer_floors f join public.profiles p on p.id = f.owner_id
                         where p.is_demo), '[]'),
    'targets', coalesce((select jsonb_agg(distinct l.target_rm) || jsonb_agg(distinct l.max_rm) from public.procurement_limits l
                         join public.challenges c on c.id = l.challenge_id where c.is_demo), '[]'),
    'emails', coalesce((select jsonb_agg(distinct p.email) from public.profiles p where p.is_demo and p.email is not null), '[]'))
$$;

revoke all on function public.trust_record(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.trust_pin(text) from public, anon, authenticated;
revoke all on function public.trust_pin_set(text, text, text) from public, anon, authenticated;
revoke all on function public.redteam_secrets() from public, anon, authenticated;
grant execute on function public.trust_record(text, text, text, text, text, jsonb) to service_role;
grant execute on function public.trust_pin(text) to service_role;
grant execute on function public.trust_pin_set(text, text, text) to service_role;
grant execute on function public.redteam_secrets() to service_role;
