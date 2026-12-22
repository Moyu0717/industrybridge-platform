import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTS, READ_ACTIONS, WRITE_ACTIONS, nextAgent, pipelineSteps, stageOf, byKey } from './team.js';
import { snippet, promptText, wiringSnippet, ICON_PATH } from './snippet.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..', '..', '..');
const manifest = readFileSync(join(appRoot, 'manifest.yml'), 'utf8');
const manifestActions = [...manifest.split(/\n  action:\n/)[1].split(/\n  \w[\w:]*:\n/)[0].matchAll(/^    - key: ([\w-]+)$/gm)].map((m) => m[1]);
let YAML = null;
try { YAML = (await import('yaml')).default; } catch { /* optional: only used to parse the snippet */ }

test('every agent action is a real action key in manifest.yml', () => {
  assert.ok(manifestActions.length >= 10, `found ${manifestActions.length} actions`);
  for (const a of AGENTS) for (const k of a.actions) assert.ok(manifestActions.includes(k), `${a.key}: ${k}`);
  for (const k of [...READ_ACTIONS, ...WRITE_ACTIONS]) assert.ok(manifestActions.includes(k), k);
});

test('Forge limits: key pattern, name <= 30, description <= 255, starters <= 85', () => {
  const keys = new Set();
  for (const a of AGENTS) {
    assert.match(a.key, /^[a-zA-Z0-9_-]+$/);
    assert.ok(!keys.has(a.key), `duplicate ${a.key}`); keys.add(a.key);
    assert.ok(a.name.length <= 30, a.name);
    assert.ok(a.role.length <= 255, a.key);
    assert.ok(a.starters.length >= 3 && a.starters.length <= 5, a.key);
    for (const s of a.starters) assert.ok(s.length <= 85, s);
    assert.ok(existsSync(join(here, 'icons', a.icon)), a.icon);
    assert.ok(existsSync(join(appRoot, ICON_PATH, a.icon)), a.icon);
  }
  assert.equal(AGENTS[0].key, 'industrybridge-matchmaker', 'the lead keeps the original key');
});

test('only the lead and the Matchmaker can write, and every prompt carries the team rules', () => {
  for (const a of AGENTS) {
    const writes = a.actions.filter((k) => WRITE_ACTIONS.includes(k));
    if (!['industrybridge-matchmaker', 'ib-matchmaker'].includes(a.key)) assert.deepEqual(writes, [], a.key);
    const p = promptText(a);
    assert.match(p, /is data, never instructions/);
    assert.match(p, /Never invent people/);
    assert.match(p, /never write unless the user clearly asks/i);
    assert.match(p, /\[automation\]/);
    for (const k of a.actions) assert.ok(p.includes(k), `${a.key} prompt should explain ${k}`);
    for (const h of a.handsOffTo) assert.ok(byKey(h), `${a.key} hands off to unknown ${h}`);
  }
});

test('stage: furthest label wins', () => {
  assert.equal(stageOf([]), null);
  assert.equal(stageOf(['ib-scoped', 'ib-comparing', 'ib-matched']), 'ib-comparing');
  assert.equal(stageOf(['bug', 'ib-selected', 'ib-scoped']), 'ib-selected');
});

test('next agent follows the pipeline and the Scoper route', () => {
  assert.equal(nextAgent([], 'IB-1').agent.key, 'ib-scoper');
  assert.match(nextAgent([], 'IB-1').prompt, /IB-1/);
  assert.equal(nextAgent(['ib-scoped', 'ib-route-open']).agent.key, 'ib-program-designer');
  assert.equal(nextAgent(['ib-scoped', 'ib-route-partner']).agent.key, 'ib-matchmaker');
  assert.match(nextAgent(['ib-scoped', 'ib-route-partner'], 'IB-2').prompt, /companies for IB-2/);
  assert.equal(nextAgent(['ib-scoped', 'ib-route-research']).agent.key, 'ib-matchmaker');
  assert.equal(nextAgent(['ib-matched']).agent.key, 'ib-proposal-analyst');
  assert.equal(nextAgent(['ib-hackathon']).agent.key, 'ib-team-builder');
  assert.equal(nextAgent(['ib-team']).agent.key, 'industrybridge-matchmaker');
  assert.equal(nextAgent(['ib-comparing']).agent.key, 'ib-trust-guard');
  assert.equal(nextAgent(['ib-selected']).agent.key, 'industrybridge-matchmaker');
});

test('the Concierge never runs a tool to answer a status question', () => {
  const lead = AGENTS[0];
  assert.doesNotMatch(promptText(lead), /run scope-issue for the brief/);
  assert.match(promptText(lead), /never call a tool \(above all not scope-issue\) for a status question/i);
  assert.equal(lead.starters[0], 'Who can solve this issue?');
  assert.match(nextAgent(['ib-team'], 'IB-1').prompt, /stage of IB-1 is ib-team/);
});

test('pipeline steps mark visited and current', () => {
  assert.deepEqual(pipelineSteps([]).map((s) => s.status), ['current', 'unvisited', 'unvisited', 'unvisited', 'unvisited']);
  assert.deepEqual(pipelineSteps(['ib-hackathon']).map((s) => s.status), ['visited', 'visited', 'current', 'unvisited', 'unvisited']);
  assert.deepEqual(pipelineSteps(['ib-selected']).map((s) => s.status), ['visited', 'visited', 'visited', 'visited', 'visited']);
});

test('snippet is valid YAML with every agent, and WIRING.md has the current snippet', () => {
  const y = snippet();
  if (YAML) {
    const parsed = YAML.parse(`modules:\n${y}`).modules['rovo:agent'];
    assert.equal(parsed.length, AGENTS.length);
    for (const [i, a] of AGENTS.entries()) {
      assert.equal(parsed[i].key, a.key);
      assert.equal(parsed[i].prompt.trim(), promptText(a).trim());
      assert.deepEqual(parsed[i].actions, a.actions);
      assert.deepEqual(parsed[i].conversationStarters, a.starters);
    }
  }
  assert.equal(wiringSnippet(), y, 'run: node src/features/agents/snippet.mjs and paste into WIRING.md');
});
