// Knows when there is no usable connection, including "connected" networks that let nothing through.
const PAUSE_MS = 30_000;

let pausedUntil = 0;

if (typeof window !== "undefined") {
  window.addEventListener("online", () => { pausedUntil = 0; });
}

export const hasConnection = () => globalThis.navigator?.onLine !== false && Date.now() >= pausedUntil;

/** After a failed request, work from this device for a while instead of making the student wait for each one. */
export const pauseConnection = () => { pausedUntil = Date.now() + PAUSE_MS; };
export const resumeConnection = () => { pausedUntil = 0; };

/** True when a request got no answer. An answer that says no always has a code. */
export function isConnectionError(error) {
  if (!error || error.code) return false;
  return ["AbortError", "TimeoutError", "AuthRetryableFetchError"].includes(error.name)
    || /failed to fetch|fetch failed|networkerror|load failed|network connection|aborterror|timeouterror/i.test(error.message || "");
}

/** Gives up waiting after `ms`. The work itself goes on. */
export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("No answer in time"), { name: "TimeoutError" })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
