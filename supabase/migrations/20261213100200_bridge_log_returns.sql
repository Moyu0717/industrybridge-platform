-- IndustryBridge · bridge_log returns true instead of void (T2.2, #24).
-- Why: the Bridge Match agents call it over PostgREST (db.rpc in _shared/db.ts reads the reply as JSON). A void
-- function answers 204 with an empty body, so every agent log line threw "Unexpected end of JSON input" right after
-- the row was written, and the job failed (the demo challenge stayed in "inviting"). The SQL callers use PERFORM,
-- so they do not change. Safe to run again.

drop function if exists public.bridge_log(uuid, text, text);
create function public.bridge_log(p_ch uuid, p_agent text, p_note text) returns boolean
language sql security definer set search_path = public as $$
  insert into public.agent_runs (challenge_id, agent, status, note, finished_at) values (p_ch, p_agent, 'done', left(p_note, 300), now())
  returning true
$$;

revoke all on function public.bridge_log(uuid, text, text) from public, anon, authenticated;
grant execute on function public.bridge_log(uuid, text, text) to service_role;
