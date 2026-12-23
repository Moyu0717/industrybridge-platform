// Builds trial/data.json: the demo seed as each of the three demo people may read it.
// The rows come out of the real schema with Row Level Security switched on (an in-memory Postgres), so a trial visitor
// sees exactly what that person would see after signing in. Column types, defaults, keys and foreign keys come from the
// same database.
//   cd supabase/tests && npm i --no-save @electric-sql/pglite && cd ../.. && node trial/tools/build-data.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { freshDb } = await import(path.join(root, 'supabase/tests/_setup.mjs'));
execFileSync(process.execPath, [path.join(root, 'supabase/seed/build-seed.mjs')], { stdio: 'inherit' });
const db = await freshDb(path.join(root, 'supabase/migrations'));
await db.exec(fs.readFileSync(path.join(root, 'supabase/seed/seed.sql'), 'utf8'));
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

// secrets, vectors and server logs never go into the page
const SKIP = new Set(['app_settings', 'expert_embeddings', 'ai_cache', 'jira_connections', 'jira_links', 'jira_events', 'jobs', 'optouts', 'expert_contacts', 'email_log', 'scrape_runs']);
const EMPTY = new Set(['jobs', 'optouts', 'expert_contacts', 'app_settings']);   // known to the trial, filled below
const names = (await q(`select table_name n from information_schema.tables where table_schema = 'public' order by 1`)).map(r => r.n)
  .filter(n => (!SKIP.has(n) || EMPTY.has(n)) && n !== 'bridge_candidates');

const tables = {};
for (const n of names) {
  const cols = await q(`select column_name c, data_type t, column_default d from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`, [n]);
  const t = { cols: {}, defaults: {}, uniques: [], pk: [], cascade: [] };
  for (const { c, t: type, d } of cols) {
    t.cols[c] = type;
    if (!d) continue;
    if (/gen_random_uuid|uuid_generate/.test(d)) t.defaults[c] = ['uuid'];
    else if (/^(now\(\)|CURRENT_TIMESTAMP)/i.test(d)) t.defaults[c] = ['now'];
    else if (/CURRENT_DATE/i.test(d)) t.defaults[c] = ['today'];
    else if (/short_code/.test(d)) continue;   // the trial makes its own receipt code
    else { const [{ v }] = await q(`select to_jsonb(${d}) v`); if (v !== null) t.defaults[c] = ['value', v]; }
  }
  tables[n] = t;
}
for (const r of await q(`select c.conrelid::regclass::text t, c.contype k, c.confdeltype del, c.confrelid::regclass::text rt,
    (select array_agg(a.attname::text order by x.i) from unnest(c.conkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.n) cols,
    (select array_agg(a.attname::text order by x.i) from unnest(c.confkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = x.n) rcols
    from pg_constraint c where c.connamespace = 'public'::regnamespace and c.contype in ('p', 'u', 'f')`)) {
  const t = r.t.replace(/^public\./, '');
  if (!tables[t]) continue;
  if (r.k === 'p') tables[t].pk = r.cols;
  if (r.k === 'u') tables[t].uniques.push(r.cols);
  if (r.k === 'p' && r.cols.length === 1) tables[t].uniques.push(r.cols);
  if (r.k === 'f' && r.cols.length === 1) {
    const rt = r.rt.replace(/^public\./, '');
    if (!tables[rt]) continue;
    (tables.__fks ??= []).push([t, r.cols[0], rt, r.rcols[0]]);
    if (r.del === 'c') tables[t].cascade.push(r.cols[0]);
  }
}
const fks = tables.__fks; delete tables.__fks;

const PEOPLE = { company: 'c01', student: 's01', organiser: 'o01' };
const seen = {};
for (const [kind, code] of Object.entries(PEOPLE)) {
  const [user] = await q(`select id, email, full_name from profiles where email = $1`, [`${code}@demo.industrybridge.test`]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${user.id}","role":"authenticated"}', false)`);
  const rows = {};
  for (const n of names) {
    if (EMPTY.has(n)) continue;
    let r = [];
    try { r = (await q(`select to_jsonb(t) j from public."${n}" t`)).map(x => x.j); } catch (e) { r = []; }
    if (r.length) rows[n] = r;
  }
  await db.exec('reset role');
  seen[kind] = { user, tables: rows };
}
// what all three can read is stored once
const common = {};
for (const n of names) {
  const all = Object.values(seen).map(s => JSON.stringify(s.tables[n] || []));
  if (all[0] !== '[]' && all.every(x => x === all[0])) { common[n] = seen.company.tables[n]; for (const s of Object.values(seen)) delete s.tables[n]; }
}

// The agents work with a few rows no page may read: the made-up addresses (.test) of the fictional solvers and the opt-out list.
const demo = `(select id from experts where is_demo)`;
seen.company.tables.expert_contacts = (await q(`select to_jsonb(t) j from expert_contacts t where expert_id in ${demo}`)).map(x => x.j);
seen.company.tables.optouts = (await q(`select to_jsonb(t) j from optouts t where email like '%.test'`)).map(x => x.j);

// The fictional companies have claimed their profile, so the Messenger has an address (.test) for them too.
seen.company.tables.profiles.push(...common.partners.filter(p => /^DP/.test(p.code)).map((p, i) => {
  const id = `00000000-0000-4000-8000-00000000d00${i + 1}`;
  p.claimed_by = id;
  return { id, email: `${p.code.toLowerCase()}@demo.industrybridge.test`, full_name: p.company, is_demo: true };
}));

const ch = JSON.parse(fs.readFileSync(path.join(root, 'seed/challenge.json'), 'utf8'));
const rules = Object.fromEntries([...ch.experts, ...ch.partners].filter(x => x._agent_rules).map(x => [x.code, x._agent_rules]));
const out = { schema: { tables, fks }, common, people: seen, rules, bids: ch._staged_proposals.proposals };
const file = path.join(root, 'trial/data.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB, ${names.length} tables`);
for (const [k, s] of Object.entries(seen)) console.log(k, s.user.full_name, Object.entries(s.tables).map(([t, r]) => `${t}:${r.length}`).join(' '));
if (/embedding|service_role|worker_secret/i.test(JSON.stringify(common) + JSON.stringify(seen))) throw new Error('a private column slipped into data.json');
