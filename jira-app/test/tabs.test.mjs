import test from 'node:test';
import assert from 'node:assert/strict';
import { TABS, tabIndex, nextStep } from '../src/lib/tabs.js';
import { ROUTE_KEYS } from '../src/features/brief/brief.js';

test('every next step opens a real, different tab', () => {
  const from = ['plan', 'team', 'hackathon', 'proposals', 'proposals-empty'];
  const steps = [...from.map((f) => [f, nextStep(f)]), ...ROUTE_KEYS.map((r) => ['brief', nextStep('brief', r)])];
  for (const [f, step] of steps) {
    assert.ok(step.text && step.actions.length, f);
    for (const a of step.actions) { assert.ok(tabIndex(a.tab) >= 0, `${f} -> ${a.tab}`); assert.notEqual(a.tab, f); }
  }
  assert.equal(nextStep('agents'), null);
});

test('the recommended route decides where the brief leads', () => {
  assert.equal(nextStep('brief', 'research').actions[0].tab, 'plan');
  assert.equal(nextStep('brief', 'partner').actions[0].tab, 'plan');
  assert.equal(nextStep('brief', 'open').actions[0].tab, 'hackathon');
});

test('tab names stay short enough for the issue panel', () => {
  assert.equal(TABS.length, 6);
  for (const t of TABS) assert.ok(t.label.length <= 9, t.label);
});
