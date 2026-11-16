import { el, statusChip } from './dom.js';
import { CATEGORIES } from '../lib/state.js';
import { expandBusy } from '../lib/engine.js';
import { formatClock, formatDay, formatDuration } from '../lib/time.js';

const HOUR_MS = 3_600_000;
const TRACK_HOURS = 24;
const TICK_EVERY_HOURS = 3;
const MIN_LABEL_WIDTH_PERCENT = 9;

const categoryLabel = (id) => CATEGORIES.find((category) => category.id === id)?.label ?? 'Other';

const cell = (label, className, ...children) =>
  el('td', { class: className, data: { label } }, ...children);

const departureRow = (departure, index, now, hasActive) => {
  const { task, status, startBy, neededMin, multiplier, shortByMin } = departure;
  const isActive = task.status === 'active';
  const hasNoStartTime = shortByMin > 0 || status === 'missed';
  const startText = isActive ? 'Running' : hasNoStartTime ? '— —' : formatClock(startBy);
  const startNote = isActive
    ? `since ${formatClock(task.startedAt)}`
    : status === 'missed'
      ? 'Deadline passed'
      : shortByMin > 0
        ? `${formatDuration(shortByMin)} short`
        : formatDay(startBy, now);

  return el(
    'tr',
    { class: `is-${status}`, vars: { '--row': index } },
    el('td', { class: 'cell-status' }, statusChip(status)),
    el(
      'td',
      { class: 'cell-task' },
      el('strong', { text: task.title }),
      el('span', { text: categoryLabel(task.category) }),
    ),
    cell('Due', 'cell-due', formatClock(task.dueAt), el('span', { class: 'cell-sub', text: formatDay(task.dueAt, now) })),
    cell('You said', 'cell-said', formatDuration(task.estimateMin)),
    cell(
      'Really',
      'cell-real',
      el('strong', { text: formatDuration(neededMin) }),
      el('span', { class: 'cell-sub', text: isActive ? 'left to go' : `×${multiplier.toFixed(2)}` }),
    ),
    cell('Start by', 'cell-start', startText, el('span', { class: 'cell-sub', text: startNote })),
    el(
      'td',
      { class: 'cell-actions' },
      !isActive &&
        !hasActive &&
        el('button', { class: 'row-button', type: 'button', data: { action: 'start', id: task.id } }, 'Start'),
      el(
        'button',
        {
          class: 'row-button is-quiet',
          type: 'button',
          'aria-label': `Remove ${task.title}`,
          data: { action: 'remove', id: task.id },
        },
        '\u2715',
      ),
    ),
  );
};

const doneRow = (task, index, now) => {
  const gap = task.actualMin - task.estimateMin;
  const verdict = gap > 0 ? `${formatDuration(gap)} over` : gap < 0 ? `${formatDuration(-gap)} under` : 'spot on';
  return el(
    'tr',
    { class: 'is-done', vars: { '--row': index } },
    el('td', { class: 'cell-status' }, statusChip('done')),
    el(
      'td',
      { class: 'cell-task' },
      el('strong', { text: task.title }),
      el('span', { text: categoryLabel(task.category) }),
    ),
    cell('Due', 'cell-due', formatClock(task.dueAt), el('span', { class: 'cell-sub', text: formatDay(task.dueAt, now) })),
    cell('You said', 'cell-said', formatDuration(task.estimateMin)),
    cell(
      'Really',
      'cell-real',
      el('strong', { text: formatDuration(task.actualMin ?? 0) }),
      el('span', { class: 'cell-sub', text: verdict }),
    ),
    cell('Start by', 'cell-start', 'Done'),
    el(
      'td',
      { class: 'cell-actions' },
      el(
        'button',
        {
          class: 'row-button is-quiet',
          type: 'button',
          'aria-label': `Remove ${task.title}`,
          data: { action: 'remove', id: task.id },
        },
        '\u2715',
      ),
    ),
  );
};

