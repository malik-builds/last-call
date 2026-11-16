/** Saves the board in this browser. Nothing leaves the device. */

import { emptyState, sanitizeState } from './state.js';

const STORAGE_KEY = 'last-call:v1';

/** @returns {{ state: object, warning: string|null }} */
export function loadState() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === null) return { state: emptyState(), warning: null };
    return { state: sanitizeState(JSON.parse(saved)), warning: null };
  } catch {
    return {
      state: emptyState(),
      warning: 'Could not read your saved board, so this is a fresh one.',
    };
  }
}

/** @returns {string|null} a warning to show, or null when the save worked */
export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return null;
  } catch {
    return 'Could not save. Your board will reset when you close this tab.';
  }
}
