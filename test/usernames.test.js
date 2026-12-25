import assert from "node:assert/strict";
import test from "node:test";
import { needsUsername, repeatsRealName } from "../src/lib/usernames.js";

test("a username that repeats the real name is spotted despite case, spaces and symbols", () => {
  assert.equal(repeatsRealName("ada_obi", "Ada Obi"), true);
  assert.equal(repeatsRealName("Zoë", "zoë"), true);
  assert.equal(repeatsRealName("star_reader", "Ada Obi"), false);
});

test("students without a separate username are asked for one", () => {
  assert.equal(needsUsername({ username: null, full_name: "Ada" }), true);
  assert.equal(needsUsername({ username: "Ada", full_name: "Ada" }), true);
  assert.equal(needsUsername({ username: "star_reader", full_name: "Ada" }), false);
});