const summaryText = (plan, openCount) => {
  if (openCount === 0) return 'No departures scheduled.';
  if (plan.totalShortMin > 0) {
    return `This plan does not fit. You are ${formatDuration(plan.totalShortMin)} short. Cut or shrink something.`;
  }
  return `${openCount} on the board. Everything still fits if you start on time.`;
};

/**
 * @param {{ rows: HTMLElement, summary: HTMLElement, clearDone: HTMLElement }} parts
 * @param {{ departures: object[], totalShortMin: number }} plan
 * @param {{ tasks: object[] }} state
 * @param {number} now
 * @param {boolean} [animate] replay the row flip; off for quiet once-a-minute refreshes
 */
export function renderBoard(parts, plan, state, now, animate = true) {
  parts.rows.classList.toggle('is-settled', !animate);
  const done = state.tasks.filter((task) => task.status === 'done');
  const hasActive = state.tasks.some((task) => task.status === 'active');
  const openRows = plan.departures.map((departure, index) => departureRow(departure, index, now, hasActive));
  const doneRows = done.map((task, index) => doneRow(task, openRows.length + index, now));

  parts.summary.textContent = summaryText(plan, plan.departures.length);
  parts.summary.classList.toggle('is-short', plan.totalShortMin > 0);
  parts.clearDone.hidden = done.length === 0;

  if (openRows.length + doneRows.length === 0) {
    const empty = el(
      'tr',
      { class: 'board-empty' },
      el('td', { colspan: 7, text: 'The board is empty. Add a departure below and it will show up here with a start-by time.' }),
    );
    parts.rows.replaceChildren(empty);
    return;
  }
  parts.rows.replaceChildren(...openRows, ...doneRows);
}

const percent = (ms, windowStart, windowMs) => ((ms - windowStart) / windowMs) * 100;

/**
 * Draw the next 24 hours: when you are busy and when the plan has you working.
 * @param {HTMLElement} container
 * @param {{ departures: object[] }} plan
 * @param {readonly object[]} busyBlocks
 * @param {number} now
 */
export function renderTrack(container, plan, busyBlocks, now) {
  const windowMs = TRACK_HOURS * HOUR_MS;
  const windowEnd = now + windowMs;
  const place = (start, end) => ({
    '--x': percent(Math.max(start, now), now, windowMs).toFixed(3),
    '--w': (percent(Math.min(end, windowEnd), now, windowMs) - percent(Math.max(start, now), now, windowMs)).toFixed(3),
  });

  const busy = expandBusy(busyBlocks, now, windowEnd).map((block) => {
    const vars = place(block.start, block.end);
    const label = Number(vars['--w']) >= MIN_LABEL_WIDTH_PERCENT ? el('span', { text: block.label }) : null;
    return el('div', { class: 'track-block is-busy', vars, title: block.label }, label);
  });

  const firstTick = new Date(now);
  firstTick.setMinutes(0, 0, 0);
  const ticks = [];
  for (let tick = firstTick.getTime() + HOUR_MS; tick < windowEnd; tick += HOUR_MS) {
    if (new Date(tick).getHours() % TICK_EVERY_HOURS !== 0) continue;
    const label = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(tick));
    ticks.push(el('div', { class: 'track-tick', vars: { '--x': percent(tick, now, windowMs).toFixed(3) } }, el('span', { text: label })));
  }

  const work = plan.departures.flatMap((departure) =>
    departure.slices
      .filter((slice) => slice.start < windowEnd && slice.end > now)
      .map((slice) =>
        el('div', {
          class: `track-block is-work is-${departure.status}`,
          vars: place(slice.start, slice.end),
          title: `${departure.task.title}: ${formatClock(slice.start)} to ${formatClock(slice.end)}`,
        }),
      ),
  );

  container.replaceChildren(...busy, ...ticks, ...work);
}
