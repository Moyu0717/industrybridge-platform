// T2.4 (#26), celine's part: "My agent" card, public agent card, procurement limits, start_negotiation.
// Runs every migration + the demo seed in PGlite. Run: node personal_agents_sql.test.mjs [migrations dir]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshDb, reporter } from './_setup.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
execFileSync(process.execPath, [path.join(here, '..', 'seed', 'build-seed.mjs')], { stdio: 'ignore' });
const db = await freshDb(process.argv[2] ?? path.join(here, '..', 'migrations'));
await db.exec(fs.readFileSync(path.join(here, '..', 'seed', 'seed.sql'), 'utf8'));
const { check, done } = reporter();
const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const U = {};
for (const e of ['s02', 's08', 'c01']) U[e] = (await one(`select id from profiles where email = $1`, [e + '@demo.industrybridge.test'])).id;
async function as(who, q, p = []) {
  const role = who === 'anon' ? 'anon' : 'authenticated';
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [U[who] ?? '']);
  try { return { rows: (await db.query(q, p)).rows, err: null }; }
  catch (e) { return { rows: [], err: e.message }; }
  finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
const r1 = async (who, q, p) => { const x = await as(who, q, p); return x.err ? { err: x.err } : Object.values(x.rows[0])[0]; };

// ---------- My agent card ----------
check('anon cannot save an agent card', /permission denied/.test((await as('anon', `select save_my_agent('anon-x')`)).err ?? ''));
check('a bad handle is refused', /handle needs/.test((await r1('s08', `select save_my_agent('A!')`)).err ?? ''));
const ex = (await one(`select id from experts where code = 'DX01'`)).id;
await db.query(`update experts set claimed_by = $1 where id = $2`, [U.s08, ex]);
const saved = await r1('s08', `select save_my_agent('Aisyah-Lab', array['iot','energy'], 'from March', true, false)`);
check('save_my_agent lowercases the handle and returns the card', saved.handle === 'aisyah-lab' && saved.topics.join() === 'iot,energy' && saved.auto_answer === true);
const again = await r1('s08', `select save_my_agent('aisyah-lab', '{}', null, false, true)`);
check('saving again updates the same card', again.paused === true && (await one(`select count(*)::int n from agent_settings`)).n === 1);
check('another person cannot take the handle', /taken/.test((await r1('s02', `select save_my_agent('aisyah-lab')`)).err ?? ''));
await r1('s02', `select save_my_agent('s02-agent', array['ai'])`);
check('a person sees only their own settings row', (await as('s08', `select handle from agent_settings`)).rows.map(r => r.handle).join() === 'aisyah-lab');
check('anon cannot read agent_settings', /permission denied/.test((await as('anon', `select * from agent_settings`)).err ?? ''));

// ---------- public card ----------
const card = await r1('anon', `select public_agent('AISYAH-LAB')`);
const exRow = await one(`select name from experts where id = $1`, [ex]);
check('anon reads the public card: expert name and kind', card && card.kind === 'expert' && card.name === exRow.name && card.paused === true);
check('the public card has no email and no floor', !JSON.stringify(card).includes('@') && !('floor' in card) && !('floor_rm' in card));
check('unknown handle gives null', (await r1('anon', `select public_agent('nobody-here')`)) === null);

// ---------- start_negotiation ----------
const CH = (await one(`select id, owner_id from challenges where code = 'CH001'`));
check('seed: c01 owns CH001', CH.owner_id === U.c01);
await db.query(`update challenges set status = 'draft' where id = $1`, [CH.id]);
check('a closed challenge is refused', /not open for offers/.test((await r1('c01', `select start_negotiation($1)`, [CH.id])).err ?? ''));
await db.query(`update challenges set status = 'selecting' where id = $1`, [CH.id]);
check('someone else cannot start it', /Only the client/.test((await r1('s08', `select start_negotiation($1, 1000, 2000)`, [CH.id])).err ?? ''));
check('anon cannot start it', /permission denied/.test((await as('anon', `select start_negotiation($1)`, [CH.id])).err ?? ''));
check('ceiling below target is refused', /ceiling at least/.test((await r1('c01', `select start_negotiation($1, 50000, 40000)`, [CH.id])).err ?? ''));
const job = await r1('c01', `select start_negotiation($1, 45000, 60000)`, [CH.id]);
const j = await one(`select kind, status, payload from jobs where id = $1`, [job]);
check('queues one offers.negotiate job for the challenge', j && j.kind === 'offers.negotiate' && j.payload.challenge_id === CH.id);
check('asking again while queued returns the same job', (await r1('c01', `select start_negotiation($1, 46000, 60000)`, [CH.id])) === job
  && (await one(`select count(*)::int n from jobs where kind = 'offers.negotiate'`)).n === 1);
const lim = await one(`select target_rm::float t, max_rm::float m from procurement_limits where challenge_id = $1`, [CH.id]);
check('limits saved (last call wins)', lim.t === 46000 && lim.m === 60000);
check('the client reads its limits', (await as('c01', `select max_rm from procurement_limits`)).rows.length === 1);
check('a solver cannot read the limits', (await as('s08', `select max_rm from procurement_limits`)).rows.length === 0);
check('anon cannot read the limits', /permission denied/.test((await as('anon', `select * from procurement_limits`)).err ?? ''));
done();
