// team_builder (#20): deno test supabase/functions/tests/   (no keys, no network)
import { assert, assertEquals } from "jsr:@std/assert@1";
import { createLlm } from "../_shared/llm/router.ts";
import { MemoryStore } from "../_shared/llm/store.ts";
import { MemoryJobsStore, runWorker } from "../_shared/agents/framework.ts";
import { AGENTS } from "../_shared/agents/registry.ts";
import { buildTeams, profile, sizes, teamScore } from "../_shared/agents/team_builder.ts";
import type { Db } from "../_shared/db.ts";

// the 12 fictional demo students registered alone in P001 (supabase/seed)
const P001 = [{"id": "c2e6757a-0f05-557a-89ee-cfdfab55197a", "name": "Aina Sofea Rahim", "skills": ["Python", "PyTorch", "OpenCV", "YOLO"], "looking_for": ["hardware / camera rig", "pitch and business"], "university": "Universiti Teknikal Malaysia Melaka"}, {"id": "15e7b6fb-0c6f-591d-aefe-8359bcb990b7", "name": "Arjun Nair", "skills": ["Python", "forecasting", "optimisation", "pandas"], "looking_for": ["hardware", "UX", "pitch"], "university": "Multimedia University"}, {"id": "fd23252d-79aa-56d1-9b10-ecc89bdfb1ea", "name": "Chong Mei Ling", "skills": ["React", "TypeScript", "Figma", "Supabase"], "looking_for": ["ML / vision", "hardware"], "university": "Universiti Teknikal Malaysia Melaka"}, {"id": "ddcdd251-9e41-56cf-b03d-632f2d3fcbde", "name": "Daniel Raj Kumar", "skills": ["UX research", "Figma", "Flutter", "user interviews"], "looking_for": ["data science", "IoT"], "university": "Universiti Teknologi MARA"}, {"id": "362ba0e9-a64b-559f-911a-1bcfb9ad1373", "name": "Farah Hanim Zulkifli", "skills": ["Vue", "Chart.js", "Node.js", "PostgreSQL"], "looking_for": ["data science", "hardware"], "university": "Universiti Malaya"}, {"id": "c1ac10b6-4aaf-5a8f-81a9-6853ded95c62", "name": "Kavitha Subramaniam", "skills": ["pitching", "ESG reporting", "Excel", "presentation design"], "looking_for": ["technical builders"], "university": "Multimedia University"}, {"id": "0d3a648e-6537-5444-865d-813158256504", "name": "Lee Wen Jie", "skills": ["IoT", "MQTT", "Raspberry Pi", "vibration sensors", "Node-RED"], "looking_for": ["data science", "business"], "university": "Universiti Teknologi Malaysia"}, {"id": "682a3bb3-8eca-506f-97b6-243851a8c98d", "name": "Muhammad Haziq Azman", "skills": ["Arduino", "ESP32", "SolidWorks", "industrial cameras", "lighting design"], "looking_for": ["ML / vision", "web app"], "university": "Universiti Teknikal Malaysia Melaka"}, {"id": "bae9a92f-39e6-5454-8104-08c90feda1aa", "name": "Nurul Izzah Mohd Noor", "skills": ["PLC", "power meters", "Modbus", "soldering", "wiring"], "looking_for": ["data science", "web app"], "university": "Politeknik Merlimau"}, {"id": "f5abde50-d3db-56be-8a1c-fc31b716d749", "name": "Siti Aisyah Kamaruddin", "skills": ["pitching", "market research", "financial modelling", "Bahasa Melayu copywriting"], "looking_for": ["technical builders"], "university": "Universiti Teknologi MARA"}, {"id": "213853d9-7f61-535e-acd7-e9369529eaee", "name": "Tan Jia Hui", "skills": ["Python", "scikit-learn", "time series", "anomaly detection", "SQL"], "looking_for": ["IoT / sensors", "UX"], "university": "Universiti Sains Malaysia"}, {"id": "f55befad-f10a-5835-8931-7bddad1c9312", "name": "Wong Kai Xuan", "skills": ["pitching", "cost-benefit analysis", "Canva", "project management"], "looking_for": ["technical builders"], "university": "Universiti Teknikal Malaysia Melaka"}];
const KEYS: Record<string, string> = { GROQ_API_KEY: "k", CF_API_TOKEN: "k", CF_ACCOUNT_ID: "a", ILMU_API_KEY: "k", GEMINI_API_KEY: "k" };

Deno.test("team sizes: fewest teams inside min..max, nobody left alone", () => {
  assertEquals(sizes(12, 3, 4), [4, 4, 4]);
  assertEquals(sizes(10, 3, 4), [4, 3, 3]);
  assertEquals(sizes(5, 3, 4), null);          // 4 + 1 would leave someone alone
  assertEquals(sizes(7, 2, 4), [4, 3]);
  assertEquals(sizes(2, 3, 4), null);
});

