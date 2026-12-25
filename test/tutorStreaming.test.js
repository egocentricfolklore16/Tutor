import test from "node:test";
import assert from "node:assert/strict";
import { completeWithFallback } from "../supabase/functions/_shared/groq.ts";
import { eventStream, readEvents } from "../supabase/functions/_shared/events.ts";
import { finishCitations, liveReply } from "../supabase/functions/ai-tutor-chat/sources.ts";
import { createTutorRequest, readTutorStream } from "../src/lib/aiTutor.js";
import { createLiveAnswer } from "../src/lib/liveAnswer.js";

const bytes = (text) => new TextEncoder().encode(text);
/** A body that arrives in pieces of `size` bytes, and breaks at the end if `fails`. */
const bodyOf = (text, size = 7, fails = false) => {
  const all = bytes(text);
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at < all.length) controller.enqueue(all.slice(at, (at += size)));
      else if (fails) controller.error(new Error("cut off"));
      else controller.close();
    },
  });
};
const sse = (...events) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
const delta = (content, extra = {}) => ({ choices: [{ delta: { content, ...extra }, finish_reason: null }] });
const stop = { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 3 } };

test("events survive being cut anywhere, even inside a letter", async () => {
  const events = [];
  for await (const event of readEvents(bodyOf(`${sse({ text: "é 😀" }, { text: "b" })}data: [DONE]\n\n`, 1))) events.push(event.text);
  assert.deepEqual(events, ["é 😀", "b"]);
});

test("the work finishes even when the student leaves halfway", async () => {
  let finished = false;
  const response = eventStream(async (send) => {
    send({ n: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    send({ n: 2 });
    finished = true;
  }, {});
  await response.body.cancel();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(finished, true);
});

function groq(...replies) {
  const sent = [];
  return { sent, options: { apiKey: "k", models: ["a", "b"], sleep: async () => {}, fetchFn: async (_url, init) => { sent.push(JSON.parse(init.body)); return replies[sent.length - 1](); } } };
}

test("a streamed reply is put back together with its tool calls and usage", async () => {
  const call = (part) => ({ choices: [{ delta: { tool_calls: [part] }, finish_reason: null }] });
  const mock = groq(() => new Response(bodyOf(sse(
    delta("Hel"), delta("lo"),
    call({ index: 0, id: "c1", function: { name: "create_note", arguments: '{"title"' } }),
    call({ index: 0, function: { arguments: ':"x"}' } }),
    { choices: [{ delta: {}, finish_reason: "tool_calls" }], x_groq: { usage: { prompt_tokens: 5 } } },
  ))));
  const heard = [];
  const result = await completeWithFallback({ messages: [] }, { ...mock.options, onText: (text) => heard.push(text) });
  assert.deepEqual(heard, ["Hel", "lo"]);
  assert.equal(result.choices[0].message.content, "Hello");
  assert.deepEqual(result.choices[0].message.tool_calls, [{ id: "c1", type: "function", function: { name: "create_note", arguments: '{"title":"x"}' } }]);
  assert.equal(result.usage.prompt_tokens, 5);
  assert.deepEqual([mock.sent[0].stream, mock.sent[0].stream_options], [true, { include_usage: true }]);
});

test("a reply that breaks halfway is thrown away and the next model starts again", async () => {
  for (const broken of [
    () => new Response(bodyOf(sse(delta("Bad")), 7, true)),
    () => new Response(bodyOf(sse(delta("Bad")))),
    () => new Response(bodyOf(sse(delta("Bad"), { error: { message: "oops" } }))),
  ]) {
    const mock = groq(broken, () => new Response(bodyOf(sse(delta("Good"), stop))));
    const heard = [];
    const result = await completeWithFallback({ messages: [] }, { ...mock.options, onText: (text) => heard.push(text) });
    assert.deepEqual(heard, ["Bad", null, "Good"]);
    assert.equal(result.model, "b");
  }
});

const seen = ["Osmosis", "Cells", "Walls"].map((title, i) => ({ kind: "file", title, resourceId: `r${i}`, page: i + 1, text: title }));

test("live text never shows half a citation and always leads up to the finished answer", () => {
  const reply = "Water moves in [S2]. Cells swell 【S1†page 1】 and press on the wall [S3][S2], see x[0] and [this list of things]. Not real [S9]. A made-up link [1](#source-1) goes.\n\n```js\nconst a = b[1];\n```\nDone [S1]";
  const final = finishCitations(reply, seen).text;
  for (const size of [1, 3, 10, 50]) {
    let shown = "";
    const push = liveReply((event) => {
      assert.equal(event.type, "text");
      shown += event.text;
      assert.ok(final.startsWith(shown), `${JSON.stringify(shown)} is not how the answer begins`);
      assert.doesNotMatch(shown, /[[【]\s*S\d/);
    }, seen);
    for (let i = 0; i < reply.length; i += size) push(reply.slice(i, i + size));
    assert.ok(shown.length > final.length - 80, `only ${shown.length} of ${final.length} characters were shown live`);
  }
});

test("text before a tool call is taken back", () => {
  const events = [];
  const push = liveReply((event) => events.push(event), []);
  push(null);
  push("Let me look at your notes first. ");
  push(null);
  push("Your notes say that water moves in.");
  assert.deepEqual(events.map((event) => event.type), ["text", "reset", "text"]);
  assert.equal(events[2].text, "Your notes say that water moves in.");
});

test("the app follows a stream and returns the finished answer", async () => {
  const progress = [];
  const result = await readTutorStream(bodyOf(sse({ type: "step", tool: "get_session_context" }, { type: "text", text: "a" }, { type: "text", text: "b" }, { type: "reset" }, { type: "text", text: "c" }, { type: "done", reply: "c!" })), (change) => progress.push(change));
  assert.deepEqual(progress, [{ step: "get_session_context" }, { text: "a" }, { text: "ab" }, { text: "" }, { text: "c" }]);
  assert.equal(result.reply, "c!");
});

test("stream errors use the same wording as ordinary ones, and a lost connection says so", async (t) => {
  t.mock.method(console, "error", () => {});
  const read = (body) => readTutorStream(body, () => {}).then((result) => result.error);
  assert.match((await read(bodyOf(sse({ type: "error", status: 503, error: "raw" })))).message, /busy/);
  assert.equal((await read(bodyOf(sse({ type: "error", status: 429, error: "Daily limit" })))).message, "Daily limit");
  assert.match((await read(bodyOf(sse({ type: "text", text: "a" }), 7, true))).message, /connection dropped/);
  assert.match((await read(bodyOf(sse({ type: "text", text: "a" })))).message, /connection dropped/);
});

test("a stream is only asked for when someone is watching it", () => {
  assert.equal("stream" in createTutorRequest({ studentMessage: "x" }).body, false);
  assert.equal(createTutorRequest({ studentMessage: "x", stream: true }).body.stream, true);
});

test("live text is redrawn in batches and clears at once", async () => {
  const live = createLiveAnswer();
  let draws = 0;
  live.subscribe(() => { draws += 1; });
  for (const text of ["a", "ab", "abc"]) live.update({ text });
  assert.equal(live.get().text, "");
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.deepEqual([live.get().text, draws], ["abc", 1]);
  live.update({ text: "late" });
  live.clear();
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.equal(live.get().text, "");
});
