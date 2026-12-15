// IndustryBridge registered site actions (T2.1, #23, PLAN.md 8.6). Agents only PROPOSE these; the runtime shows the
// visitor the destination and arguments, and nothing runs until they confirm. Each action calls a Supabase RPC or table
// with the visitor's own login, so Row Level Security and the RPC's own checks decide again whether it is allowed.
// No action runs for a visitor who is not logged in.

const SUPABASE = "https://iobdfmahakcpimtktvbv.supabase.co";
const PUBLISHABLE = "sb_publishable_LTsjlR8bK_M3-Sp3PhnZdA_ymeDNm5i";
const SESSION_KEY = "sb-iobdfmahakcpimtktvbv-auth-token";
const UUID = "^[0-9a-fA-F-]{36}$";

/** The logged-in user's session from supabase-js storage, or null. */
export function currentSession(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage?.getItem(SESSION_KEY) || "null");
    if (!s?.access_token || !s?.user?.id) return null;
    if (s.expires_at && s.expires_at * 1000 < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

function needLogin() {
  const e = new Error("Not sent: log in to IndustryBridge first, then ask again.");
  e.notSent = true;
  return e;
}

async function call(path, body, { signal, prefer } = {}) {
  const s = currentSession();
  if (!s) throw needLogin();
  const res = await fetch(`${SUPABASE}/rest/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE,
      authorization: `Bearer ${s.access_token}`,
      "content-type": "application/json",
      ...(prefer ? { prefer } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`Refused by IndustryBridge: ${data?.message || res.status}`);
  return data;
}

const id = (description) => ({ type: "string", minLength: 36, maxLength: 36, description, "x-pattern": UUID });

export const ACTIONS = [
  {
    name: "create_challenge_draft",
    description: "Save a new challenge as a draft owned by you (company account). Nothing is sent to anyone.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string", minLength: 3, maxLength: 120 },
        problem_text: { type: "string", minLength: 20, maxLength: 4000 },
        budget_band: { type: "string", maxLength: 40, description: "e.g. RM 10k-30k" },
        deadline: { type: "string", format: "date" },
        confidentiality: { type: "string", enum: ["invited", "public"], default: "invited" },
      },
      required: ["title", "problem_text"],
    },
    async execute(args, { signal }) {
      const s = currentSession();
      if (!s) throw needLogin();
      const rows = await call("challenges?select=id,code,status", {
        ...args, owner_id: s.user.id, status: "draft", confidentiality: args.confidentiality || "invited",
      }, { signal, prefer: "return=representation" });
      return { challenge_id: rows[0].id, code: rows[0].code ?? null, status: rows[0].status };
    },
  },
  {
    name: "start_challenge_brief",
    description: "Ask the IndustryBridge scoper agent to write the brief for your draft challenge (runs on the server).",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, properties: { challenge_id: id("Your challenge's id") }, required: ["challenge_id"] },
    async execute({ challenge_id }, { signal }) {
      await call("rpc/challenge_brief", { p_ch: challenge_id }, { signal });
      return { challenge_id, status: "briefing" };
    },
  },
  {
    name: "find_candidates",
    description: "Ask the matchmaker agent to build the shortlist for your briefed challenge (runs on the server).",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, properties: { challenge_id: id("Your challenge's id") }, required: ["challenge_id"] },
    async execute({ challenge_id }, { signal }) {
      await call("rpc/challenge_scout", { p_ch: challenge_id }, { signal });
      return { challenge_id, status: "scouting" };
    },
  },
  {
    name: "invite_candidates",
    description: "Invite the chosen shortlisted experts or companies to bid. This sends them emails and cannot be undone.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        challenge_id: id("Your challenge's id"),
        track: { type: "string", enum: ["research", "partner"] },
        candidate_ids: { type: "array", minItems: 1, maxItems: 6, items: id("A shortlisted candidate's id") },
      },
      required: ["challenge_id", "track", "candidate_ids"],
    },
    async execute({ challenge_id, track, candidate_ids }, { signal }) {
      const n = await call("rpc/challenge_invite", { p_ch: challenge_id, p_track: track, p_candidates: candidate_ids }, { signal });
      return { challenge_id, invited: n ?? candidate_ids.length };
    },
  },
  {
    name: "register_for_program",
    description: "Register yourself (student account) for a program, as a team of one you can grow later.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, properties: { program_id: id("The program's id") }, required: ["program_id"] },
    async execute({ program_id }, { signal }) {
      const team = await call("rpc/register_solo", { p_program: program_id }, { signal });
      return { program_id, team_id: team };
    },
  },
  {
    name: "join_team_forming",
    description: "Let the Meetup Hall team builder include you when it proposes teams for this program. You can leave any time.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, properties: { program_id: id("The program's id") }, required: ["program_id"] },
    async execute({ program_id }, { signal }) {
      await call("rpc/hall_join", { p_program: program_id }, { signal });
      return { program_id, joined: true };
    },
  },
];

export async function registerActions(actions) {
  for (const a of ACTIONS) {
    // The runtime's schema checker rejects unknown keywords; the pattern is informational ("x-" prefix).
    actions.register({ ...a, availability: "local-only", timeoutMs: 30000 });
  }
}
