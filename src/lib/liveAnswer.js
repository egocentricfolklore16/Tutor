const EMPTY = { text: "", step: null };
const SHOW_EVERY_MS = 60;

/**
 * The answer Lumo is writing right now. Kept outside React state so that only the live answer redraws,
 * not every page that uses the tutor, and at most every 60 ms.
 */
export function createLiveAnswer() {
  let shown = EMPTY;
  let latest = EMPTY;
  let timer = null;
  const listeners = new Set();
  const show = () => {
    timer = null;
    shown = latest;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update: (change) => {
      latest = { ...latest, ...change };
      timer ??= setTimeout(show, SHOW_EVERY_MS);
    },
    clear: () => {
      clearTimeout(timer);
      latest = EMPTY;
      show();
    },
  };
}
