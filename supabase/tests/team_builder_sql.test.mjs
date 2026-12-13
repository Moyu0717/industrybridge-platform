// T1.11 (#20) SQL test: consent, request, and accept/decline of proposed teams on the 12 seeded P001 students.
//   node team_builder_sql.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freshDb, reporter } from './_setup.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
execFileSync(process.execPath, [path.join(here, '..', 'seed', 'build-seed.mjs')], { stdio: 'ignore' });
const db = await freshDb(path.join(here, '..', 'migrations'));
await db.exec(fs.readFileSync(path.join(here, '..', 'seed', 'seed.sql'), 'utf8'));
const { check, done } = reporter();
const rows = async (q, p = []) => (await db.query(q, p)).rows;
const one = async (q, p = []) => (await rows(q, p))[0];
async function as(who, sql, p = []) {
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [who]);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec(`reset role`); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
const fails = async (who, sql, p, re) => { try { await as(who, sql, p); return false; } catch (e) { return re.test(e.message) || e.message; } };

const P = (await one(`select id from programs where code = 'P001'`)).id;
const OTHER = (await one(`select id from programs where code = 'P002'`)).id;
const S = (await rows(`select tm.user_id from team_members tm where tm.program_id = $1 order by tm.user_id`, [P])).map(r => r.user_id);
check('seed: 12 students registered alone in P001', S.length === 12);

check('joining the hall of a program you are not registered in is refused', await fails(S[0], `select hall_join($1)`, [OTHER], /Register for this program/) === true);
check('requesting teams before joining is refused', await fails(S[0], `select request_team_building($1)`, [P], /Join the hall/) === true);
for (const u of S.slice(0, 2)) await as(u, `select hall_join($1)`, [P]);
check('fewer than 3 waiting is refused', await fails(S[0], `select request_team_building($1)`, [P], /Not enough people/) === true);
for (const u of S.slice(2)) await as(u, `select hall_join($1)`, [P]);
await as(S[0], `select hall_join($1)`, [P]);   // twice is fine
check('12 consents, one each', (await one(`select count(*)::int n from hall_consents where program_id = $1`, [P])).n === 12);
check('a student sees only their own consent', (await as(S[0], `select user_id from hall_consents`)).length === 1);

await as(S[0], `select request_team_building($1)`, [P]);
await as(S[1], `select request_team_building($1)`, [P]);
const j = await rows(`select payload from jobs where kind = 'hall.teams'`);
check('request queues one hall.teams job (a second request while queued adds none)', j.length === 1 && j[0].payload.program_id === P && j[0].payload.is_demo === true);

// what team_builder writes: 3 proposals of 4
const batch = '00000000-0000-0000-0000-0000000000b1';
const team = [S.slice(0, 4), S.slice(4, 8), S.slice(8, 12)];
const prop = [];
for (const [i, m] of team.entries()) prop.push((await one(`insert into team_proposals (program_id, batch, name, why, members, is_demo) values ($1, $2, $3, 'why', $4, true) returning id`, [P, batch, `Team ${i + 1}`, m])).id);

check('members see their own proposal only', (await as(S[0], `select id from team_proposals`)).map(r => r.id).join() === prop[0]);
check('a non-member cannot answer', await fails(S[4], `select answer_team($1, 'accepted')`, [prop[0]], /not found/) === true);

for (const u of team[0].slice(0, 3)) await as(u, `select answer_team($1, 'accepted')`, [prop[0]]);
const [{ answer_team: wait }] = await as(team[0][2], `select answer_team($1, 'accepted')`, [prop[0]]);
check('3 of 4 accepted: still proposed, waiting for 1', wait.status === 'proposed' && wait.waiting_for === 1
  && (await one(`select count(distinct team_id)::int n from team_members where user_id = any($1) and program_id = $2`, [team[0], P])).n === 4);
const [{ answer_team: formed }] = await as(team[0][3], `select answer_team($1, 'accepted')`, [prop[0]]);
const t1 = await rows(`select tm.team_id, tm.role, t.team_name, t.leader_id from team_members tm join teams t on t.id = tm.team_id where tm.user_id = any($1) and tm.program_id = $2`, [team[0], P]);
check('all 4 accepted: one real team named from the proposal, leader set, 4 members', formed.status === 'formed'
  && new Set(t1.map(r => r.team_id)).size === 1 && t1[0].team_name === 'Team 1' && t1.filter(r => r.role === 'leader').length === 1);
const room = await one(`select r.team_id, (select count(*)::int from room_members m where m.room_id = r.id and m.state = 'accepted') n from rooms r where r.id = $1`, [formed.room_id]);
check('a room for the team with 4 accepted members', room.team_id === formed.team_id && room.n === 4);
check('the empty solo teams are gone; formed members left the hall pool',
  (await one(`select count(*)::int n from teams where program_id = $1`, [P])).n === 9
  && (await one(`select count(*)::int n from hall_consents where program_id = $1`, [P])).n === 8);
check('answering a formed proposal again is refused', await fails(team[0][0], `select answer_team($1, 'declined')`, [prop[0]], /already formed/) === true);

await as(team[1][0], `select answer_team($1, 'accepted')`, [prop[1]]);
const [{ answer_team: dec }] = await as(team[1][1], `select answer_team($1, 'declined')`, [prop[1]]);
check('one decline: proposal declined, nobody moved, all 4 stay in the pool to be matched again', dec.status === 'declined'
  && (await one(`select count(distinct team_id)::int n from team_members where user_id = any($1) and program_id = $2`, [team[1], P])).n === 4
  && (await one(`select count(*)::int n from hall_consents where user_id = any($1)`, [team[1]])).n === 4);
check('a student can leave the hall', (await as(team[2][0], `select hall_leave($1)`, [P]), (await one(`select count(*)::int n from hall_consents where user_id = $1`, [team[2][0]])).n === 0));
check('anon cannot call the hall functions', await (async () => {
  await db.exec(`set role anon`);
  try { await db.query(`select hall_join($1)`, [P]); return false; } catch (e) { return /permission denied/.test(e.message); } finally { await db.exec(`reset role`); }
})());
done();
