import assert from "node:assert/strict";
import test from "node:test";
import { describeAway, findCycle, formatClock, secondsUntil, workSecondsLeft } from "../src/lib/focusCycle.js";
import { fillNoise } from "../src/lib/focusSound.js";

test("a round counts study time only from when it began", () => {
  const cycle = findCycle("25-5");
  assert.equal(workSecondsLeft(cycle, 600, 600), 1500);
  assert.equal(workSecondsLeft(cycle, 600, 660), 1440);
  assert.equal(workSecondsLeft(cycle, 600, 99999), 0);
  assert.equal(workSecondsLeft(findCycle("off"), 0, 10), null);
});

test("an unknown cycle means no breaks", () => assert.equal(findCycle("nope").id, "off"));

test("a break follows the real time", () => {
  assert.equal(secondsUntil(10_000, 9_001), 1);
  assert.equal(secondsUntil(10_000, 50_000), 0);
});

test("the clock shows hours only when there are any", () => {
  assert.deepEqual([0, 65, 3600, 3725, -4, null].map(formatClock), ["00:00", "01:05", "01:00:00", "01:02:05", "00:00", "00:00"]);
});

test("only a real absence is mentioned", () => {
  assert.deepEqual([0, 29_000, 30_000, 61_000, 180_000].map(describeAway), ["", "", "1 minute", "1 minute", "3 minutes"]);
});

test("background noise loops without a click and never gets too loud", () => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const samples = fillNoise(new Float32Array(48000), "brown", 4000, random);
  const step = (a, b) => Math.abs(samples[a] - samples[b]);
  let largest = 0;
  for (let index = 1; index < samples.length; index += 1) largest = Math.max(largest, step(index, index - 1));
  assert.ok(step(0, samples.length - 1) <= largest * 1.5);
  assert.ok(samples.every((sample) => Math.abs(sample) <= 1));
});
