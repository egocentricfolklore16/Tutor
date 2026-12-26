// What every kind of offline study data shares: copies to read, and one careful sender for each kind of waiting work.
import { isConnectionError, pauseConnection, withTimeout } from "./connection.js";
import { deleteRecords, readRecord, updateRecord, writeRecord } from "./deviceStore.js";

/** Fired on window when a copy or the waiting work on this device changes. */
export const OFFLINE_CHANGED = "hyper-tutor-offline-changed";
export const announce = () => globalThis.window?.dispatchEvent(new Event(OFFLINE_CHANGED));

// Copies of what is on the server. Work that was never sent is stored under other names.
const COPIES = ["deck", "notes"];
const REQUEST_MS = 15_000;
const BATCH_MS = 40_000;

const isCopy = (key) => COPIES.includes(key.split(":")[0]);

// Counts sign-outs, so that a slow download can't put a copy back on the device afterwards.
let clearings = 0;

/** Call before a download. The result saves the copy, unless the student has signed out since. */
export function copySaver(kind, userId) {
  const startedAt = clearings;
  return async (value) => {
    if (clearings !== startedAt) return;
    try {
      // One student's copies at a time on a shared device.
      await deleteRecords((key) => isCopy(key) && !key.endsWith(`:${userId}`));
      await writeRecord(`${kind}:${userId}`, value);
      announce();
    } catch (error) {
      console.warn("Unable to keep a copy on this device:", error);
    }
  };
}

export async function readCopy(kind, userId) {
  try {
    return (await readRecord(`${kind}:${userId}`)) ?? null;
  } catch {
    return null;
  }
}

/** Keeps a copy in step with a change that reached the server. */
export async function changeCopy(kind, userId, change) {
  try {
    await updateRecord(`${kind}:${userId}`, (copy) => copy && change(copy));
  } catch {
    // The next download corrects it.
  }
}

export async function clearCopies() {
  clearings += 1;
  try {
    await deleteRecords(isCopy);
    announce();
  } catch (error) {
    console.warn("Unable to clear the copies on this device:", error);
  }
}

/** Waiting work, as { [id]: item }. */
export async function readWaiting(key) {
  try {
    return (await readRecord(key)) ?? {};
  } catch {
    return {};
  }
}

/** Runs a query and throws its error. Without a time limit, one unanswered request would hold up every later attempt. */
export async function must(query) {
  const { data, error } = await query.abortSignal(AbortSignal.timeout(REQUEST_MS));
  if (error) throw error;
  return data ?? [];
}

/**
 * Makes a sender for waiting work. `sendBatch(userId)` sends some and returns how many, or null when nothing is left.
 * The sender returns the total. It throws if sending fails; whatever wasn't sent stays.
 */
export function makeSender(name, sendBatch) {
  let running = null;
  const send = async (userId) => {
    let total = 0;
    try {
      for (;;) {
        const sent = await withTimeout(sendBatch(userId), BATCH_MS);
        if (sent === null) return total;
        total += sent;
      }
    } catch (error) {
      if (isConnectionError(error)) pauseConnection();
      throw error;
    }
  };
  return (userId) => {
    // Two open tabs would otherwise send the same work twice.
    const locks = globalThis.navigator?.locks;
    running ??= (locks ? locks.request(`hyper-tutor-send-${name}`, () => send(userId)) : send(userId)).finally(() => { running = null; });
    return running;
  };
}
