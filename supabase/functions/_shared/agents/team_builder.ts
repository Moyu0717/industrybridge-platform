// team_builder (T1.11, #20; PLAN.md 8.7.2): balanced teams for the students waiting in a program's Meetup Hall.
// The matching is code (roles from skills, "looking for", team sizes, no one left alone); one model call only names
// the teams and writes the "why this team" cards. Students consented (hall_consents) and must each accept
// (answer_team) before a team forms.
import type { AgentDef } from "./framework.ts";
import type { Schema } from "../llm/validate.ts";

/** Role -> words in skills / looking_for that point to it. First match wins for a skill. */
export const ROLES: Record<string, string[]> = {
  "ML / vision": ["ml", "machine learning", "pytorch", "tensorflow", "opencv", "yolo", "vision", "deep learning", "scikit", "llm", "nlp", "ai"],
  "Data": ["sql", "data", "time series", "anomaly", "pandas", "statistics", "analytics", "power bi", "tableau"],
  "Hardware / IoT": ["arduino", "esp32", "iot", "sensor", "solidworks", "camera", "lighting", "embedded", "raspberry", "pcb", "hardware", "plc"],
  "Web / app": ["react", "typescript", "javascript", "supabase", "web", "flutter", "node", "frontend", "backend", "app", "next.js"],
  "Design / UX": ["figma", "ux", "ui", "design", "user research", "prototype"],
  "Business / pitch": ["pitch", "business", "cost", "project management", "canva", "marketing", "finance", "presentation"],
};
const ROLE_NAMES = Object.keys(ROLES);

const lc = (s: string) => s.toLowerCase();
function rolesOf(words: string[]): string[] {
  const hits: Record<string, number> = {};
  for (const w of words.map(lc)) for (const r of ROLE_NAMES) {
    if (ROLES[r].some((k) => k.length <= 3 ? new RegExp(`\\b${k}\\b`).test(w) : w.includes(k))) hits[r] = (hits[r] ?? 0) + 1;
  }
  return Object.entries(hits).sort((a, b) => b[1] - a[1]).map(([r]) => r);
}

export interface Student { id: string; name: string; skills: string[]; looking_for: string[]; university?: string | null }
export interface Person extends Student { role: string; roles: string[]; wants: string[] }

export function profile(s: Student): Person {
  const roles = rolesOf(s.skills ?? []);
  return { ...s, roles, role: roles[0] ?? "Generalist", wants: rolesOf(s.looking_for ?? []) };
}

/** Team sizes within [min, max], as few teams as possible, sizes differ by at most one. null = cannot place everyone. */
export function sizes(n: number, min: number, max: number): number[] | null {
  min = Math.max(1, min || 1); max = Math.max(min, max || 4);
  if (n < min) return null;
  for (let k = Math.ceil(n / max); k <= Math.floor(n / min); k++) {
    const base = Math.floor(n / k), extra = n % k;
    if (base >= min && base + (extra ? 1 : 0) <= max) return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
  }
  return null;
}

/** Team quality: distinct main roles, few duplicates, each member's "looking for" met by someone else. */
export function teamScore(t: Person[]): number {
  const main = t.map((p) => p.role);
  const distinct = new Set(main).size;
  let s = distinct * 10 - (main.length - distinct) * 6;
  for (const p of t) if (p.wants.some((w) => t.some((o) => o !== p && o.roles.includes(w)))) s += 4;
  if (new Set(t.map((p) => p.university ?? "")).size > 1) s += 1;   // a little mixing across campuses
  return s;
}

/** Deterministic: round-robin by role, then pairwise swaps while the total improves. */
export function buildTeams(people: Person[], sz: number[]): Person[][] {
  const order = [...people].sort((a, b) => a.role.localeCompare(b.role) || a.id.localeCompare(b.id));
  const teams: Person[][] = sz.map(() => []);
  let i = 0;
  for (const p of order) {
    while (teams[i % sz.length].length >= sz[i % sz.length]) i++;
    teams[i % sz.length].push(p); i++;
  }
  const total = () => teams.reduce((s, t) => s + teamScore(t), 0);
  let best = total(), improved = true, rounds = 0;
  while (improved && rounds++ < 50) {
    improved = false;
    for (let a = 0; a < teams.length; a++) for (let b = a + 1; b < teams.length; b++)
      for (let x = 0; x < teams[a].length; x++) for (let y = 0; y < teams[b].length; y++) {
        [teams[a][x], teams[b][y]] = [teams[b][y], teams[a][x]];
        const t = total();
        if (t > best) { best = t; improved = true; } else [teams[a][x], teams[b][y]] = [teams[b][y], teams[a][x]];
      }
  }
  return teams;
}

