// Builds trial/data.json: the demo seed, and the rows of extra.sql, as each of the seven demo people may read them.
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
await db.exec(fs.readFileSync(path.join(root, 'trial/tools/extra.sql'), 'utf8'));
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

// secrets, vectors and server logs never go into the page
const SKIP = new Set(['app_settings', 'expert_embeddings', 'ai_cache', 'jira_connections', 'jira_links', 'jira_events', 'jobs', 'optouts', 'expert_contacts', 'email_log', 'scrape_runs']);
const EMPTY = new Set(['scrape_runs', 'jobs', 'optouts', 'expert_contacts', 'app_settings']);   // known to the trial, filled below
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

const PEOPLE = { company: 'c01', student: 's01', organiser: 'o01', expert: 'dx01', partner: 'dp01', mentor: 'm01', admin: 'admin' };
const added = new Set((await q(`select id from profiles where id::text like '00000000-0000-4000-8000-%'`)).map(r => r.id));   // the accounts of extra.sql
const seen = {};
for (const [kind, code] of Object.entries(PEOPLE)) {
  const [user] = await q(`select id, email, full_name from profiles where email = $1`, [`${code}@demo.industrybridge.test`]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${user.id}","role":"authenticated"}', false)`);
  const rows = {};
  for (const n of names) {
    if (EMPTY.has(n)) continue;
    let r = [];
    try { r = (await q(`select to_jsonb(t) j from public."${n}" t`)).map(x => x.j); } catch (e) { r = []; }
    // only the admin meets the added accounts by name; on the other sides they would be strangers in the lists of students
    if (n === 'profile_cards' && kind !== 'admin') r = r.filter(c => !added.has(c.id) || c.id === user.id);
    if (r.length) rows[n] = r;
  }
  await db.exec('reset role');
  seen[kind] = { user, tables: rows };
}
// a row that everybody can read is stored once
const common = {}, kinds = Object.values(seen);
for (const n of names) {
  const sets = kinds.map(s => new Set((s.tables[n] || []).map(r => JSON.stringify(r))));
  const all = (kinds[0].tables[n] || []).filter(r => sets.every(x => x.has(JSON.stringify(r)))), shared = new Set(all.map(r => JSON.stringify(r)));
  if (!all.length) continue;
  common[n] = all;
  for (const s of kinds) { s.tables[n] = s.tables[n].filter(r => !shared.has(JSON.stringify(r))); if (!s.tables[n].length) delete s.tables[n]; }
}

// The agents work with rows that no page may read. All of them belong to made-up people (addresses end in .test).
const service = async (kind, table, sql) => { const rows = (await q(sql)).map(x => x.j), t = seen[kind].tables; t[table] = [...(t[table] || []), ...rows.filter(r => !(t[table] || []).some(x => JSON.stringify(x) === JSON.stringify(r)))]; };
const solvers = `(select claimed_by from experts where code like 'DX%' union select claimed_by from partners where code like 'DP%')`;
await service('company', 'expert_contacts', `select to_jsonb(t) j from expert_contacts t where expert_id in (select id from experts where is_demo)`);
await service('company', 'optouts', `select to_jsonb(t) j from optouts t where email like '%.test'`);
await service('company', 'profiles', `select to_jsonb(t) j from profiles t where id in ${solvers}`);
for (const kind of ['company', 'expert', 'partner']) {   // price talks: whose agent may speak, and the lowest price it may not go under
  await service(kind, 'agent_settings', `select to_jsonb(t) j from agent_settings t where owner_id in ${solvers}`);
  await service(kind, 'offer_floors', `select to_jsonb(t) j from offer_floors t where owner_id in ${solvers}`);
}
await service('student', 'hall_consents', `select to_jsonb(t) j from hall_consents t`);
await service('student', 'profiles', `select to_jsonb(t) j from profiles t where id in (select user_id from hall_consents)`);
await service('student', 'mentor_slots', `select to_jsonb(t) j from mentor_slots t where status = 'open'`);
await service('admin', 'optouts', `select to_jsonb(t) j from optouts t where email like '%.test'`);

const ch = JSON.parse(fs.readFileSync(path.join(root, 'seed/challenge.json'), 'utf8'));
const rules = Object.fromEntries([...ch.experts, ...ch.partners].filter(x => x._agent_rules).map(x => [x.code, x._agent_rules]));
const out = { schema: { tables, fks }, common, people: seen, rules, bids: ch._staged_proposals.proposals };
const file = path.join(root, 'trial/data.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB, ${names.length} tables`);
for (const [k, s] of Object.entries(seen)) console.log(k, s.user.full_name, Object.entries(s.tables).map(([t, r]) => `${t}:${r.length}`).join(' '));
if (/embedding|service_role|worker_secret/i.test(JSON.stringify(common) + JSON.stringify(seen))) throw new Error('a private column slipped into data.json');
