// Run: cd jira-app && node --test src/features/teams/teams.test.mjs   (no network, no Forge)
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseIssue, blueprint, staffTeam, toStudent, teamComment, teamForAgent, rolesOf } from './plan.js';
import { findStudents, IB_DATA_URL } from './students.js';

const SOLDER = 'Cut false calls on solder joint inspection. Our AOI machine on the SMT line flags too many solder joints on ' +
  'PCB assembly. We want computer vision / deep learning defect detection that runs on-premise, a dashboard for yield, ' +
  'and a pilot within budget so operators trust it.';

test('analyses the issue into roles with evidence', () => {
  const needs = analyseIssue(SOLDER);
  const roles = needs.map((n) => n.role);
  assert.equal(roles[0], 'ML / vision');
  assert.ok(roles.includes('Hardware / IoT'));
  assert.ok(roles.includes('Data'));
  const ml = needs.find((n) => n.role === 'ML / vision');
  assert.ok(ml.evidence.includes('computer vision'));
  assert.ok(!ml.evidence.includes('vision'), 'phrase covers its part');
  assert.ok(!analyseIssue('online pipeline').some((n) => n.evidence.includes('line')), 'word boundaries');
});

test('blueprint has 3-5 slots with reasons, core first', () => {
  const p = blueprint(SOLDER);
  assert.ok(p.slots.length >= 3 && p.slots.length <= 5);
  assert.equal(p.slots[0].priority, 'core');
  for (const s of p.slots) { assert.ok(s.reason.length > 10); assert.ok(s.duty); assert.ok(s.lookFor.length); }
  assert.equal(p.teamSize, p.slots.length);
  assert.equal(p.confidence, 'high');
  assert.ok(p.skills.includes('solder'));
});

test('vague issue still gets a general 3-person plan, low confidence', () => {
  const p = blueprint('Please help us');
  assert.equal(p.slots.length, 3);
  assert.equal(p.confidence, 'low');
  assert.ok(p.slots.every((s) => s.priority === 'supporting'));
});

test('staffs slots only with returned students, with reasons; open seats listed', () => {
  const p = blueprint(SOLDER);
  const rows = [
    { user_id: 'a', full_name: 'Aina', university: 'UTeM', skills: ['PyTorch', 'OpenCV'], looking_for: ['Arduino'], match: 3 },
    { user_id: 'b', full_name: 'Ben', university: 'USM', skills: ['ESP32', 'sensor fusion'], looking_for: [], match: 2 },
    { user_id: 'c', full_name: 'Chen', university: 'UTeM', skills: ['SQL', 'pandas'], looking_for: [], match: 1 },
  ].map(toStudent);
  const t = staffTeam(p, rows);
  assert.equal(t.members.length, 3);
  assert.equal(t.members.find((m) => m.slot === 'ML / vision').name, 'Aina');
  assert.match(t.members[0].reason, /cover the/);
  assert.ok(t.balance > 0 && t.balance <= 100);
  assert.deepEqual(t.open, p.slots.map((s) => s.role).filter((r) => !t.members.some((m) => m.slot === r)));
  assert.deepEqual(rolesOf(['PyTorch']), ['ML / vision']);
});

test('no invented people: empty list leaves every seat open', () => {
  const t = staffTeam(blueprint(SOLDER), []);
  assert.equal(t.members.length, 0);
  assert.equal(t.score, 0);
});

test('find_teammates call sends only skills, maps login refusal to a roles-only note', async () => {
  let sent;
  const refuse = async (url, init) => { sent = { url, init }; return { ok: true, status: 200,
    json: async () => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'Log in to use this tool.' }], isError: true } }) }; };
  const r = await findStudents('FORGE26', ['solder', 'computer vision'], { fetchImpl: refuse });
  assert.equal(sent.url, IB_DATA_URL);
  const body = JSON.parse(sent.init.body);
  assert.equal(body.params.name, 'find_teammates');
  assert.deepEqual(body.params.arguments.skills, ['solder', 'computer vision']);
  assert.ok(sent.init.headers.apikey.startsWith('sb_publishable_'));
  assert.ok(!('authorization' in sent.init.headers));
  assert.equal(r.loginRequired, true);
  assert.match(r.unavailable, /logged in/);
});

