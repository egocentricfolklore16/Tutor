import test from "node:test";
import assert from "node:assert/strict";
import { createTutorRequest } from "../src/lib/aiTutor.js";

test("study tutor requests use the ai-tutor session contract", () => {
  const request = createTutorRequest({
    studentMessage: "Help me understand this",
    sessionId: "42",
    clientState: { focus_mode: "Deep work" },
    conversationHistory: [
      { sender: "user", text: "What is a derivative?" },
      { sender: "ai", text: "It measures a rate of change." },
    ],
  });

  assert.equal(request.functionName, "ai-tutor");
  assert.deepEqual(request.body, {
    session_id: 42,
    messages: [
      { role: "user", content: "What is a derivative?" },
      { role: "assistant", content: "It measures a rate of change." },
      { role: "user", content: "Help me understand this" },
    ],
    client_state: { focus_mode: "Deep work" },
  });
});

test("general tutor requests use the ai-tutor-chat contract", () => {
  const request = createTutorRequest({
    studentMessage: "Explain photosynthesis",
    conversationHistory: [{ sender: "user", text: "I am studying biology." }],
  });

  assert.equal(request.functionName, "ai-tutor-chat");
  assert.deepEqual(request.body, {
    message: "Explain photosynthesis",
    conversationHistory: [{ role: "user", content: "I am studying biology." }],
  });
});

test("invalid study session identifiers return a clear request error", () => {
  assert.throws(
    () => createTutorRequest({ studentMessage: "Help", sessionId: "not-an-id" }),
    /valid study session/
  );
});