Deno.test("roles from skills and looking-for", () => {
  const aina = profile({ id: "a", name: "Aina", skills: ["Python", "PyTorch", "OpenCV", "YOLO"], looking_for: ["hardware / camera rig", "pitch and business"] });
  assertEquals(aina.role, "ML / vision");
  assertEquals(aina.wants, ["Hardware / IoT", "Business / pitch"]);
  assertEquals(profile({ id: "b", name: "B", skills: ["Canva", "pitching"], looking_for: [] }).role, "Business / pitch");
  assertEquals(profile({ id: "c", name: "C", skills: [], looking_for: [] }).role, "Generalist");
});

Deno.test("the 12 seeded P001 students: 3 balanced teams of 4, each better than a naive split", () => {
  const people = P001.map(profile);
  const teams = buildTeams(people, sizes(12, 3, 4)!);
  assertEquals(teams.map((t) => t.length), [4, 4, 4]);
  assertEquals(new Set(teams.flat().map((p) => p.id)).size, 12);
  for (const t of teams) assert(new Set(t.map((p) => p.role)).size >= 3, `each team covers 3+ roles: ${t.map((p) => p.role)}`);
  const naive = [people.slice(0, 4), people.slice(4, 8), people.slice(8)];
  const sum = (ts: typeof teams) => ts.reduce((s, t) => s + teamScore(t), 0);
  assert(sum(teams) >= sum(naive), `${sum(teams)} >= ${sum(naive)}`);
  assertEquals(buildTeams(people, [4, 4, 4]).map((t) => t.map((p) => p.id)), teams.map((t) => t.map((p) => p.id)), "deterministic");
});

function world(consented: string[], busy: string[] = []) {
  const inserted: any[] = [];
  const seen: string[] = [];
  const db = {
    async select(table: string): Promise<any[]> {
      switch (table) {
        case "programs": return [{ id: "prog", name: "Melaka Smart Factory AI Sprint 2027", theme: "AI for factories", tracks: ["Vision"], min_team_size: 3, max_team_size: 4, is_demo: true }];
        case "hall_consents": return consented.map((user_id) => ({ user_id }));
        case "team_proposals": return busy.length ? [{ members: busy }] : [];
        case "team_members": return P001.map((p: any, i: number) => ({ team_id: `solo${i}`, user_id: p.id })).concat([{ team_id: "full", user_id: "x1" }, { team_id: "full", user_id: "x2" }]);
        case "profiles": return P001.filter((p: any) => consented.includes(p.id) && !busy.includes(p.id)).map((p: any) => ({ ...p, full_name: p.name }));
      }
      return [];
    },
    async insert(table: string, rows: any[]) { if (table === "team_proposals") inserted.push(...rows); return []; },
    async update() {},
    async rpc() { return null; },
  } as unknown as Db;
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    seen.push(`${url} ${body.model}`);
    const out = { teams: [{ id: "T1", name: "Solder Squad", why: "Vision plus hardware plus a pitcher." }, { id: "T2", name: "Line Three", why: "w" }, { id: "T3", name: "Joint Effort", why: "w" }] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(out) } }] });
  }) as unknown as typeof fetch;
  const llm = createLlm({ store: new MemoryStore(), env: (k) => KEYS[k], fetch: f });
  return { db, llm, inserted, seen };
}
async function run(w: ReturnType<typeof world>) {
  const jobs = new MemoryJobsStore();
  jobs.enqueue("hall.teams", { program_id: "prog", is_demo: true });
  const [r] = await runWorker({ jobs, llm: w.llm, agents: AGENTS, db: w.db });
  assertEquals(r.status, "done", JSON.stringify(r));
  return (jobs.runs[0] as any).output;
}

Deno.test("hall.teams: 12 consenting students -> 3 proposals with names, why cards and roles; one model call, not a training provider", async () => {
  const w = world(P001.map((p: any) => p.id));
  const out = await run(w);
  assertEquals(out.sizes, [4, 4, 4]);
  assertEquals(w.inserted.length, 3);
  assertEquals(w.inserted[0].name, "Solder Squad");
  assert(w.inserted.every((t) => t.members.length === 4 && Object.keys(t.roles).length === 4 && t.why && t.is_demo));
  assertEquals(new Set(w.inserted.flatMap((t) => t.members)).size, 12);
  assertEquals(w.seen.length, 1);
  assert(!/gemini|openrouter/.test(w.seen[0]), w.seen[0]);
});

Deno.test("hall.teams: only consenting, solo, not-already-proposed students; too few -> nothing", async () => {
  const ids = P001.map((p: any) => p.id);
  const w = world(ids.slice(0, 9), ids.slice(0, 2));     // 9 consented, 2 already in an open proposal -> 7
  const out = await run(w);
  assertEquals(out.sizes, [4, 3]);
  assert(!w.inserted.flatMap((t) => t.members).some((m: string) => ids.slice(0, 2).includes(m)));
  const few = world(ids.slice(0, 2));
  assertEquals(await run(few), { teams: 0, waiting: 2 });
  assertEquals(few.seen.length, 0);
});
