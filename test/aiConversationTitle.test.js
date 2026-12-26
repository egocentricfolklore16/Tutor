import test from "node:test";
import assert from "node:assert/strict";
import { cleanTitle, generateTitle } from "../supabase/functions/ai-chat/title.ts";

const replying = (content, seen = []) => async (_url, init) => {
  seen.push(JSON.parse(init.body));
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }));
};
const options = (fetchFn) => ({ apiKey: "key", models: ["model"], fetchFn });

test("a chat is named by the AI from what the student wrote", async () => {
  const seen = [];
  const title = await generateTitle(["hi", "how do i solve x^2 + 5x + 6 = 0"], options(replying('"Solving Quadratic Equations."', seen)));
  assert.equal(title, "Solving Quadratic Equations");
  assert.match(seen[0].messages[1].content, /hi\nStudent: how do i solve/);
});

test("a greeting has no topic, so the chat stays untitled for now", async () => {
  assert.equal(await generateTitle(["hello"], options(replying("NONE"))), null);
});

test("a title that fails or takes too long never breaks the answer", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(await generateTitle(["hi"], options(async () => new Response("busy", { status: 429 }))), null);
  assert.equal(await generateTitle(["hi"], options(() => new Promise(() => {})), 10), null);
  assert.equal(await generateTitle(["hi"], { apiKey: "", models: ["model"] }), null);
});

test("titles are tidied and kept short", () => {
  assert.equal(cleanTitle("<think>hmm</think>\n**Title: Photosynthesis Basics**\nmore"), "Photosynthesis Basics");
  assert.equal(cleanTitle(""), null);
  assert.ok(cleanTitle("word ".repeat(30)).length <= 60);
});
