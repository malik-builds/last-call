import { el } from './dom.js';
import { CATEGORIES } from '../lib/state.js';
import { DEFAULT_MULTIPLIER, multiplierFor } from '../lib/engine.js';
import { formatDuration } from '../lib/time.js';

/** Bars are drawn against this many times the estimate. */
const BAR_SCALE = 2.5;
const SAMPLE_ESTIMATE_MIN = 30;

const reportRow = (category, entries, history) => {
  const multiplier = multiplierFor(history, category.id);
  const isOver = multiplier > 1.05;
  const isUnder = multiplier < 0.95;
  const real = Math.round(SAMPLE_ESTIMATE_MIN * multiplier);
  const note = isOver
    ? `Say ${formatDuration(SAMPLE_ESTIMATE_MIN)}, plan for ${formatDuration(real)}.`
    : isUnder
      ? `You finish these faster than you think. ${formatDuration(SAMPLE_ESTIMATE_MIN)} is really ${formatDuration(real)}.`
      : 'Your estimates here are honest.';

  return el(
    'li',
    { class: 'report-row' },
    el('span', { class: 'report-kind', text: category.label }),
    el('span', { class: `report-factor ${isOver ? 'is-over' : ''}`.trim(), text: `×${multiplier.toFixed(2)}` }),
    el(
      'div',
      { class: 'report-bars', role: 'img', 'aria-label': `${category.label}: real time is ${multiplier.toFixed(2)} times your estimate` },
      el('div', { class: 'report-bar is-said', vars: { '--fill': (1 / BAR_SCALE).toFixed(3) } }),
      el('div', {
        class: `report-bar is-real ${isUnder ? 'is-under' : ''}`.trim(),
        vars: { '--fill': Math.min(1, multiplier / BAR_SCALE).toFixed(3) },
      }),
    ),
    el('span', { class: 'report-note', text: `${note} Based on ${entries.length} timed ${entries.length === 1 ? 'task' : 'tasks'}.` }),
  );
};

/**
 * @param {HTMLElement} container
 * @param {readonly object[]} history
 */
export function renderReport(container, history) {
  const rows = CATEGORIES.map((category) => ({
    category,
    entries: history.filter((entry) => entry.category === category.id),
  })).filter(({ entries }) => entries.length > 0);

  if (rows.length === 0) {
    const buffer = Math.round((DEFAULT_MULTIPLIER - 1) * 100);
    container.replaceChildren(
      el('p', {
        class: 'report-empty',
        text: `Nothing timed yet. Start a task, hit done when you finish, and this fills in with how long things really take you. Until then every plan gets a ${buffer}% buffer.`,
      }),
    );
    return;
  }
  container.replaceChildren(
    el('ul', { class: 'report-list' }, ...rows.map(({ category, entries }) => reportRow(category, entries, history))),
  );
}

/**
 * @param {HTMLElement} container
 * @param {readonly object[]} busyBlocks
 */
export function renderHours(container, busyBlocks) {
  const timeField = (block, edge, label) =>
    el(
      'label',
      { class: 'field' },
      el('span', { text: label }),
      el('input', { type: 'time', value: block[edge], data: { action: 'busy', id: block.id, edge } }),
    );
  container.replaceChildren(
    ...busyBlocks.map((block) =>
      el(
        'div',
        { class: 'hours-row' },
        el('strong', { text: block.label }),
        timeField(block, 'start', 'From'),
        timeField(block, 'end', 'Until'),
      ),
    ),
  );
}
