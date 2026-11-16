import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MULTIPLIER,
  MAX_MULTIPLIER,
  multiplierFor,
  expandBusy,
  freeIntervals,
  planBackward,
} from '../src/lib/engine.js';

const MIN = 60_000;
const HOUR = 60 * MIN;

// Monday 16 Nov 2026, local time. Built from local parts so tests pass in any timezone.
const at = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const MONDAY = 16;
const SATURDAY = 21;

const task = (overrides) => ({
  id: 't1',
  title: 'Math problem set',
  category: 'homework',
  estimateMin: 60,
  dueAt: at(MONDAY, 22),
  status: 'todo',
  ...overrides,
});

const entry = (category, estimateMin, actualMin) => ({ category, estimateMin, actualMin });

test('multiplierFor returns the default buffer when there is no history', () => {
  assert.equal(multiplierFor([], 'homework'), DEFAULT_MULTIPLIER);
});

test('multiplierFor learns from how long a category really took', () => {
  const history = Array.from({ length: 4 }, () => entry('homework', 30, 60));

  const multiplier = multiplierFor(history, 'homework');

  assert.equal(multiplier, 1.75);
});

test('multiplierFor only uses the matching category when it has history', () => {
  const history = [entry('chores', 10, 40), entry('homework', 30, 30), entry('homework', 30, 30)];

  const multiplier = multiplierFor(history, 'homework');

  assert.ok(multiplier < DEFAULT_MULTIPLIER, `expected under default, got ${multiplier}`);
});

test('multiplierFor falls back to all history for a category never timed', () => {
  const history = Array.from({ length: 6 }, () => entry('homework', 30, 60));

  const multiplier = multiplierFor(history, 'chores');

  assert.ok(multiplier > DEFAULT_MULTIPLIER);
});

test('multiplierFor never exceeds the maximum, however wild the timings', () => {
  const history = Array.from({ length: 20 }, () => entry('homework', 1, 500));

  const multiplier = multiplierFor(history, 'homework');

  assert.ok(multiplier <= MAX_MULTIPLIER && multiplier > 2.5, `got ${multiplier}`);
});

test('multiplierFor limits the damage of one accidental instant finish', () => {
  const steady = Array.from({ length: 4 }, () => entry('homework', 40, 56));
  const withSlip = [...steady, entry('homework', 40, 1)];

  const drop = multiplierFor(steady, 'homework') - multiplierFor(withSlip, 'homework');

  assert.ok(drop > 0 && drop < 0.15, `dropped by ${drop}`);
});

test('multiplierFor ignores entries with invalid numbers', () => {
  const history = [entry('homework', 0, 50), entry('homework', 30, Number.NaN)];

  assert.equal(multiplierFor(history, 'homework'), DEFAULT_MULTIPLIER);
});

test('expandBusy places a weekday block on Monday but not Saturday', () => {
  const blocks = [{ label: 'School', days: [1, 2, 3, 4, 5], start: '07:30', end: '15:00' }];

  const monday = expandBusy(blocks, at(MONDAY, 0), at(MONDAY, 23, 59));
  const saturday = expandBusy(blocks, at(SATURDAY, 0), at(SATURDAY, 23, 59));

  assert.deepEqual(monday, [{ start: at(MONDAY, 7, 30), end: at(MONDAY, 15), label: 'School' }]);
  assert.deepEqual(saturday, []);
});

test('expandBusy carries an overnight block across midnight', () => {
  const blocks = [{ label: 'Sleep', days: [0, 1, 2, 3, 4, 5, 6], start: '23:00', end: '07:00' }];

  const busy = expandBusy(blocks, at(MONDAY, 20), at(MONDAY + 1, 12));

  assert.deepEqual(busy, [{ start: at(MONDAY, 23), end: at(MONDAY + 1, 7), label: 'Sleep' }]);
});

test('expandBusy clips blocks to the requested window', () => {
  const blocks = [{ label: 'School', days: [1], start: '07:30', end: '15:00' }];

  const busy = expandBusy(blocks, at(MONDAY, 12), at(MONDAY, 14));

  assert.deepEqual(busy, [{ start: at(MONDAY, 12), end: at(MONDAY, 14), label: 'School' }]);
});

test('freeIntervals returns the gaps between busy blocks', () => {
  const busy = [
    { start: at(MONDAY, 10), end: at(MONDAY, 11) },
    { start: at(MONDAY, 13), end: at(MONDAY, 14) },
  ];

  const free = freeIntervals(busy, at(MONDAY, 9), at(MONDAY, 15));

  assert.deepEqual(free, [
    { start: at(MONDAY, 9), end: at(MONDAY, 10) },
    { start: at(MONDAY, 11), end: at(MONDAY, 13) },
    { start: at(MONDAY, 14), end: at(MONDAY, 15) },
  ]);
});

test('planBackward puts the start-by time one corrected duration before the deadline', () => {
  const now = at(MONDAY, 16);

  const { departures } = planBackward({ tasks: [task()], busyBlocks: [], history: [], now });

  const expectedMinutes = Math.ceil(60 * DEFAULT_MULTIPLIER);
  assert.equal(departures.length, 1);
  assert.equal(departures[0].neededMin, expectedMinutes);
  assert.equal(departures[0].startBy, at(MONDAY, 22) - expectedMinutes * MIN);
  assert.equal(departures[0].shortByMin, 0);
});

