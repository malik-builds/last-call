/** Small, pure helpers for showing times and durations. */

const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const startOfDay = (ms) => {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** "7:40 PM" */
export const formatClock = (ms) => clockFormat.format(new Date(ms));

/** "Today", "Tomorrow", or a short weekday like "Thu". */
export function formatDay(ms, now) {
  const dayGap = Math.round((startOfDay(ms) - startOfDay(now)) / (24 * 60 * MINUTE_MS));
  if (dayGap === 0) return 'Today';
  if (dayGap === 1) return 'Tomorrow';
  if (dayGap === -1) return 'Yesterday';
  return weekdayFormat.format(new Date(ms));
}

/** "45m", "1h 12m", "2h" */
export function formatDuration(totalMinutes) {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** "1:07:42" or "07:42" for a running timer. */
export function formatStopwatch(elapsedMs) {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** Value for a datetime-local input, in local time. */
export function toInputValue(ms) {
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const minutesBetween = (fromMs, toMs) => (toMs - fromMs) / MINUTE_MS;