test('find_teammates rows become students; bad input and errors never throw', async () => {
  const ok = async () => ({ ok: true, status: 200, json: async () => ({ result: { isError: false,
    structuredContent: { result: [{ user_id: 'x', full_name: 'Xin', skills: ['React'], looking_for: [], match: 1 }] } } }) });
  const r = await findStudents('P1', [], { fetchImpl: ok });
  assert.equal(r.students[0].role, 'Web / app');
  assert.match((await findStudents('', [])).unavailable, /program code/);
  assert.match((await findStudents('bad code!', [])).unavailable, /not a program code/);
  assert.match((await findStudents('P1', [], { fetchImpl: async () => ({ ok: false, status: 503 }) })).unavailable, /503/);
  assert.match((await findStudents('P1', [], { fetchImpl: async () => { throw new Error('offline'); } })).unavailable, /offline/);
});

test('comment and agent text', () => {
  const p = blueprint(SOLDER);
  const c = teamComment(p, null, 'IB-1');
  assert.equal(c.type, 'doc');
  assert.equal(c.content[1].content.length, p.slots.length);
  assert.match(JSON.stringify(c), /Roles only/);
  const chosen = teamComment(p, staffTeam(p, [toStudent({ user_id: 'a', full_name: 'Aina', skills: ['OpenCV'] })]), 'IB-1', { chosen: true });
  assert.match(JSON.stringify(chosen), /team chosen.*Aina/s);
  const a = JSON.parse(teamForAgent(p, null, 'issue IB-1'));
  assert.equal(a.roles.length, p.slots.length);
  assert.deepEqual(a.students, []);
});

test('issues in Malay or Chinese still get a real plan', async () => {
  const { blueprint: bp } = await import('./plan.js');
  const ms = bp('Kurangkan panggilan palsu pemeriksaan pateri. Mesin AOI di barisan pengeluaran SMT mengesan kecacatan pada imej papan. Bajet RM 50k.');
  assert.notEqual(ms.confidence, 'low');
  assert.ok(ms.slots.some((x) => x.role === 'ML / vision' && x.priority === 'core'));
  assert.ok(ms.slots.some((x) => x.role === 'Hardware / IoT'));
  const zh = bp('减少焊点检测的误报。生产线上的机器用图像识别缺陷，需要深度学习模型，预算有限。');
  assert.notEqual(zh.confidence, 'low');
  assert.ok(zh.slots.some((x) => x.role === 'ML / vision'));
});

// MOBL-58 on celine's site = the sample issue in jira-app/sample-issue.md (summary + description).
const MOBL_58 = 'Cut false calls on solder joint inspection without letting defects through\n' +
  'We are a (fictional) PCB assembler for automotive body electronics in Melaka. On SMT line 3 the AOI machine flags ' +
  'about 6,000 solder joints per shift as suspect, but around 92% of them are fine. Two operators per shift re-check every ' +
  'flagged joint under a microscope. Real defects still get through: insufficient solder and bridging on 0.5 mm pitch ' +
  'QFP parts.\nWe want a second opinion on the AOI images, using computer vision / deep learning, that halves false calls ' +
  'with zero extra escapes. It must run on-premise: board designs are confidential. We have about 250,000 labelled images ' +
  '(pass / fail) and the AOI XML results.';

test('MOBL-58: "0.5 mm pitch" is pin spacing, not a sales pitch', () => {
  const needs = analyseIssue(MOBL_58);
  const words = needs.flatMap((n) => n.evidence);
  assert.ok(!words.includes('pitch'), JSON.stringify(needs));
  assert.ok(!needs.some((n) => n.role === 'Business / pitch' && n.evidence.length));
  assert.ok(!words.includes('design'));
  assert.deepEqual(needs.slice(0, 2).map((n) => n.role).sort(), ['Hardware / IoT', 'ML / vision']);
  const p = blueprint(MOBL_58);
  assert.ok(p.slots.every((s) => !s.evidence.includes('pitch')));
});

test('technical double meanings are ignored, real uses still count', () => {
  const words = (t) => analyseIssue(t).flatMap((n) => n.evidence);
  for (const t of ['fine-pitch BGA rework', '0.4mm pitch connectors', 'pitch of 1.27 mm', 'drone roll, pitch and yaw',
    'pcb design rules', 'model number lookup', 'machine tool wear', 'solder paste screen printing', 'board edge chipping',
    'web tension control', 'SPI interface', 'company vision statement']) {
    const w = words(t);
    for (const bad of ['pitch', 'design', 'model', 'tool', 'screen', 'edge', 'web', 'interface', 'vision']) {
      assert.ok(!w.includes(bad), `${t} -> ${w}`);
    }
  }
  assert.ok(words('We need a pitch deck for investors').includes('pitch'));
  assert.ok(words('UX design for the operators').includes('design'));
  assert.ok(words('a vision model on the edge device').includes('model'));
  assert.ok(words('our vision system misses defects').includes('vision'));
  assert.ok(words('a web portal for suppliers').includes('web'));
});
