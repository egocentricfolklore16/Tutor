import test from "node:test";
import assert from "node:assert/strict";
import { buildConversationTitle } from "../src/lib/aiConversationTitle.js";

test("conversation titles use the opening question and remove markup", () => {
  assert.equal(
    buildConversationTitle("**How do I solve quadratic equations?** Please show steps."),
    "How do I solve quadratic equations"
  );
});

test("conversation titles stay concise and handle empty messages", () => {
  assert.equal(buildConversationTitle(""), "New chat");
  assert.ok(buildConversationTitle("word ".repeat(30)).length <= 64);
});
