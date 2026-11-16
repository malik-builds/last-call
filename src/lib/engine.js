/**
 * Last Call scheduling engine. Pure functions only: no DOM, no storage, no clock.
 *
 * The idea: schedule every open task as LATE as it can possibly go and still
 * meet its deadline, using how long tasks really take (not the estimate).
 * The start of that latest slot is the task's "start by" time.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Buffer applied before the app has timed anything. */
export const DEFAULT_MULTIPLIER = 1.25;
export const MIN_MULTIPLIER = 0.6;
export const MAX_MULTIPLIER = 3;

/** How many "imaginary" default-ratio samples the prior counts for. */
const PRIOR_WEIGHT = 2;
/** Only the most recent timings count, so the app follows you as you change. */
const HISTORY_WINDOW = 8;
/** A task in progress always needs at least this much more time. */
const MIN_REMAINING_MIN = 5;

/** Never plan further ahead than this, however far away a deadline claims to be. */
export const MAX_HORIZON_DAYS = 366;

export const LAST_CALL_WITHIN_MIN = 15;
export const BOARDING_WITHIN_MIN = 60;

/**
 * @typedef {{ category: string, estimateMin: number, actualMin: number }} HistoryEntry
 * @typedef {{ label: string, days: number[], start: string, end: string }} BusyBlock
 * @typedef {{ start: number, end: number, label?: string }} Interval
 * @typedef {{ id: string, title: string, category: string, estimateMin: number,
 *   dueAt: number, status: 'todo'|'active'|'done', startedAt?: number }} Task
 * @typedef {'missed'|'late'|'in-progress'|'last-call'|'boarding'|'on-time'} DepartureStatus
 * @typedef {{ task: Task, multiplier: number, neededMin: number, startBy: number,
 *   slices: Interval[], shortByMin: number, status: DepartureStatus }} Departure
 */

const isUsableEntry = (entry) =>
  Number.isFinite(entry?.estimateMin) &&
  Number.isFinite(entry?.actualMin) &&
  entry.estimateMin > 0 &&
  entry.actualMin > 0;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const roundTo2 = (value) => Math.round(value * 100) / 100;

/**
 * How much longer than the estimate this kind of task really takes.
 * Blends recent timings with a default so one odd session cannot swing the plan.
 * @param {readonly HistoryEntry[]} history
 * @param {string} category
 * @returns {number}
 */
export function multiplierFor(history, category) {
  const usable = history.filter(isUsableEntry);
  const sameCategory = usable.filter((entry) => entry.category === category);
  const pool = (sameCategory.length > 0 ? sameCategory : usable).slice(-HISTORY_WINDOW);
  if (pool.length === 0) return DEFAULT_MULTIPLIER;

  // Clamp each timing so one accidental tap on "Done" cannot wreck the average.
  const ratioOf = (entry) => clamp(entry.actualMin / entry.estimateMin, MIN_MULTIPLIER, MAX_MULTIPLIER);
  const ratioSum = pool.reduce((sum, entry) => sum + ratioOf(entry), 0);
  const blended = (PRIOR_WEIGHT * DEFAULT_MULTIPLIER + ratioSum) / (PRIOR_WEIGHT + pool.length);
  return roundTo2(clamp(blended, MIN_MULTIPLIER, MAX_MULTIPLIER));
}

const parseClock = (clock) => {
  const [hours, minutes] = String(clock).split(':').map(Number);
  return Number.isInteger(hours) && Number.isInteger(minutes) ? { hours, minutes } : null;
};

const mergeIntervals = (intervals) => {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  return sorted.reduce((merged, current) => {
    const previous = merged[merged.length - 1];
    if (!previous || current.start > previous.end) return [...merged, current];
    const label =
      previous.label === current.label ? previous.label : `${previous.label} + ${current.label}`;
    const joined = { start: previous.start, end: Math.max(previous.end, current.end), label };
    return [...merged.slice(0, -1), joined];
  }, []);
};

/**
 * Turn weekly busy blocks ("School, weekdays 07:30-15:00") into real intervals
 * inside a window. Blocks that end before they start run past midnight.
 * @param {readonly BusyBlock[]} blocks
 * @param {number} fromMs
 * @param {number} toMs
 * @returns {Interval[]}
 */
export function expandBusy(blocks, fromMs, toMs) {
  if (!(toMs > fromMs)) return [];
  const first = new Date(fromMs);
  // Start one day early so an overnight block from yesterday is still seen.
  const cursor = new Date(first.getFullYear(), first.getMonth(), first.getDate() - 1);
  const intervals = [];

  for (; cursor.getTime() <= toMs; cursor.setDate(cursor.getDate() + 1)) {
    const [year, month, date, weekday] = [
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate(),
      cursor.getDay(),
    ];
    for (const block of blocks) {
      const startClock = parseClock(block.start);
      const endClock = parseClock(block.end);
      if (!startClock || !endClock || !block.days.includes(weekday)) continue;

      const start = new Date(year, month, date, startClock.hours, startClock.minutes).getTime();
      const sameDayEnd = new Date(year, month, date, endClock.hours, endClock.minutes).getTime();
      const end =
        sameDayEnd > start
          ? sameDayEnd
          : new Date(year, month, date + 1, endClock.hours, endClock.minutes).getTime();

      const clipped = { start: Math.max(start, fromMs), end: Math.min(end, toMs), label: block.label };
      if (clipped.end > clipped.start) intervals.push(clipped);
    }
  }
  return mergeIntervals(intervals);
}

