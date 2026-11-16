import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleState } from '../src/lib/sample.js';
import { planBackward } from '../src/lib/engine.js';

const at = (hour, minute = 0) => new Date(2026, 10, 16, hour, minute).getTime();

for (const [label, now] of [
  ['mid-morning', at(10)],
  ['just before the evening cutoff', at(17, 59)],
  ['in the evening', at(20, 30)],
  ['late at night', at(23, 45)],
  ['before dawn', at(4)],
]) {
  test(`the sample week fits with nothing late when loaded ${label}`, () => {
    const state = buildSampleState(now);

    const plan = planBackward({ ...state, now });

    assert.equal(plan.departures.length, 5);
    assert.equal(plan.totalShortMin, 0);
    assert.ok(state.tasks.every((task) => task.dueAt > now));
    assert.ok(plan.departures.every((departure) => departure.status !== 'missed'));
  });
}

test('the sample history shows homework running over and chores running under', () => {
  const { history } = buildSampleState(at(10));
  const ratio = (category) => {
    const entries = history.filter((entry) => entry.category === category);
    return entries.reduce((sum, entry) => sum + entry.actualMin / entry.estimateMin, 0) / entries.length;
  };

  assert.ok(ratio('homework') > 1.3);
  assert.ok(ratio('chores') < 1);
});
