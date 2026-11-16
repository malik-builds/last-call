import { planBackward, multiplierFor } from './lib/engine.js';
import {
  CATEGORIES,
  addTask,
  clearFinished,
  emptyState,
  finishTask,
  pauseTask,
  removeTask,
  startTask,
  updateBusyBlock,
  validateTaskInput,
} from './lib/state.js';
import { buildSampleState } from './lib/sample.js';
import { loadState, saveState } from './lib/store.js';
import { formatClock, formatDuration, toInputValue } from './lib/time.js';
import { el } from './ui/dom.js';
import { renderHero, tickHero } from './ui/hero.js';
import { renderBoard, renderTrack } from './ui/board.js';
import { renderHours, renderReport } from './ui/report.js';

const TICK_MS = 1000;
const MINUTE_MS = 60_000;
const NOTICE_MS = 9000;
const DEFAULT_DUE_HOUR = 22;

const $ = (id) => document.getElementById(id);
const view = {
  clock: $('clock'),
  notice: $('notice'),
  hero: $('hero'),
  rows: $('board-rows'),
  summary: $('board-summary'),
  clearDone: $('clear-done'),
  track: $('track'),
  report: $('report'),
  hours: $('hours'),
  form: $('add-form'),
  formError: $('form-error'),
  title: $('task-title'),
  category: $('task-category'),
  due: $('task-due'),
  estimate: $('task-estimate'),
};

let state = emptyState();
let lastSignature = '';
let noticeTimer = 0;

const planAt = (now) =>
  planBackward({ tasks: state.tasks, busyBlocks: state.busyBlocks, history: state.history, now });

/**
 * Changes when something a person can see changes. The minute is part of it so
 * the 24-hour track and the Today/Tomorrow labels never go stale.
 */
const signatureOf = (plan, now) =>
  [
    Math.floor(now / MINUTE_MS),
    ...plan.departures.map((d) =>
      [d.task.id, d.status, Math.floor(d.startBy / MINUTE_MS), d.neededMin, d.shortByMin].join(':'),
    ),
  ].join('|');

/** Remember what had focus before a rebuild; the element itself is about to be destroyed. */
function captureFocus() {
  const focused = document.activeElement;
  const { action, id } = focused?.dataset ?? {};
  const wasInBoard = view.hero.contains(focused) || view.rows.contains(focused);
  return { action, id, wasInBoard };
}

/** Put focus back on the same control, or on the hero's main action if it is gone. */
function restoreFocus({ action, id, wasInBoard }) {
  if (!wasInBoard || document.activeElement !== document.body) return;
  const twin = [...document.querySelectorAll('#hero button, #board-rows button')].find(
    (button) => button.dataset.action === action && button.dataset.id === id,
  );
  const fallback = view.hero.querySelector('button') ?? view.hero.querySelector('h1');
  const target = twin ?? fallback;
  if (!target) return;
  if (target.tagName === 'H1') target.setAttribute('tabindex', '-1');
  target.focus();
}

function showNotice(message) {
  window.clearTimeout(noticeTimer);
  view.notice.textContent = message;
  view.notice.hidden = false;
  noticeTimer = window.setTimeout(() => {
    view.notice.hidden = true;
  }, NOTICE_MS);
}

/**
 * @param {{ quiet?: boolean }} [options] quiet = a background refresh: no row
 *   animation, and the report (which only changes with history) is left alone.
 */
function render({ quiet = false } = {}) {
  const now = Date.now();
  const plan = planAt(now);
  const focus = captureFocus();
  lastSignature = signatureOf(plan, now);
  view.clock.textContent = formatClock(now);
  renderHero(view.hero, plan, state, now);
  renderBoard({ rows: view.rows, summary: view.summary, clearDone: view.clearDone }, plan, state, now, !quiet);
  renderTrack(view.track, plan, state.busyBlocks, now);
  if (!quiet) renderReport(view.report, state.history);
  restoreFocus(focus);
}

function commit(nextState, notice) {
  state = nextState;
  const saveWarning = saveState(state);
  render();
  if (notice || saveWarning) showNotice(notice ?? saveWarning);
}