test('planBackward pushes an earlier task back when a later one needs the same time', () => {
  const now = at(MONDAY, 12);
  const tasks = [
    task({ id: 'a', estimateMin: 80, dueAt: at(MONDAY, 22) }),
    task({ id: 'b', estimateMin: 80, dueAt: at(MONDAY, 21) }),
  ];

  const { departures } = planBackward({ tasks, busyBlocks: [], history: [], now });

  const byId = Object.fromEntries(departures.map((d) => [d.task.id, d]));
  assert.equal(byId.a.startBy, at(MONDAY, 20, 20));
  assert.equal(byId.b.startBy, at(MONDAY, 18, 40));
  assert.equal(departures[0].task.id, 'b', 'departures are ordered by start-by time');
});

test('planBackward schedules around busy blocks', () => {
  const now = at(MONDAY, 12);
  const busyBlocks = [{ label: 'Practice', days: [1], start: '18:00', end: '20:00' }];
  const tasks = [task({ estimateMin: 96, dueAt: at(MONDAY, 21) })];

  const { departures } = planBackward({ tasks, busyBlocks, history: [], now });

  assert.equal(departures[0].neededMin, 120);
  assert.equal(departures[0].startBy, at(MONDAY, 17));
  assert.deepEqual(departures[0].slices, [
    { start: at(MONDAY, 17), end: at(MONDAY, 18) },
    { start: at(MONDAY, 20), end: at(MONDAY, 21) },
  ]);
});

test('planBackward reports how many minutes short an impossible task is', () => {
  const now = at(MONDAY, 21, 30);
  const tasks = [task({ estimateMin: 80, dueAt: at(MONDAY, 22) })];

  const { departures, totalShortMin } = planBackward({ tasks, busyBlocks: [], history: [], now });

  assert.equal(departures[0].status, 'late');
  assert.equal(departures[0].shortByMin, 70);
  assert.equal(departures[0].startBy, now);
  assert.equal(totalShortMin, 70);
});

test('planBackward labels departures by how soon they must start', () => {
  const now = at(MONDAY, 12);
  const mk = (id, startHour, startMinute) =>
    task({ id, estimateMin: 8, dueAt: at(MONDAY, startHour, startMinute) + 10 * MIN });
  const tasks = [mk('lastCall', 12, 10), mk('boarding', 12, 45), mk('onTime', 18, 0)];

  const { departures, next } = planBackward({ tasks, busyBlocks: [], history: [], now });

  const status = Object.fromEntries(departures.map((d) => [d.task.id, d.status]));
  assert.deepEqual(status, { lastCall: 'last-call', boarding: 'boarding', onTime: 'on-time' });
  assert.equal(next.task.id, 'lastCall');
});

test('planBackward marks a task whose deadline already passed as missed', () => {
  const now = at(MONDAY, 23);

  const { departures } = planBackward({ tasks: [task()], busyBlocks: [], history: [], now });

  assert.equal(departures[0].status, 'missed');
});

test('planBackward leaves out finished tasks', () => {
  const now = at(MONDAY, 12);
  const tasks = [task({ id: 'done', status: 'done' }), task({ id: 'open' })];

  const { departures } = planBackward({ tasks, busyBlocks: [], history: [], now });

  assert.deepEqual(departures.map((d) => d.task.id), ['open']);
});

test('planBackward only counts the time left on a task already in progress', () => {
  const now = at(MONDAY, 18);
  const tasks = [task({ estimateMin: 80, status: 'active', startedAt: now - 40 * MIN })];

  const { departures } = planBackward({ tasks, busyBlocks: [], history: [], now });

  assert.equal(departures[0].neededMin, 60);
  assert.equal(departures[0].status, 'in-progress');
});

test('planBackward uses learned history to lengthen the plan', () => {
  const now = at(MONDAY, 12);
  const history = Array.from({ length: 4 }, () => entry('homework', 30, 60));

  const { departures } = planBackward({ tasks: [task()], busyBlocks: [], history, now });

  assert.equal(departures[0].multiplier, 1.75);
  assert.equal(departures[0].neededMin, 105);
  assert.equal(departures[0].startBy, at(MONDAY, 22) - 105 * MIN);
});

test('planBackward does not mutate its inputs', () => {
  const now = at(MONDAY, 12);
  const tasks = Object.freeze([Object.freeze(task())]);
  const history = Object.freeze([Object.freeze(entry('homework', 30, 45))]);
  const busyBlocks = Object.freeze([
    Object.freeze({ label: 'School', days: Object.freeze([1]), start: '07:30', end: '15:00' }),
  ]);

  assert.doesNotThrow(() => planBackward({ tasks, busyBlocks, history, now }));
});

test('planBackward returns an empty plan when there is nothing to do', () => {
  const plan = planBackward({ tasks: [], busyBlocks: [], history: [], now: at(MONDAY, 12) });

  assert.deepEqual(plan.departures, []);
  assert.equal(plan.next, null);
  assert.equal(plan.totalShortMin, 0);
  assert.ok(HOUR > 0);
});

test('planBackward keeps a running task reachable after its deadline passes', () => {
  const now = at(MONDAY, 23);
  const tasks = [task({ status: 'active', startedAt: now - 90 * MIN })];

  const { departures, next } = planBackward({ tasks, busyBlocks: [], history: [], now });

  assert.equal(departures[0].status, 'in-progress');
  assert.equal(next?.task.id, 't1', 'the running task must stay the next departure so it can be finished');
});

test('planBackward stays fast when a deadline is absurdly far away', () => {
  const now = at(MONDAY, 12);
  const busyBlocks = [{ label: 'Sleep', days: [0, 1, 2, 3, 4, 5, 6], start: '23:00', end: '06:30' }];
  const tasks = [task({ dueAt: new Date(12000, 0, 1).getTime() })];

  const started = performance.now();
  const { departures } = planBackward({ tasks, busyBlocks, history: [], now });

  assert.ok(performance.now() - started < 500, 'planning must not walk thousands of years of days');
  assert.equal(departures.length, 1);
});
