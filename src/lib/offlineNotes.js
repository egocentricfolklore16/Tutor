// Saves notes, on this device first if there is no connection, and keeps a copy of all notes to read offline.
import supabase from "./supabase.js";
import { hasConnection, isConnectionError, pauseConnection, withTimeout } from "./connection.js";
import { updateRecord } from "./deviceStore.js";
import { announce, changeCopy, copySaver, makeSender, must, readCopy, readWaiting } from "./offline.js";

const COLUMNS = "id, session_id, user_id, title, content, source, created_at";
const WAIT_MS = 10_000;
const COPY_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const DUPLICATE_KEY = "23505";
const REFUSED = ["23503", "42501"];

const waitingKey = (userId) => `unsent-notes:${userId}`;

/** Newest first, with `waiting: true` on notes that were not sent yet. */
export function withWaitingNotes(notes, waiting) {
  const known = new Set(notes.map((note) => note.id));
  return [...waiting.filter((note) => !known.has(note.id)).map((note) => ({ ...note, waiting: true })), ...notes]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

export const readWaitingNotes = async (userId) => Object.values(await readWaiting(waitingKey(userId)));

/** All notes on this device, or null if there are none to show. */
export async function readLocalNotes(userId) {
  const [copy, waiting] = await Promise.all([readCopy("notes", userId), readWaitingNotes(userId)]);
  return copy || waiting.length ? withWaitingNotes(copy?.notes ?? [], waiting) : null;
}

/** Call before loading all notes. The result keeps them on this device. */
export function notesSaver(userId) {
  const save = copySaver("notes", userId);
  return (notes) => save({ notes, savedAt: Date.now() });
}

/** Downloads a copy if this device has none, or an old one. */
export async function refreshNotesCopy(userId) {
  const copy = await readCopy("notes", userId);
  if (copy && Date.now() - copy.savedAt < COPY_MAX_AGE_MS) return;
  const save = notesSaver(userId);
  await save(await must(supabase.from("session_notes").select(COLUMNS).eq("user_id", userId).order("created_at", { ascending: false })));
}

const addToCopy = (userId, note) =>
  changeCopy("notes", userId, (copy) => ({ ...copy, notes: withWaitingNotes([note, ...copy.notes.filter((other) => other.id !== note.id)], []) }));

async function insertNote(note) {
  const { error } = await supabase.from("session_notes").insert(note).abortSignal(AbortSignal.timeout(WAIT_MS));
  // The app chooses the id, so a duplicate means an earlier attempt did arrive.
  if (error && error.code !== DUPLICATE_KEY) throw error;
}

/** Returns the saved note. With `waiting: true` it is on this device and will be sent later. Throws if neither worked. */
export async function saveNote(userId, { title, content, sessionId = null, source = "user" }) {
  const note = {
    id: crypto.randomUUID(),
    user_id: userId,
    session_id: sessionId === null ? null : Number(sessionId),
    title: title.trim(),
    content: content.trim(),
    source,
    created_at: new Date().toISOString(),
  };
  if (hasConnection()) {
    try {
      await withTimeout(insertNote(note), WAIT_MS);
      await addToCopy(userId, note);
      return note;
    } catch (error) {
      if (!isConnectionError(error)) throw error;
      pauseConnection();
    }
  }
  await updateRecord(waitingKey(userId), (waiting) => ({ ...waiting, [note.id]: note }));
  announce();
  return { ...note, waiting: true };
}

const removeWaiting = (userId, id) =>
  updateRecord(waitingKey(userId), (waiting = {}) => Object.fromEntries(Object.entries(waiting).filter(([key]) => key !== id)));

export const syncNotes = makeSender("notes", async (userId) => {
  const waiting = await readWaitingNotes(userId);
  if (!waiting.length) return null;
  let problem = null;
  let sent = 0;
  for (const note of waiting) {
    try {
      let saved = note;
      try {
        await insertNote(note);
      } catch (error) {
        if (note.session_id === null || !REFUSED.includes(error.code)) throw error;
        // The course was finished or deleted meanwhile. Its other notes stay in the Library, so this one goes there too.
        saved = { ...note, session_id: null };
        await insertNote(saved);
      }
      await addToCopy(userId, saved);
      await removeWaiting(userId, note.id);
      sent += 1;
    } catch (error) {
      if (isConnectionError(error)) throw error;
      // One refused note must not hold back the others.
      problem = error;
    }
  }
  announce();
  if (problem && !sent) throw problem;
  return sent;
});

/** Deletes a note, here and on the server. A note that was never sent can be deleted offline. */
export async function deleteNote(userId, id) {
  const wasWaiting = (await readWaitingNotes(userId)).some((note) => note.id === id);
  if (wasWaiting) {
    await removeWaiting(userId, id);
    announce();
  }
  try {
    if (!hasConnection()) throw Object.assign(new Error("No connection"), { name: "TimeoutError" });
    await withTimeout(must(supabase.from("session_notes").delete().eq("id", id)), WAIT_MS);
  } catch (error) {
    if (!wasWaiting || !isConnectionError(error)) throw error;
  }
  await changeCopy("notes", userId, (copy) => ({ ...copy, notes: copy.notes.filter((note) => note.id !== id) }));
}

// The note being written, so that a reload or a closed tab doesn't lose it.
const draftKey = (userId) => `hyper-tutor-note-draft:${userId}`;
const EMPTY_DRAFT = { title: "", content: "" };

export function readNoteDraft(userId, storage = globalThis.localStorage) {
  try {
    const { title, content } = JSON.parse(storage.getItem(draftKey(userId)));
    return typeof title === "string" && typeof content === "string" ? { title, content } : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

export function keepNoteDraft(userId, { title, content }, storage = globalThis.localStorage) {
  try {
    if (title || content) storage.setItem(draftKey(userId), JSON.stringify({ title, content }));
    else storage.removeItem(draftKey(userId));
  } catch {
    // Storage can be full or blocked. The form still works.
  }
}