/**
 * The gaps between busy intervals inside a window.
 * @param {readonly Interval[]} busy sorted, non-overlapping
 * @param {number} fromMs
 * @param {number} toMs
 * @returns {Interval[]}
 */
export function freeIntervals(busy, fromMs, toMs) {
  const free = [];
  let cursor = fromMs;
  for (const block of busy) {
    if (block.start > cursor) free.push({ start: cursor, end: Math.min(block.start, toMs) });
    cursor = Math.max(cursor, block.end);
    if (cursor >= toMs) break;
  }
  if (cursor < toMs) free.push({ start: cursor, end: toMs });
  return free.filter((gap) => gap.end > gap.start);
}

/** Minutes the task still needs, after correcting the estimate. */
const neededMinutes = (task, multiplier, now) => {
  const corrected = Math.ceil(task.estimateMin * multiplier);
  if (task.status !== 'active' || !Number.isFinite(task.startedAt)) return corrected;
  const elapsedMin = Math.floor((now - task.startedAt) / MINUTE_MS);
  return Math.max(MIN_REMAINING_MIN, corrected - elapsedMin);
};

/** Fill `minutes` of free time, working backward from `limit`. */
const allocateBackward = (free, limit, minutes) => {
  let remainingMs = minutes * MINUTE_MS;
  const slices = [];
  for (let index = free.length - 1; index >= 0 && remainingMs > 0; index -= 1) {
    const sliceEnd = Math.min(free[index].end, limit);
    const available = sliceEnd - free[index].start;
    if (available <= 0) continue;
    const taken = Math.min(available, remainingMs);
    slices.unshift({ start: sliceEnd - taken, end: sliceEnd });
    remainingMs -= taken;
  }
  return { slices, shortByMin: Math.ceil(remainingMs / MINUTE_MS) };
};

const statusOf = (task, startBy, shortByMin, now) => {
  if (task.status === 'active') return 'in-progress';
  if (shortByMin > 0) return 'late';
  const slackMin = (startBy - now) / MINUTE_MS;
  if (slackMin <= LAST_CALL_WITHIN_MIN) return 'last-call';
  if (slackMin <= BOARDING_WITHIN_MIN) return 'boarding';
  return 'on-time';
};

/**
 * Build the departure board: every open task with its latest safe start time.
 * @param {{ tasks: readonly Task[], busyBlocks: readonly BusyBlock[],
 *   history: readonly HistoryEntry[], now: number }} input
 * @returns {{ departures: Departure[], next: Departure|null, totalShortMin: number }}
 */
export function planBackward({ tasks, busyBlocks, history, now }) {
  const open = tasks.filter((task) => task.status !== 'done');
  const withNeeds = open.map((task) => {
    const multiplier = multiplierFor(history, task.category);
    return { task, multiplier, neededMin: neededMinutes(task, multiplier, now) };
  });

  const missed = withNeeds
    .filter(({ task }) => task.dueAt <= now)
    .map((item) => ({
      ...item,
      startBy: item.task.dueAt,
      slices: [],
      shortByMin: item.neededMin,
      // A timer that is still running must stay finishable after its deadline.
      status: item.task.status === 'active' ? 'in-progress' : 'missed',
    }));

  const upcoming = withNeeds
    .filter(({ task }) => task.dueAt > now)
    .sort((a, b) => b.task.dueAt - a.task.dueAt);

  const furthestDue = upcoming.length > 0 ? upcoming[0].task.dueAt : now;
  const horizon = Math.min(furthestDue, now + MAX_HORIZON_DAYS * DAY_MS);
  const free = freeIntervals(expandBusy(busyBlocks, now, horizon), now, horizon);

  // Latest deadline first: each task must finish before the one after it starts.
  const { planned } = upcoming.reduce(
    (state, item) => {
      const limit = Math.min(item.task.dueAt, state.cursor);
      const { slices, shortByMin } = allocateBackward(free, limit, item.neededMin);
      const startBy = shortByMin > 0 || slices.length === 0 ? now : slices[0].start;
      const departure = {
        ...item,
        startBy,
        slices,
        shortByMin,
        status: statusOf(item.task, startBy, shortByMin, now),
      };
      return { cursor: startBy, planned: [...state.planned, departure] };
    },
    { cursor: Number.POSITIVE_INFINITY, planned: [] },
  );

  const departures = [...missed, ...planned].sort(
    (a, b) => a.startBy - b.startBy || a.task.dueAt - b.task.dueAt,
  );
  const active = departures.find((departure) => departure.task.status === 'active');
  const next = active ?? departures.find((departure) => departure.status !== 'missed') ?? null;
  const totalShortMin = planned.reduce((sum, departure) => sum + departure.shortByMin, 0);

  return { departures, next, totalShortMin };
}

export const TIME = Object.freeze({ MINUTE_MS, DAY_MS });