function tick() {
  const now = Date.now();
  view.clock.textContent = formatClock(now);
  if (signatureOf(planAt(now), now) !== lastSignature) {
    render({ quiet: true });
    return;
  }
  tickHero(view.hero, now);
}

function defaultDue(now) {
  const tonight = new Date(now);
  tonight.setHours(DEFAULT_DUE_HOUR, 0, 0, 0);
  const due = tonight.getTime() > now + 30 * MINUTE_MS ? tonight : new Date(tonight.getTime() + 24 * 60 * MINUTE_MS);
  return toInputValue(due.getTime());
}

function finishWithLesson(id) {
  const now = Date.now();
  const task = state.tasks.find((candidate) => candidate.id === id);
  const next = finishTask(state, id, now);
  if (!task || next === state) return;
  const actualMin = next.history[next.history.length - 1].actualMin;
  const label = CATEGORIES.find((category) => category.id === task.category)?.label ?? 'Other';
  const multiplier = multiplierFor(next.history, task.category);
  commit(
    next,
    `You said ${formatDuration(task.estimateMin)}. It took ${formatDuration(actualMin)}. ${label} now plans at ×${multiplier.toFixed(2)}.`,
  );
}

const actions = {
  start: ({ id }) => commit(startTask(state, id, Date.now())),
  pause: ({ id }) => commit(pauseTask(state, id)),
  finish: ({ id }) => finishWithLesson(id),
  remove: ({ id }) => commit(removeTask(state, id)),
  'clear-done': () => commit(clearFinished(state)),
  'load-sample': () => {
    commit(buildSampleState(Date.now()), 'Loaded a sample week with two weeks of timed work behind it.');
    renderHours(view.hours, state.busyBlocks);
  },
  reset: () => {
    if (!window.confirm('Clear every task and everything Last Call has learned?')) return;
    commit(emptyState(), 'Board cleared.');
    renderHours(view.hours, state.busyBlocks);
  },
  estimate: ({ minutes }) => {
    view.estimate.value = minutes;
    syncChips();
  },
};

/** Keep the quick-pick chips in step with whatever is in the minutes field. */
function syncChips() {
  for (const chip of view.form.querySelectorAll('.chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.minutes === view.estimate.value));
  }
}

function onClick(event) {
  const trigger = event.target.closest('button[data-action]');
  if (!trigger) return;
  actions[trigger.dataset.action]?.(trigger.dataset);
}

function onSubmit(event) {
  event.preventDefault();
  const now = Date.now();
  const result = validateTaskInput(
    {
      title: view.title.value,
      category: view.form.elements.category.value,
      estimateMin: view.estimate.value,
      dueAt: view.due.value ? new Date(view.due.value).getTime() : Number.NaN,
    },
    now,
  );
  view.formError.hidden = result.ok;
  if (!result.ok) {
    view.formError.textContent = result.error;
    return;
  }
  commit(addTask(state, result.draft, crypto.randomUUID()));
  view.title.value = '';
  view.title.focus();
}

function onBusyChange(event) {
  const input = event.target.closest('input[data-action="busy"]');
  if (!input || !input.value) return;
  commit(updateBusyBlock(state, input.dataset.id, { [input.dataset.edge]: input.value }));
}

function init() {
  const loaded = loadState();
  state = loaded.state;
  // Radio chips rather than a <select>: one tap, and Safari logs a CSP error for selects.
  view.category.replaceChildren(
    ...CATEGORIES.map((category, index) =>
      el(
        'label',
        { class: 'choice' },
        el('input', { type: 'radio', name: 'category', value: category.id, checked: index === 0 }),
        el('span', { text: category.label }),
      ),
    ),
  );
  view.due.value = defaultDue(Date.now());
  syncChips();
  view.estimate.addEventListener('input', syncChips);
  renderHours(view.hours, state.busyBlocks);
  render();
  if (loaded.warning) showNotice(loaded.warning);

  document.addEventListener('click', onClick);
  view.form.addEventListener('submit', onSubmit);
  view.hours.addEventListener('change', onBusyChange);
  window.setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) render({ quiet: true });
  });
}

init();
