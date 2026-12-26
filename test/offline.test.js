import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { hasConnection, isConnectionError, pauseConnection, resumeConnection, withTimeout } from "../src/lib/connection.js";
import { keepNoteDraft, readNoteDraft, withWaitingNotes } from "../src/lib/offlineNotes.js";
import { planSync, withReviews } from "../src/lib/offlineReviews.js";
import { buildReviewQueue, scheduleCard } from "../src/lib/spacedRepetition.js";
import { readStoredSession } from "../src/lib/storedSession.js";
import { offlineFiles } from "../vite-offline-shell.js";

const review = (id, at, extra = {}) => ({ flashcard_id: id, last_reviewed_at: at, created_at: at, interval_days: 2, due_at: "2026-12-28T00:00:00.000Z", ...extra });

test("only a request without an answer counts as a connection problem", () => {
  for (const message of ["TypeError: Failed to fetch", "TypeError: Load failed", "TypeError: NetworkError when attempting to fetch resource.", "TimeoutError: signal timed out"]) {
    assert.equal(isConnectionError({ message, code: "" }), true, message);
  }
  assert.equal(isConnectionError({ name: "AuthRetryableFetchError", message: "{}" }), true);
  assert.equal(isConnectionError({ code: "42501", message: "permission denied" }), false);
  assert.equal(isConnectionError({ code: "", message: "duplicate row" }), false);
  assert.equal(isConnectionError(null), false);
});

test("waiting ends after the time limit, and a failed connection is not retried for every card", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 5), (error) => isConnectionError(error));
  assert.equal(await withTimeout(Promise.resolve(3), 1000), 3);
  pauseConnection();
  assert.equal(hasConnection(), false);
  resumeConnection();
  assert.equal(hasConnection(), true);
});

test("reviews waiting on the device count in the queue", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  const cards = [{ id: "a" }, { id: "b" }];
  const schedules = [review("a", "2026-12-20T10:00:00Z", { due_at: "2026-12-26T00:00:00Z", ease: 2.5 })];
  assert.equal(buildReviewQueue(cards, schedules, now).queue.length, 2);
  const waiting = { flashcard_id: "a", created_at: "2026-12-20T10:00:00Z", ...scheduleCard(schedules[0], "good", now) };
  assert.deepEqual(buildReviewQueue(cards, withReviews(schedules, [waiting]), now).queue.map(({ card }) => card.id), ["b"]);
});

test("the newest review of a card counts, whichever device it came from", () => {
  const server = [{ flashcard_id: "a", last_reviewed_at: "2026-12-26T12:00:00+00:00", interval_days: 9 }];
  assert.equal(withReviews(server, [review("a", "2026-12-26T11:00:00.000Z")])[0].interval_days, 9);
  assert.equal(withReviews(server, [review("a", "2026-12-26T13:00:00.000Z")])[0].interval_days, 2);

  const { save, reviewed } = planSync(
    [review("a", "2026-12-26T11:00:00.000Z"), review("b", "2026-12-26T11:00:00.000Z"), review("new", "2026-12-26T11:00:00.000Z"), review("deleted", "2026-12-26T11:00:00.000Z")],
    ["a", "b", "new"],
    [...server, { flashcard_id: "b", last_reviewed_at: "2026-12-20T09:00:00+00:00", created_at: "2026-12-01T09:00:00+00:00" }]
  );
  assert.deepEqual(save.map((row) => row.flashcard_id), ["b", "new"]);
  assert.equal(save[0].created_at, "2026-12-01T09:00:00+00:00", "the day a card was first studied is kept");
  assert.equal(save[1].created_at, "2026-12-26T11:00:00.000Z");
  assert.deepEqual(reviewed.map((row) => row.flashcard_id), ["a", "b", "new"], "studying a card counts even if a later review wins");
});

test("the last sign-in is read only when it is complete", () => {
  const storage = (value) => ({ getItem: (key) => (key === "sb-abc-auth-token" ? value : null) });
  const session = { access_token: "x", refresh_token: "r", expires_at: 1, user: { id: "u" } };
  const read = (value) => readStoredSession("https://abc.supabase.co", storage(value));
  assert.deepEqual(read(JSON.stringify(session)), session);
  assert.equal(read(JSON.stringify({ ...session, user: null })), null);
  assert.equal(read("not json"), null);
  assert.equal(read(null), null);
});

