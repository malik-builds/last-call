/**
 * App state and the pure transitions between states.
 * Every function returns a new state; nothing here mutates its arguments.
 */

const MINUTE_MS = 60_000;

export const CATEGORIES = Object.freeze([
  { id: 'homework', label: 'Homework' },
  { id: 'studying', label: 'Studying' },
  { id: 'project', label: 'Project' },
  { id: 'chores', label: 'Chores' },
  { id: 'other', label: 'Other' },
]);

const DAY_MS = 24 * 60 * MINUTE_MS;

export const LIMITS = Object.freeze({
  /** Deadlines further out than this are typos, and planning them would be slow. */
  DUE_MAX_DAYS: 365,
  TITLE_MAX: 60,
  ESTIMATE_MIN: 1,
  ESTIMATE_MAX: 600,
  HISTORY_MAX: 200,
});

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];

export const DEFAULT_BUSY_BLOCKS = Object.freeze([
  Object.freeze({ id: 'school', label: 'School', days: WEEKDAYS, start: '07:30', end: '15:00' }),
  Object.freeze({ id: 'sleep', label: 'Sleep', days: EVERY_DAY, start: '23:00', end: '06:30' }),
]);

/** @returns {{ tasks: object[], history: object[], busyBlocks: object[] }} */
export const emptyState = () => ({
  tasks: [],
  history: [],
  busyBlocks: DEFAULT_BUSY_BLOCKS.map((block) => ({ ...block, days: [...block.days] })),
});

const CATEGORY_IDS = CATEGORIES.map((category) => category.id);
const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Check the "add a departure" form. Returns either a clean task draft or
 * a message the person can act on.
 * @param {{ title: unknown, category: unknown, estimateMin: unknown, dueAt: unknown }} input
 * @param {number} now
 * @returns {{ ok: true, draft: object } | { ok: false, error: string }}
 */
export function validateTaskInput(input, now) {
  const title = String(input.title ?? '').trim().slice(0, LIMITS.TITLE_MAX);
  const estimateMin = Math.round(Number(input.estimateMin));
  const dueAt = Number(input.dueAt);
  const category = CATEGORY_IDS.includes(input.category) ? input.category : 'other';

  if (title.length === 0) return { ok: false, error: 'Give it a name so you know what it is.' };
  if (!Number.isFinite(estimateMin) || estimateMin < LIMITS.ESTIMATE_MIN) {
    return { ok: false, error: 'How many minutes do you think it will take?' };
  }
  if (estimateMin > LIMITS.ESTIMATE_MAX) {
    return { ok: false, error: 'That is over 10 hours. Split it into smaller pieces.' };
  }
  if (!Number.isFinite(dueAt)) return { ok: false, error: 'Pick when it is due.' };
  if (dueAt <= now) return { ok: false, error: 'That deadline already passed. Pick a later time.' };
  if (dueAt > now + LIMITS.DUE_MAX_DAYS * DAY_MS) {
    return { ok: false, error: 'That is more than a year away. Check the year on the due date.' };
  }

  return { ok: true, draft: { title, category, estimateMin, dueAt } };
}

export function addTask(state, draft, id) {
  const task = { ...draft, id, status: 'todo' };
  return { ...state, tasks: [...state.tasks, task] };
}

export function removeTask(state, id) {
  return { ...state, tasks: state.tasks.filter((task) => task.id !== id) };
}

/** Start the timer on one task. Any other running task goes back to waiting. */
export function startTask(state, id, now) {
  const target = state.tasks.find((task) => task.id === id);
  if (!target || target.status === 'done') return state;
  const tasks = state.tasks.map((task) => {
    if (task.id === id && task.status !== 'done') return { ...task, status: 'active', startedAt: now };
    if (task.status === 'active') return { ...task, status: 'todo', startedAt: undefined };
    return task;
  });
  return { ...state, tasks };
}

export function pauseTask(state, id) {
  const tasks = state.tasks.map((task) =>
    task.id === id && task.status === 'active' ? { ...task, status: 'todo', startedAt: undefined } : task,
  );
  return { ...state, tasks };
}

