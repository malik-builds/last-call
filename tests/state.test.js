import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyState,
  validateTaskInput,
  addTask,
  removeTask,
  startTask,
  pauseTask,
  finishTask,
  clearFinished,
  updateBusyBlock,
  sanitizeState,
} from '../src/lib/state.js';

const MIN = 60_000;
const NOW = new Date(2026, 10, 16, 16, 0).getTime();
const draft = { title: 'Essay', category: 'homework', estimateMin: 30, dueAt: NOW + 180 * MIN };
const withTask = (id = 'a') => addTask(emptyState(), draft, id);

test('validateTaskInput accepts a complete task and trims the title', () => {
  const result = validateTaskInput({ ...draft, title: '  Essay  ', estimateMin: '30' }, NOW);

  assert.deepEqual(result, { ok: true, draft });
});

test('validateTaskInput rejects an empty title', () => {
  const result = validateTaskInput({ ...draft, title: '   ' }, NOW);

  assert.equal(result.ok, false);
  assert.match(result.error, /name/i);
});

test('validateTaskInput rejects a deadline in the past', () => {
  const result = validateTaskInput({ ...draft, dueAt: NOW - MIN }, NOW);

  assert.equal(result.ok, false);
  assert.match(result.error, /passed/i);
});

test('validateTaskInput rejects a missing or huge estimate', () => {
  assert.equal(validateTaskInput({ ...draft, estimateMin: '' }, NOW).ok, false);
  assert.equal(validateTaskInput({ ...draft, estimateMin: 5000 }, NOW).ok, false);
});

test('validateTaskInput falls back to "other" for an unknown category', () => {
  const result = validateTaskInput({ ...draft, category: 'hacking' }, NOW);

  assert.equal(result.draft.category, 'other');
});

test('addTask appends a todo task without changing the original state', () => {
  const before = emptyState();

  const after = addTask(before, draft, 'a');

  assert.equal(before.tasks.length, 0);
  assert.deepEqual(after.tasks, [{ ...draft, id: 'a', status: 'todo' }]);
});

test('startTask starts one timer and returns any other running task to waiting', () => {
  const two = addTask(withTask('a'), draft, 'b');

  const state = startTask(startTask(two, 'a', NOW), 'b', NOW + MIN);

  const byId = Object.fromEntries(state.tasks.map((task) => [task.id, task]));
  assert.equal(byId.a.status, 'todo');
  assert.equal(byId.b.status, 'active');
  assert.equal(byId.b.startedAt, NOW + MIN);
});

test('pauseTask puts a running task back to waiting', () => {
  const state = pauseTask(startTask(withTask(), 'a', NOW), 'a');

  assert.equal(state.tasks[0].status, 'todo');
});

test('finishTask marks the task done and records how long it really took', () => {
  const running = startTask(withTask(), 'a', NOW);

  const state = finishTask(running, 'a', NOW + 47 * MIN);

  assert.equal(state.tasks[0].status, 'done');
  assert.equal(state.tasks[0].actualMin, 47);
  assert.deepEqual(state.history, [
    { category: 'homework', title: 'Essay', estimateMin: 30, actualMin: 47, finishedAt: NOW + 47 * MIN },
  ]);
});

test('finishTask ignores a task that was never started', () => {
  const state = withTask();

  assert.equal(finishTask(state, 'a', NOW), state);
});

test('removeTask and clearFinished drop the right tasks', () => {
  const finished = finishTask(startTask(addTask(withTask('a'), draft, 'b'), 'a', NOW), 'a', NOW + MIN);

  assert.deepEqual(clearFinished(finished).tasks.map((task) => task.id), ['b']);
  assert.deepEqual(removeTask(finished, 'b').tasks.map((task) => task.id), ['a']);
});

test('updateBusyBlock changes valid times and refuses invalid ones', () => {
  const state = emptyState();

  const changed = updateBusyBlock(state, 'school', { end: '15:30' });
  const refused = updateBusyBlock(state, 'school', { end: '25:99' });

  assert.equal(changed.busyBlocks.find((block) => block.id === 'school').end, '15:30');
  assert.equal(refused, state);
});

test('sanitizeState returns defaults for garbage', () => {
  assert.deepEqual(sanitizeState('nope'), emptyState());
  assert.deepEqual(sanitizeState(null), emptyState());
});

test('sanitizeState drops malformed tasks and history but keeps good ones', () => {
  const raw = {
    tasks: [{ id: 'ok', title: 'Fine', category: 'chores', estimateMin: 10, dueAt: NOW, status: 'todo' }, { id: 7 }, null],
    history: [{ category: 'chores', estimateMin: 10, actualMin: 12 }, { estimateMin: -1, actualMin: 3 }],
    busyBlocks: 'broken',
  };

  const state = sanitizeState(raw);

  assert.deepEqual(state.tasks.map((task) => task.id), ['ok']);
  assert.equal(state.history.length, 1);
  assert.deepEqual(state.busyBlocks, emptyState().busyBlocks);
});

test('sanitizeState resets an active task that has no start time', () => {
  const raw = { tasks: [{ id: 'x', title: 'T', estimateMin: 10, dueAt: NOW, status: 'active' }] };

  assert.equal(sanitizeState(raw).tasks[0].status, 'todo');
});

test('validateTaskInput rejects a deadline more than a year away', () => {
  const result = validateTaskInput({ ...draft, dueAt: new Date(12000, 0, 1).getTime() }, NOW);

  assert.equal(result.ok, false);
  assert.match(result.error, /year/i);
});

test('sanitizeState drops saved tasks with a deadline too far away to plan', () => {
  const raw = {
    tasks: [
      { id: 'far', title: 'T', estimateMin: 10, dueAt: new Date(12000, 0, 1).getTime(), status: 'todo' },
      { id: 'near', title: 'T', estimateMin: 10, dueAt: NOW + MIN, status: 'todo' },
    ],
  };

  assert.deepEqual(sanitizeState(raw, NOW).tasks.map((task) => task.id), ['near']);
});

test('startTask on a finished task changes nothing', () => {
  const finished = finishTask(startTask(addTask(withTask('a'), draft, 'b'), 'a', NOW), 'a', NOW + MIN);
  const running = startTask(finished, 'b', NOW + 2 * MIN);

  assert.equal(startTask(running, 'a', NOW + 3 * MIN), running);
});
