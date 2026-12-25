import test from "node:test";
import assert from "node:assert/strict";
import { isRecoveryUrl, validateNewPassword } from "../src/lib/passwordRecovery.js";
import { buildSearchPattern } from "../src/lib/searchPattern.js";
import { hasNewLevel } from "../src/features/gamification/utils/levelCelebration.js";
import { calculateWeeklyProgress } from "../src/components/common/weeklyProgressUtils.js";
import { Z_INDEX } from "../src/constants/zIndex.js";

test("isRecoveryUrl recognises only usable password reset links", () => {
  assert.equal(isRecoveryUrl("#access_token=a&refresh_token=b&type=recovery"), true);
  assert.equal(isRecoveryUrl("", "?type=recovery"), true);
  assert.equal(isRecoveryUrl("#access_token=a&type=signup"), false);
  assert.equal(isRecoveryUrl("#error_code=otp_expired&type=recovery"), false);
  assert.equal(isRecoveryUrl(), false);
});

test("validateNewPassword checks length and confirmation", () => {
  assert.match(validateNewPassword("short", "short"), /8 characters/);
  assert.match(validateNewPassword("longenough", "different"), /do not match/);
  assert.equal(validateNewPassword("longenough", "longenough"), "");
});

test("buildSearchPattern quotes and escapes filter syntax", () => {
  assert.equal(buildSearchPattern("cells"), '"%cells%"');
  assert.equal(buildSearchPattern("a,b (c)"), '"%a,b (c)%"');
  assert.equal(buildSearchPattern('say "hi"'), '"%say \\"hi\\"%"');
  assert.equal(buildSearchPattern("50%"), '"%50\\\\%%"');
});

test("a level is new only when this user was seen at a lower one", () => {
  assert.equal(hasNewLevel(null, 7), false);
  assert.equal(hasNewLevel("6", 7), true);
  assert.equal(hasNewLevel("7", 7), false);
});

test("weekly progress places sessions on their local calendar day", () => {
  const now = new Date();
  const earlyToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30);
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { chart, totalHours } = calculateWeeklyProgress([
    { Date: earlyToday.toISOString(), Duration: "1" },
    { Date: key, Duration: "0.5" },
  ]);
  assert.equal(chart.at(-1).key, key);
  assert.equal(chart.at(-1).hours, 1.5);
  assert.equal(totalHours, 1.5);
});

test("shared dialogs layer above study rooms", () => {
  assert.ok(Z_INDEX.MODAL_BACKDROP > 1100);
  assert.ok(Z_INDEX.MODAL_PANEL >= Z_INDEX.MODAL_BACKDROP);
});