/** Stop the timer, mark the task done, and remember how long it really took. */
export function finishTask(state, id, now) {
  const task = state.tasks.find((candidate) => candidate.id === id);
  if (!task || task.status !== 'active' || !Number.isFinite(task.startedAt)) return state;

  const actualMin = Math.max(1, Math.round((now - task.startedAt) / MINUTE_MS));
  const entry = {
    category: task.category,
    title: task.title,
    estimateMin: task.estimateMin,
    actualMin,
    finishedAt: now,
  };
  const tasks = state.tasks.map((candidate) =>
    candidate.id === id ? { ...candidate, status: 'done', actualMin, finishedAt: now } : candidate,
  );
  return { ...state, tasks, history: [...state.history, entry].slice(-LIMITS.HISTORY_MAX) };
}

export function clearFinished(state) {
  return { ...state, tasks: state.tasks.filter((task) => task.status !== 'done') };
}

export function updateBusyBlock(state, id, changes) {
  const isValidClock = (value) => value === undefined || CLOCK_PATTERN.test(value);
  if (!isValidClock(changes.start) || !isValidClock(changes.end)) return state;
  const busyBlocks = state.busyBlocks.map((block) => (block.id === id ? { ...block, ...changes } : block));
  return { ...state, busyBlocks };
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const cleanTask = (raw) => {
  if (!isPlainObject(raw) || typeof raw.id !== 'string') return null;
  const estimateMin = Number(raw.estimateMin);
  const dueAt = Number(raw.dueAt);
  if (!Number.isFinite(estimateMin) || estimateMin <= 0 || !Number.isFinite(dueAt)) return null;
  const status = ['todo', 'active', 'done'].includes(raw.status) ? raw.status : 'todo';
  const startedAt = Number.isFinite(raw.startedAt) ? raw.startedAt : undefined;
  return {
    id: raw.id,
    title: String(raw.title ?? 'Untitled').slice(0, LIMITS.TITLE_MAX),
    category: CATEGORY_IDS.includes(raw.category) ? raw.category : 'other',
    estimateMin,
    dueAt,
    status: status === 'active' && startedAt === undefined ? 'todo' : status,
    startedAt,
    actualMin: Number.isFinite(raw.actualMin) ? raw.actualMin : undefined,
    finishedAt: Number.isFinite(raw.finishedAt) ? raw.finishedAt : undefined,
  };
};

const cleanEntry = (raw) => {
  if (!isPlainObject(raw)) return null;
  const estimateMin = Number(raw.estimateMin);
  const actualMin = Number(raw.actualMin);
  if (!(estimateMin > 0) || !(actualMin > 0)) return null;
  return {
    category: CATEGORY_IDS.includes(raw.category) ? raw.category : 'other',
    title: String(raw.title ?? '').slice(0, LIMITS.TITLE_MAX),
    estimateMin,
    actualMin,
    finishedAt: Number.isFinite(raw.finishedAt) ? raw.finishedAt : 0,
  };
};

const cleanBlock = (raw) => {
  if (!isPlainObject(raw) || typeof raw.id !== 'string') return null;
  if (!CLOCK_PATTERN.test(raw.start) || !CLOCK_PATTERN.test(raw.end) || !Array.isArray(raw.days)) return null;
  const days = raw.days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return { id: raw.id, label: String(raw.label ?? 'Busy').slice(0, 24), days, start: raw.start, end: raw.end };
};

/**
 * Saved data comes from storage, which anything could have edited.
 * Keep only what is well-formed and fall back to defaults for the rest.
 * @param {unknown} raw
 * @param {number} [now]
 */
export function sanitizeState(raw, now = Date.now()) {
  const base = emptyState();
  if (!isPlainObject(raw)) return base;
  const keep = (list, clean) => (Array.isArray(list) ? list.map(clean).filter(Boolean) : null);
  const busyBlocks = keep(raw.busyBlocks, cleanBlock);
  const latestDue = now + LIMITS.DUE_MAX_DAYS * DAY_MS;
  const tasks = keep(raw.tasks, cleanTask)?.filter((task) => task.dueAt <= latestDue);
  return {
    tasks: tasks ?? base.tasks,
    history: (keep(raw.history, cleanEntry) ?? base.history).slice(-LIMITS.HISTORY_MAX),
    busyBlocks: busyBlocks && busyBlocks.length > 0 ? busyBlocks : base.busyBlocks,
  };
}
