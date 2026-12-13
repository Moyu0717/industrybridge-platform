-- IndustryBridge · T1.11 (#20): Meetup Hall team forming, the agent side (PLAN.md 8.7.2, M31 part 1). Safe to run more than once.
--
--   student: hall_join(program)        consent: "my agent may use my profile to find me a team" (registered alone first)
--   anyone in the pool / organiser: request_team_building(program)  -> job hall.teams (team_builder agent)
--   team_builder: balanced teams by code (roles, "looking for", sizes) + one model call for names and "why this team" cards
--   each member: answer_team(proposal, accept|decline); when every member accepts, the solo teams merge into one real
--   team (and a room); one decline frees everyone in that proposal to be matched again. No team forms without all yeses.

create table if not exists public.hall_consents (
  program_id    uuid not null references public.programs (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  consented_at  timestamptz not null default now(),
  is_demo       boolean not null default false,
  primary key (program_id, user_id)
);

create table if not exists public.team_proposals (
  id          uuid primary key default gen_random_uuid(),
  program_id  uuid not null references public.programs (id) on delete cascade,
  batch       uuid not null,                         -- one team_builder run
  name        text not null,
  why         text,                                  -- the "why this team" card
  members     uuid[] not null,
  roles       jsonb not null default '{}',           -- user id -> role label
  score       int,
  status      text not null default 'proposed' check (status in ('proposed', 'formed', 'declined')),
  team_id     uuid references public.teams (id) on delete set null,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  is_demo     boolean not null default false
);
create index if not exists team_proposals_program_idx on public.team_proposals (program_id, created_at desc);

create table if not exists public.team_proposal_answers (
  proposal_id  uuid not null references public.team_proposals (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  answer       text not null check (answer in ('accepted', 'declined')),
  answered_at  timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

alter table public.hall_consents enable row level security;
alter table public.team_proposals enable row level security;
alter table public.team_proposal_answers enable row level security;

drop policy if exists hall_consents_read on public.hall_consents;
create policy hall_consents_read on public.hall_consents for select to authenticated
  using (user_id = auth.uid() or public.manages_program(program_id));
drop policy if exists team_proposals_read on public.team_proposals;
create policy team_proposals_read on public.team_proposals for select to authenticated
  using (auth.uid() = any (members) or public.manages_program(program_id));
drop policy if exists team_proposal_answers_read on public.team_proposal_answers;
create policy team_proposal_answers_read on public.team_proposal_answers for select to authenticated
  using (exists (select 1 from public.team_proposals p where p.id = proposal_id
                 and (auth.uid() = any (p.members) or public.manages_program(p.program_id))));

-- the caller's solo team in a program (registered alone), or null
create or replace function public.solo_team(p_program uuid, p_user uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select tm.team_id from public.team_members tm
  where tm.program_id = p_program and tm.user_id = p_user
    and (select count(*) from public.team_members o where o.team_id = tm.team_id) = 1
$$;
revoke all on function public.solo_team(uuid, uuid) from public, anon, authenticated;

create or replace function public.hall_join(p_program uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in first.'; end if;
  if public.solo_team(p_program, auth.uid()) is null then
    raise exception 'Register for this program on your own first; people already in a team are not matched.';
  end if;
  insert into public.hall_consents (program_id, user_id, is_demo)
  values (p_program, auth.uid(), coalesce((select is_demo from public.programs where id = p_program), false))
  on conflict do nothing;
end $$;

create or replace function public.hall_leave(p_program uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.hall_consents where program_id = p_program and user_id = auth.uid()
$$;

-- Organiser, or a student in the pool once 3+ are waiting. One queued run per program at a time.
create or replace function public.request_team_building(p_program uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from public.hall_consents c where c.program_id = p_program
    and public.solo_team(p_program, c.user_id) is not null;
  if not (public.manages_program(p_program) or exists (select 1 from public.hall_consents
          where program_id = p_program and user_id = auth.uid())) then
    raise exception 'Join the hall for this program first.';
  end if;
  if n < 3 then raise exception 'Not enough people in the hall yet (% waiting).', n; end if;
  if exists (select 1 from public.jobs where kind = 'hall.teams' and status in ('queued', 'running')
             and payload ->> 'program_id' = p_program::text) then return; end if;
  insert into public.jobs (kind, payload)
  values ('hall.teams', jsonb_build_object('program_id', p_program,
          'is_demo', coalesce((select is_demo from public.programs where id = p_program), false)));
end $$;

-- Accept or decline a proposed team. All yes: merge into the first member's solo team, rename it, open a room.
create or replace function public.answer_team(p_proposal uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.team_proposals;
  keep uuid;
  m uuid;
  old uuid;
  room uuid;
  leader uuid;
begin
  select * into p from public.team_proposals where id = p_proposal for update;
  if p.id is null or not (auth.uid() = any (p.members)) then raise exception 'team proposal not found'; end if;
  if p.status <> 'proposed' then raise exception 'This team proposal is already %.', p.status; end if;
  if p_answer not in ('accepted', 'declined') then raise exception 'Answer accepted or declined.'; end if;
  insert into public.team_proposal_answers (proposal_id, user_id, answer) values (p.id, auth.uid(), p_answer)
  on conflict (proposal_id, user_id) do update set answer = excluded.answer, answered_at = now();

  if p_answer = 'declined' then
    update public.team_proposals set status = 'declined', decided_at = now() where id = p.id;
    return jsonb_build_object('status', 'declined');
  end if;
  if (select count(*) from public.team_proposal_answers where proposal_id = p.id and answer = 'accepted') < cardinality(p.members) then
    return jsonb_build_object('status', 'proposed', 'waiting_for', cardinality(p.members) -
      (select count(*) from public.team_proposal_answers where proposal_id = p.id and answer = 'accepted'));
  end if;

  -- everyone said yes: every member must still be alone in the program
  leader := p.members[1];
  keep := public.solo_team(p.program_id, leader);
  foreach m in array p.members loop
    if public.solo_team(p.program_id, m) is null then
      update public.team_proposals set status = 'declined', decided_at = now() where id = p.id;
      return jsonb_build_object('status', 'declined', 'reason', 'a member joined another team meanwhile');
    end if;
  end loop;
  foreach m in array p.members[2:] loop
    old := public.solo_team(p.program_id, m);
    delete from public.team_members where team_id = old and user_id = m;
    delete from public.teams t where t.id = old and not exists (select 1 from public.team_members x where x.team_id = old);
    insert into public.team_members (team_id, program_id, user_id, role) values (keep, p.program_id, m, 'member');
  end loop;
  update public.teams set team_name = p.name, leader_id = leader where id = keep;
  update public.team_members set role = 'leader' where team_id = keep and user_id = leader;
  insert into public.rooms (program_id, host_id, description, status, team_id, is_demo)
  values (p.program_id, leader, p.why, 'closed', keep, p.is_demo) returning id into room;
  insert into public.room_members (room_id, user_id, role, state, direction, responded_at, is_demo)
  select room, u, case when u = leader then 'host' else 'member' end, 'accepted', 'invite', now(), p.is_demo from unnest(p.members) u;
  update public.team_proposals set status = 'formed', team_id = keep, decided_at = now() where id = p.id;
  delete from public.hall_consents where program_id = p.program_id and user_id = any (p.members);
  return jsonb_build_object('status', 'formed', 'team_id', keep, 'room_id', room);
end $$;

revoke all on function public.hall_join(uuid), public.hall_leave(uuid), public.request_team_building(uuid),
  public.answer_team(uuid, text) from public, anon;
grant execute on function public.hall_join(uuid), public.hall_leave(uuid), public.request_team_building(uuid),
  public.answer_team(uuid, text) to authenticated;
