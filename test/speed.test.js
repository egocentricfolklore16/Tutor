import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { pageFor, pages, titleFor } from "../src/app/pages.js";
import { shareRequest } from "../src/hooks/useStreak.js";
import supabase, { getSignedInUser } from "../src/lib/supabase.js";

const root = new URL("../", import.meta.url);

test("the page being opened is known from its address", () => {
  assert.equal(pageFor("/"), "Overview");
  assert.equal(pageFor("/Dashboard/"), "Overview");
  assert.equal(pageFor("/courses/12"), "StudyEnvironment");
  assert.equal(pageFor("/courses/12/notes/abc"), "NoteDetail");
  assert.equal(pageFor("/courses/history/9"), "StudyHistoryDetail");
  assert.equal(pageFor("/community/chat/5"), "Community");
  assert.equal(pageFor("/login"), null);
  for (const path of ["/", "/courses", "/Planner", "/review", "/Progress", "/Library", "/achievements", "/notifications", "/Shop", "/FAQ", "/Settings"]) {
    assert.equal(typeof pages[pageFor(path)], "function", path);
  }
});

test("parts of a page share one streak request, and a failed one is not reused", async () => {
  let calls = 0;
  const request = async () => { calls += 1; return calls; };
  assert.equal(await shareRequest("a", 10_000, request, 1000), 1);
  assert.equal(await shareRequest("a", 10_000, request, 5000), 1);
  assert.equal(await shareRequest("a", 100, request, 5000), 2, "a refresh asks again");
  assert.equal(await shareRequest("b", 10_000, request, 5001), 3, "another student never sees it");
  await assert.rejects(shareRequest("c", 10_000, async () => { throw new Error("offline"); }, 6000));
  assert.equal(await shareRequest("c", 10_000, request, 6001), 4);
});

test("the signed-in student is read from the device, not asked from the server", async () => {
  const auth = supabase.auth;
  try {
    supabase.auth = { getSession: async () => ({ data: { session: { user: { id: "u1" } } }, error: null }) };
    assert.deepEqual(await getSignedInUser(), { data: { user: { id: "u1" } }, error: null });
    supabase.auth = { getSession: async () => ({ data: { session: null }, error: null }) };
    const signedOut = await getSignedInUser();
    assert.equal(signedOut.data.user, null);
    assert.ok(signedOut.error);
  } finally {
    supabase.auth = auth;
  }
});

test("every icon has the size it is declared with, and no picture address is broken", async () => {
  const { icons } = JSON.parse(await readFile(new URL("public/manifest.webmanifest", root), "utf8"));
  for (const { src, sizes } of icons) {
    const png = await readFile(new URL(`public${src}`, root));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  const files = (await readdir(new URL("src/", root), { recursive: true })).filter((name) => /\.(jsx?|tsx?|css)$/.test(name)).map((name) => `src/${name}`);
  for (const file of [...files, "index.html", "public/sw.js"]) {
    const text = await readFile(new URL(file, root), "utf8");
    for (const [, path] of text.matchAll(/["'](\/[\w/-]+\.(?:png|jpe?g|webp|svg))["']/g)) assert.ok(existsSync(new URL(`public${path}`, root)), `${file} uses ${path}`);
  }
});

test("each page has its own title", () => {
  assert.equal(titleFor("/Dashboard"), "Dashboard | Hyper Tutor");
  assert.equal(titleFor("/Progress"), "Progress | Hyper Tutor");
  assert.equal(titleFor("/courses/3"), "Study session | Hyper Tutor");
  assert.equal(titleFor("/login", false), "Sign in | Hyper Tutor");
  assert.equal(titleFor("/", false), "Hyper Tutor | AI Learning Platform");
});
