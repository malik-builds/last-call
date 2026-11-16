/** A believable school week, so the board can be explored without typing anything in. */

import { emptyState } from './state.js';

const HOUR_MS = 3_600_000;
/** After this hour the sample evening moves to tomorrow, so it never loads already late. */
const EVENING_CUTOFF_HOUR = 18;

/** [category, title, estimate, actual] — two weeks of timed work. */
const PAST_SESSIONS = Object.freeze([
  ['homework', 'Algebra worksheet', 30, 44],
  ['homework', 'Chem lab questions', 25, 41],
  ['homework', 'Spanish conjugations', 20, 27],
  ['homework', 'History reading notes', 40, 63],
  ['studying', 'ACT math section', 45, 58],
  ['studying', 'Bio flashcards', 20, 24],
  ['studying', 'ACT reading section', 35, 47],
  ['project', 'Science fair slides', 60, 118],
  ['project', 'English group poster', 45, 80],
  ['chores', 'Clean room', 30, 24],
  ['chores', 'Dishes', 15, 14],
]);

/** [category, title, estimate, days after the sample evening, hour, minute] */
const UPCOMING = Object.freeze([
  ['homework', 'Math problem set', 40, 0, 21, 0],
  ['studying', 'Bio quiz review', 30, 0, 21, 30],
  ['chores', 'Laundry', 20, 0, 22, 0],
  ['homework', 'English essay draft', 90, 1, 8, 0],
  ['project', 'Robotics pitch deck', 60, 2, 22, 0],
]);

/**
 * @param {number} now
 * @returns {{ tasks: object[], history: object[], busyBlocks: object[] }}
 */
export function buildSampleState(now) {
  const today = new Date(now);
  const dayShift = today.getHours() < EVENING_CUTOFF_HOUR ? 0 : 1;
  const dueOn = (days, hour, minute) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + dayShift + days, hour, minute).getTime();

  const history = PAST_SESSIONS.map(([category, title, estimateMin, actualMin], index) => ({
    category,
    title,
    estimateMin,
    actualMin,
    finishedAt: now - (PAST_SESSIONS.length - index) * 26 * HOUR_MS,
  }));

  const tasks = UPCOMING.map(([category, title, estimateMin, days, hour, minute], index) => ({
    id: `sample-${index}`,
    title,
    category,
    estimateMin,
    dueAt: dueOn(days, hour, minute),
    status: 'todo',
  }));

  return { ...emptyState(), tasks, history };
}