const cardSchema: Schema = {
  type: "object", required: ["teams"],
  properties: { teams: { type: "array", items: { type: "object", required: ["id", "name", "why"], properties: {
    id: { type: "string" }, name: { type: "string" }, why: { type: "string" } } } } },
};

export const teamBuilder: AgentDef = {
  name: "team_builder",
  async run(input, ctx) {
    const programId = String(input.program_id);
    const [prog] = await ctx.db.select("programs", `id=eq.${programId}&select=id,name,theme,tracks,min_team_size,max_team_size,is_demo`);
    if (!prog) throw new Error("program not found");
    const consents = await ctx.db.select("hall_consents", `program_id=eq.${programId}&select=user_id`);
    const open = await ctx.db.select("team_proposals", `program_id=eq.${programId}&status=eq.proposed&select=members`);
    const busy = new Set(open.flatMap((p: any) => p.members));
    const members = await ctx.db.select("team_members", `program_id=eq.${programId}&select=team_id,user_id`);
    const count = (t: string) => members.filter((m: any) => m.team_id === t).length;
    const solo = new Set(members.filter((m: any) => count(m.team_id) === 1).map((m: any) => m.user_id));
    const ids = consents.map((c: any) => c.user_id).filter((u: string) => solo.has(u) && !busy.has(u));
    if (ids.length < 3) return { teams: 0, waiting: ids.length };
    const rows: Student[] = (await ctx.db.select("profiles", `id=in.(${ids.join(",")})&select=id,full_name,skills,looking_for,university`))
      .map((p: any) => ({ id: p.id, name: p.full_name ?? "Student", skills: p.skills ?? [], looking_for: p.looking_for ?? [], university: p.university }));
    const people = rows.map(profile);
    const sz = sizes(people.length, prog.min_team_size ?? 2, prog.max_team_size ?? 4);
    if (!sz) return { teams: 0, waiting: people.length, note: "cannot split this many people into allowed team sizes yet" };
    const teams = buildTeams(people, sz);

    // one call for names and cards; profiles are personal data, so confidential
    const r = await ctx.llm({
      jobClass: "ib:fast", confidential: true, schema: cardSchema, maxTokens: 1200,
      system: "You name student hackathon teams and write a short \"why this team\" card for each (<= 40 words): how their " +
        "skills fit together for this program, using only the skills given. Names: 1-3 words, friendly, no real brand names.",
      prompt: `Program: ${prog.name} (${prog.theme ?? ""}; tracks ${(prog.tracks ?? []).join(", ")})\n` +
        teams.map((t, i) => `T${i + 1}: ${t.map((p) => `${p.name.split(" ")[0]} (${p.role}: ${p.skills.slice(0, 4).join(", ")})`).join("; ")}`).join("\n"),
    });
    const cards = new Map<string, any>(((r.json as any).teams ?? []).map((c: any) => [String(c.id), c]));
    const batch = crypto.randomUUID();
    const out = teams.map((t, i) => {
      const c = cards.get(`T${i + 1}`) ?? cards.get(String(i + 1));
      const roles = [...new Set(t.map((p) => p.role))];
      return {
        program_id: programId, batch, members: t.map((p) => p.id), score: teamScore(t), is_demo: !!prog.is_demo,
        name: String(c?.name ?? `Team ${i + 1}`).replace(/\s+/g, " ").trim().slice(0, 40) || `Team ${i + 1}`,
        why: String(c?.why ?? `Covers ${roles.join(", ")}.`).replace(/\s+/g, " ").trim().split(" ").slice(0, 45).join(" "),
        roles: Object.fromEntries(t.map((p) => [p.id, p.role])),
      };
    });
    await ctx.db.insert("team_proposals", out);
    return { teams: out.length, sizes: sz, scores: out.map((t) => t.score) };
  },
};
