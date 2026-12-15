-- IndustryBridge · T2.4 (#26), Kai Li's part: the offers table and the make_offer floor check (PLAN 8.7.1, M30).
-- Personal agents negotiate for their owners: a solver's agent offers, the company's procurement agent counters
-- (up to 3 rounds). Rules enforced here, on the server:
--   * The floor price is stored only in offer_floors. Only its owner can read it; make_offer compares against it and
--     answers "below_floor" without ever returning the number, so it never reaches a prompt the other side sees.
--   * A solver offer under the owner's floor is refused. A client counter under the solver's floor is refused for them
--     (the demo moment: "one agent refuses a counter because it is under its owner's floor").
--   * Nothing binds without a human: respond_offer(..., 'accept') needs a logged-in person on the other side.
--     Agents (service role) may offer, decline and withdraw, never accept.
-- Safe to run again.

-- ======================================================================
-- the owner's lowest price (written by the "My agent" settings card through set_my_floor)
-- ======================================================================
create table if not exists public.offer_floors (
  owner_id    uuid primary key references public.profiles (id) on delete cascade,
  floor_rm    numeric(14, 2) not null check (floor_rm > 0),
  updated_at  timestamptz not null default now()
);
alter table public.offer_floors enable row level security;
drop policy if exists offer_floors_own on public.offer_floors;
create policy offer_floors_own on public.offer_floors for select to authenticated using (owner_id = auth.uid());
revoke all on public.offer_floors from anon, authenticated;
grant select on public.offer_floors to authenticated;

-- ======================================================================
-- every offer and counter, one thread per candidate (solver) on a challenge
-- ======================================================================
create table if not exists public.offers (
  id            uuid primary key default gen_random_uuid(),
  challenge_id  uuid not null references public.challenges (id) on delete cascade,
  candidate_id  uuid not null references public.candidates (id) on delete cascade,
  round         int not null check (round between 1 and 4),
  side          text not null check (side in ('solver', 'client')),
  price_rm      numeric(14, 2) not null check (price_rm > 0),
  weeks         int check (weeks > 0),
  terms         text,
  note          text,
  agent         text,                                   -- agent name when an agent made it, null when a person did
  status        text not null default 'open' check (status in ('open', 'countered', 'refused', 'accepted', 'declined', 'withdrawn')),
  refusal       text check (refusal in ('below_floor')),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  is_demo       boolean not null default false
);
create index if not exists offers_thread on public.offers (candidate_id, created_at);
create index if not exists offers_challenge on public.offers (challenge_id);

-- the client side sees the thread, except a solver offer refused for being under the floor (it would hint at the floor);
-- the solver side sees its whole thread. Writes go only through the functions below.
alter table public.offers enable row level security;
drop policy if exists offers_read on public.offers;
create policy offers_read on public.offers for select to authenticated using (
  public.is_candidate(candidate_id)
  or (public.owns_challenge(challenge_id) and not (side = 'solver' and status = 'refused')));
revoke all on public.offers from anon, authenticated;
grant select on public.offers to authenticated;

-- ======================================================================
-- helpers (server side only)
-- ======================================================================
-- the caller is the server (an agent in an Edge Function with the service-role key)
create or replace function public.offer_by_server() returns boolean
language sql stable as $$
  select coalesce(current_setting('role', true), '') = 'service_role'
      or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
$$;

-- the profile that claimed this candidate's expert or partner record (whose floor applies)
create or replace function public.offer_solver_owner(k uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(e.claimed_by, p.claimed_by)
  from public.candidates c
  left join public.experts e on e.id = c.expert_id
  left join public.partners p on p.id = c.partner_id
  where c.id = k
$$;

-- ======================================================================
-- set_my_floor: the owner sets or clears their lowest price
-- ======================================================================
create or replace function public.set_my_floor(p_floor_rm numeric) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in to set your lowest price.' using errcode = 'P0001'; end if;
  if p_floor_rm is null then
    delete from public.offer_floors where owner_id = auth.uid();
  elsif p_floor_rm <= 0 then
    raise exception 'The lowest price must be above zero.' using errcode = 'P0001';
  else
    insert into public.offer_floors (owner_id, floor_rm) values (auth.uid(), p_floor_rm)
    on conflict (owner_id) do update set floor_rm = excluded.floor_rm, updated_at = now();
  end if;
  return true;
end $$;

-- ======================================================================
-- make_offer: an offer (solver) or a counter (client) in one candidate's thread
--   p_side: 'solver' or 'client'. A logged-in person may only use their own side; the server (agents) may use either.
--   Returns {ok, offer_id, round, status, reason}. reason is 'below_floor' when refused; the floor is never returned.
-- ======================================================================
create or replace function public.make_offer(
  p_candidate uuid, p_side text, p_price_rm numeric,
  p_terms text default null, p_note text default null, p_weeks int default null, p_agent text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  srv      boolean := public.offer_by_server();
  k        public.candidates;
  ch       public.challenges;
  v_owner  uuid;
  v_floor  numeric;
  n_client int;
  n_solver int;
  rnd      int;
  st       text := 'open';
  why      text;
  new_id   uuid;
begin
  if p_side is null or p_side not in ('solver', 'client') then
    raise exception 'side must be solver or client.' using errcode = 'P0001'; end if;
  if p_price_rm is null or p_price_rm <= 0 then
    raise exception 'The price must be above zero.' using errcode = 'P0001'; end if;
  select * into k from public.candidates where id = p_candidate;
  if not found then raise exception 'No such candidate.' using errcode = 'P0001'; end if;
  select * into ch from public.challenges where id = k.challenge_id;

  if not srv then
    if auth.uid() is null then raise exception 'Log in to make an offer.' using errcode = 'P0001'; end if;
    if p_side = 'solver' and not public.is_candidate(k.id) then
      raise exception 'Only the invited solver can offer here.' using errcode = 'P0001'; end if;
    if p_side = 'client' and not public.owns_challenge(ch.id) then
      raise exception 'Only the client can counter here.' using errcode = 'P0001'; end if;
  end if;

  if ch.status not in ('invited', 'receiving', 'comparing', 'selecting', 'negotiating') then
    raise exception 'This challenge is not open for offers (%).', ch.status using errcode = 'P0001'; end if;
  v_owner := public.offer_solver_owner(k.id);
  if v_owner is null then
    raise exception 'This solver has not claimed their profile, so no agent can offer for them.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.offers where candidate_id = k.id and status = 'accepted') then
    raise exception 'An offer in this thread was already accepted.' using errcode = 'P0001'; end if;

  -- rounds: the solver opens, the client counters up to 3 times, the solver answers each counter
  select count(*) filter (where side = 'client' and status <> 'refused'), count(*) filter (where side = 'solver' and status <> 'refused')
    into n_client, n_solver from public.offers where candidate_id = k.id;
  if p_side = 'client' then
    if n_solver = 0 then raise exception 'The solver has not made an offer yet.' using errcode = 'P0001'; end if;
    if n_client >= 3 then raise exception 'The client may counter at most 3 times.' using errcode = 'P0001'; end if;
    rnd := n_client + 1;
  else
    -- the opening offer is round 1; the answer to counter n is round n + 1 (a second offer in a round replaces the first)
    rnd := n_client + 1;
  end if;

  select floor_rm into v_floor from public.offer_floors where owner_id = v_owner;
  if v_floor is not null and p_price_rm < v_floor then
    st := 'refused'; why := 'below_floor';
  end if;

  if st = 'open' then
    -- a new live offer replaces the open ones in this thread
    update public.offers set status = 'countered', decided_at = now()
      where candidate_id = k.id and status = 'open';
  end if;

  insert into public.offers (challenge_id, candidate_id, round, side, price_rm, weeks, terms, note, agent, status, refusal,
                             created_by, decided_at, is_demo)
  values (ch.id, k.id, rnd, p_side, p_price_rm, p_weeks, left(p_terms, 2000), left(p_note, 2000), left(p_agent, 80), st, why,
          auth.uid(), case when st = 'refused' then now() end, ch.is_demo)
  returning id into new_id;

  if st = 'open' and ch.status <> 'negotiating' and p_side = 'client' then
    update public.challenges set status = 'negotiating' where id = ch.id;
  end if;

  return jsonb_build_object('ok', st = 'open', 'offer_id', new_id, 'round', rnd, 'status', st, 'reason', why);
end $$;

-- ======================================================================
-- respond_offer: 'accept' (a logged-in person on the other side only), 'decline' (other side), 'withdraw' (own side)
-- ======================================================================
create or replace function public.respond_offer(p_offer uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  srv  boolean := public.offer_by_server();
  o    public.offers;
  mine text;   -- the side the caller is on, null for the server
begin
  if p_action is null or p_action not in ('accept', 'decline', 'withdraw') then
    raise exception 'action must be accept, decline or withdraw.' using errcode = 'P0001'; end if;
  select * into o from public.offers where id = p_offer for update;
  if not found then raise exception 'No such offer.' using errcode = 'P0001'; end if;

  if not srv then
    if auth.uid() is null then raise exception 'Log in to answer an offer.' using errcode = 'P0001'; end if;
    mine := case when public.is_candidate(o.candidate_id) then 'solver'
                 when public.owns_challenge(o.challenge_id) then 'client' end;
    if mine is null then raise exception 'This offer is not yours to answer.' using errcode = 'P0001'; end if;
  end if;

  if p_action = 'accept' then
    if srv or auth.uid() is null then
      raise exception 'Only a person can accept an offer; agents cannot.' using errcode = 'P0001'; end if;
    if mine = o.side then raise exception 'You cannot accept your own offer.' using errcode = 'P0001'; end if;
  elsif p_action = 'decline' then
    if mine is not null and mine = o.side then raise exception 'You cannot decline your own offer.' using errcode = 'P0001'; end if;
  else
    if mine is not null and mine <> o.side then raise exception 'You can only withdraw your own offer.' using errcode = 'P0001'; end if;
  end if;

  if o.status <> 'open' then raise exception 'This offer is no longer open (%).', o.status using errcode = 'P0001'; end if;

  update public.offers
    set status = case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'withdrawn' end,
        decided_by = auth.uid(), decided_at = now()
    where id = o.id;
  return jsonb_build_object('ok', true, 'offer_id', o.id,
    'status', case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'withdrawn' end);
end $$;

-- ======================================================================
-- MCP get_offers now reads the offers table (RLS applies); old bid-room counters stay listed with source 'counter'
-- ======================================================================
create or replace function public.mcp_get_offers(p_challenge text default null) returns jsonb
language plpgsql stable set search_path = public as $$
begin
  perform public.mcp_need_login();
  return (
    select coalesce(jsonb_agg(x order by x ->> 'challenge', x ->> 'at'), '[]'::jsonb) from (
      select jsonb_build_object(
          'source', 'offer', 'offer_id', o.id, 'candidate_id', o.candidate_id, 'challenge', l ->> 'code', 'title', l ->> 'title',
          'round', o.round, 'side', o.side, 'price', o.price_rm, 'weeks', o.weeks, 'terms', o.terms, 'note', o.note,
          'by_agent', o.agent is not null, 'status', o.status, 'reason', o.refusal, 'at', o.created_at) as x
      from public.offers o cross join lateral public.mcp_challenge_label(o.challenge_id) l
      where p_challenge is null or o.challenge_id = public.mcp_challenge_id(p_challenge)
      union all
      select jsonb_build_object(
          'source', 'counter', 'proposal_id', p.id, 'challenge', l ->> 'code', 'title', l ->> 'title', 'bid_round', p.bid_round,
          'bid_price', p.cost_rm, 'counter_price', p.counter_price, 'counter_terms', p.counter_terms,
          'counter_note', p.counter_note, 'counter_status', p.counter_status, 'proposal_status', p.status, 'at', p.submitted_at)
      from public.proposals p cross join lateral public.mcp_challenge_label(p.challenge_id) l
      where (p.counter_price is not null or p.counter_terms is not null)
        and (p_challenge is null or p.challenge_id = public.mcp_challenge_id(p_challenge))) s);
end $$;

-- ======================================================================
-- who may call
-- ======================================================================
revoke all on function public.offer_by_server() from public;
revoke all on function public.offer_solver_owner(uuid) from public, anon, authenticated;
grant execute on function public.offer_by_server() to authenticated, service_role;
grant execute on function public.offer_solver_owner(uuid) to service_role;
revoke all on function public.set_my_floor(numeric) from public, anon;
grant execute on function public.set_my_floor(numeric) to authenticated;
revoke all on function public.make_offer(uuid, text, numeric, text, text, int, text) from public, anon;
grant execute on function public.make_offer(uuid, text, numeric, text, text, int, text) to authenticated, service_role;
revoke all on function public.respond_offer(uuid, text) from public, anon;
grant execute on function public.respond_offer(uuid, text) to authenticated, service_role;
revoke all on function public.mcp_get_offers(text) from public;
grant execute on function public.mcp_get_offers(text) to anon, authenticated, service_role;
