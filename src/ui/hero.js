import { el, statusChip } from './dom.js';
import { formatClock, formatDay, formatDuration, formatStopwatch, minutesBetween } from '../lib/time.js';

const splitClock = (ms) => {
  const [time, meridiem = ''] = formatClock(ms).split(/\s+/);
  return { time, meridiem };
};

const emptyHero = (title, body, showCapybara) =>
  el(
    'div',
    { class: 'hero-empty' },
    el('h1', { class: 'hero-task', text: title }),
    el('p', { text: body }),
    showCapybara &&
      el('img', {
        class: 'hero-capybara',
        src: 'assets/capybara.svg',
        width: 140,
        height: 100,
        alt: 'A very relaxed capybara',
      }),
  );

const factsFor = (departure, now) => {
  const { task, neededMin, multiplier, shortByMin } = departure;
  const due = `${formatDay(task.dueAt, now)} ${formatClock(task.dueAt)}`;
  if (shortByMin > 0) {
    return el(
      'p',
      { class: 'hero-facts' },
      'It is due ',
      el('strong', { text: due }),
      ' and really takes about ',
      el('strong', { text: formatDuration(neededMin) }),
      `. Even starting this second you are ${formatDuration(shortByMin)} short. Start anyway, or shrink it.`,
    );
  }
  return el(
    'p',
    { class: 'hero-facts' },
    'Due ',
    el('strong', { text: due }),
    '. You said ',
    el('strong', { text: formatDuration(task.estimateMin) }),
    `, but tasks like this run ×${multiplier.toFixed(2)} for you, so the plan holds `,
    el('strong', { text: formatDuration(neededMin) }),
    '.',
  );
};

const runningHero = (departure, now) => {
  const { task, neededMin } = departure;
  return [
    el(
      'div',
      {},
      el('p', { class: 'hero-eyebrow' }, statusChip('in-progress'), 'Timer running'),
      el('h1', { class: 'hero-task', text: task.title }),
      el('p', { class: 'hero-label', text: 'Time on task' }),
      el('p', {
        class: 'hero-time',
        data: { live: 'stopwatch', since: task.startedAt },
        text: formatStopwatch(now - task.startedAt),
      }),
      el(
        'p',
        { class: 'hero-facts' },
        'You said ',
        el('strong', { text: formatDuration(task.estimateMin) }),
        '. Hit done when you finish and Last Call learns your real pace. About ',
        el('strong', { text: formatDuration(neededMin) }),
        ' to go by the plan.',
      ),
    ),
    el(
      'div',
      { class: 'hero-side' },
      el('button', { class: 'primary-button is-go', type: 'button', data: { action: 'finish', id: task.id } }, 'Done'),
      el('button', { class: 'ghost-button', type: 'button', data: { action: 'pause', id: task.id } }, 'Not now'),
    ),
  ];
};

const waitingHero = (departure, now) => {
  const { task, startBy, status, shortByMin } = departure;
  const isLate = shortByMin > 0;
  const { time, meridiem } = splitClock(startBy);
  return [
    el(
      'div',
      {},
      el('p', { class: 'hero-eyebrow' }, statusChip(status), 'Next departure'),
      el('h1', { class: 'hero-task', text: task.title }),
      el('p', { class: 'hero-label', text: isLate ? 'Start' : 'Start by' }),
      isLate
        ? el('p', { class: 'hero-time', text: 'Now' })
        : el('p', { class: 'hero-time' }, time, el('small', { text: meridiem })),
      factsFor(departure, now),
    ),
    el(
      'div',
      { class: 'hero-side' },
      el('p', { class: 'hero-countdown-label', text: isLate ? 'Behind by' : 'Leaves in' }),
      el('p', {
        class: 'hero-countdown',
        data: isLate ? {} : { live: 'countdown', target: startBy },
        text: formatDuration(isLate ? shortByMin : minutesBetween(now, startBy)),
      }),
      el('button', { class: 'primary-button', type: 'button', data: { action: 'start', id: task.id } }, 'Start now'),
    ),
  ];
};

/**
 * @param {HTMLElement} container
 * @param {{ next: object|null }} plan
 * @param {{ tasks: object[] }} state
 * @param {number} now
 */
export function renderHero(container, plan, state, now) {
  const { next } = plan;
  const hasFinishedEverything = state.tasks.length > 0 && state.tasks.every((task) => task.status === 'done');
  const modifier = !next ? '' : next.task.status === 'active' ? 'is-running' : `is-${next.status}`;
  container.className = `hero ${modifier}`.trim();

  if (hasFinishedEverything) {
    container.replaceChildren(
      emptyHero('Board clear.', 'Everything departed on time. Go do literally anything else.', true),
    );
    return;
  }
  if (!next) {
    const body =
      state.tasks.length === 0
        ? 'Add what you have to do below, or load a sample week to see how it works.'
        : 'Nothing left that can still be caught. Clear the board or add what is next.';
    container.replaceChildren(emptyHero('Nothing on the board.', body, false));
    return;
  }
  const content = next.task.status === 'active' ? runningHero(next, now) : waitingHero(next, now);
  container.replaceChildren(...content);
}

/** Refresh the ticking parts of the hero without rebuilding it. */
export function tickHero(container, now) {
  for (const node of container.querySelectorAll('[data-live]')) {
    if (node.dataset.live === 'stopwatch') {
      node.textContent = formatStopwatch(now - Number(node.dataset.since));
    } else if (node.dataset.live === 'countdown') {
      node.textContent = formatDuration(minutesBetween(now, Number(node.dataset.target)));
    }
  }
}