test("the offline list holds a page's files and everything they import", () => {
  const chunk = (fileName, module, imports = [], css = []) => ({ type: "chunk", fileName, moduleIds: [`/app/${module}`], imports, viteMetadata: { importedCss: new Set(css) } });
  const bundle = Object.fromEntries([
    chunk("a.js", "src/A.jsx", ["shared.js"], ["a.css"]),
    chunk("shared.js", "src/shared.js", ["a.js"]),
    chunk("other.js", "src/Other.jsx"),
  ].map((file) => [file.fileName, file]));
  assert.deepEqual(offlineFiles(bundle, ["src/A.jsx"]), ["/a.css", "/a.js", "/shared.js"]);
  assert.throws(() => offlineFiles(bundle, ["src/Gone.jsx"]), /no such page/);
});

async function worker({ cached = {}, fetch }) {
  const handlers = {};
  const kept = { ...cached };
  const path = (request) => new URL(typeof request === "string" ? request : request.url, "https://app.test").pathname;
  const cache = { put: async (request, response) => { kept[path(request)] = response; }, addAll: async () => {} };
  const context = {
    URL, Promise, Error, console, Request, Response, clearTimeout,
    setTimeout: (run, _ms, ...args) => setTimeout(run, 5, ...args),
    fetch,
    caches: { open: async () => cache, match: async (request) => kept[path(request)], keys: async () => [] },
    self: { location: { origin: "https://app.test" }, addEventListener: (name, handler) => { handlers[name] = handler; } },
  };
  vm.runInNewContext(await readFile(new URL("../public/sw.js", import.meta.url), "utf8"), context);
  const get = (url, mode = "cors") => {
    let answer = null;
    handlers.fetch({ request: { url, mode, method: "GET" }, respondWith: (value) => { answer = value; } });
    return answer;
  };
  return { get, kept };
}

const answer = (body, type) => {
  const response = new Response(body, { headers: { "content-type": type } });
  Object.defineProperty(response, "type", { value: "basic" });
  return response;
};

test("the service worker opens the saved page when the network fails or never answers", async () => {
  for (const fetch of [async () => { throw new TypeError("offline"); }, () => new Promise(() => {})]) {
    const { get } = await worker({ cached: { "/": "saved page" }, fetch });
    assert.equal(await get("https://app.test/review", "navigate"), "saved page");
  }
  const online = await worker({ cached: { "/": "saved page" }, fetch: async () => "new page" });
  assert.equal(await online.get("https://app.test/review", "navigate"), "new page");
});

test("the service worker never keeps the app's page in place of a missing file, and never touches student data", async () => {
  const { get, kept } = await worker({ fetch: async (request) => (request.url.includes("gone") ? answer("<html>", "text/html; charset=utf-8") : answer("code", "text/javascript")) });
  await get("https://app.test/assets/gone.js");
  await get("https://app.test/assets/here.js");
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(Object.keys(kept), ["/assets/here.js"]);
  assert.equal(get("https://x.supabase.co/rest/v1/session_flashcards"), null);
});

test("waiting notes show with the others until they are sent", () => {
  const sent = { id: "a", title: "Sent", created_at: "2026-12-26T10:00:00+00:00" };
  const older = { id: "b", title: "Older", created_at: "2026-12-26T09:00:00.000Z" };
  const newer = { id: "c", title: "Newer", created_at: "2026-12-26T11:00:00.000Z" };
  assert.deepEqual(withWaitingNotes([sent], [older, newer]).map((note) => [note.id, Boolean(note.waiting)]), [["c", true], ["a", false], ["b", true]]);
  assert.deepEqual(withWaitingNotes([sent], [{ ...sent }]), [sent], "a note that did arrive is shown once, as sent");
});

test("an unfinished note is kept for its own student and removed once it is empty", () => {
  const items = new Map();
  const storage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) };
  keepNoteDraft("one", { title: "Cells", content: "Half a" }, storage);
  assert.deepEqual(readNoteDraft("one", storage), { title: "Cells", content: "Half a" });
  assert.deepEqual(readNoteDraft("two", storage), { title: "", content: "" });
  keepNoteDraft("one", { title: "", content: "" }, storage);
  assert.equal(items.size, 0);
  assert.deepEqual(readNoteDraft("one", { getItem: () => "broken" }), { title: "", content: "" });
});

test("notes are saved with a source the database accepts", async () => {
  // The live rule: CHECK (source IN ('user', 'ai')). Voice notes used to be refused.
  const editor = await readFile(new URL("../src/components/Study/studyEnviron/NoteEditor.jsx", import.meta.url), "utf8");
  const sources = [...editor.matchAll(/source: "(\w+)"/g)].map((match) => match[1]);
  assert.ok(sources.length >= 2);
  assert.deepEqual(sources.filter((source) => !["user", "ai"].includes(source)), []);
});
