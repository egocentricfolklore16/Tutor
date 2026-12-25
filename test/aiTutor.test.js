import test from "node:test";
import assert from "node:assert/strict";
import { createTutorRequest, describeTutorError, normalizeActions } from "../src/lib/aiTutor.js";
import { TUTOR_MODES, getTutorMode } from "../src/lib/tutorModes.js";
import { toLegacyBody } from "../supabase/functions/ai-tutor/adapt.ts";

test("chat messages go to ai-chat, which loads and saves the conversation", () => {
  const request = createTutorRequest({
    studentMessage: "Help me understand this",
    conversationId: "abc",
    sessionId: "42",
    clientState: { focus_mode: "Deep work" },
  });
  assert.equal(request.functionName, "ai-chat");
  assert.deepEqual(request.body, {
    student_message: "Help me understand this",
    current_study_session_id: 42,
    client_state: { focus_mode: "Deep work" },
    conversation_id: "abc",
  });
});

test("one-off requests go to ai-tutor-chat and are not saved to a chat", () => {
  const request = createTutorRequest({ studentMessage: "Write a note", sessionId: 7, saveToChat: false });
  assert.equal(request.functionName, "ai-tutor-chat");
  assert.equal(request.body.student_message, "Write a note");
  assert.equal("conversation_id" in request.body, false);
});

test("every request the app builds is one the server accepts", () => {
  for (const saveToChat of [true, false]) {
    const { body } = createTutorRequest({ studentMessage: "Explain photosynthesis", saveToChat });
    assert.equal(toLegacyBody(body).student_message, "Explain photosynthesis");
  }
});

test("invalid study session identifiers return a clear request error", () => {
  assert.throws(() => createTutorRequest({ studentMessage: "Help", sessionId: "not-an-id" }), /valid study session/);
});

test("server actions become chat cards, and lookups are left out", () => {
  assert.deepEqual(
    normalizeActions([
      { tool: "create_quiz", summary: "Quiz created", quiz_id: "q1", session_id: 5 },
      { tool: "search_ai_library", summary: "Searched" },
      null,
    ]),
    [{ type: "quiz", status: "success", summary: "Quiz created", data: { quiz_id: "q1", session_id: 5 } }]
  );
  const saved = { type: "note", status: "success", summary: "Saved", data: {} };
  assert.deepEqual(normalizeActions([saved]), [saved]);
  assert.deepEqual(normalizeActions(null), []);
});

test("errors use the real HTTP status from the response", async () => {
  const failure = (status, body) => ({ context: new Response(JSON.stringify(body), { status }) });
  assert.match((await describeTutorError(failure(503, {}))).message, /busy/);
  assert.match((await describeTutorError(failure(429, {}))).message, /wait a minute/);
  assert.equal((await describeTutorError(failure(400, { error: "That message is too long." }))).message, "That message is too long.");
  const offline = await describeTutorError({ message: "Failed to fetch", context: new TypeError("Failed to fetch") });
  assert.equal(offline.status, null);
  assert.match(offline.message, /connection/);
});

test("tutor modes match the database enum and fall back safely", () => {
  assert.deepEqual(TUTOR_MODES.map((mode) => mode.value), ["always_guide", "hints_then_answer", "direct_help"]);
  assert.equal(getTutorMode("nonsense").value, "hints_then_answer");
});
