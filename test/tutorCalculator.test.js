import assert from "node:assert/strict";
import test from "node:test";
import { calculate, evaluate, isDisproved } from "../supabase/functions/ai-tutor-chat/calculate.ts";

const is = (cases) => Object.entries(cases).forEach(([expression, expected]) => assert.equal(evaluate(expression).text, expected, expression));
const fails = (cases) => Object.entries(cases).forEach(([expression, reason]) => assert.throws(() => evaluate(expression), reason, expression));

test("arithmetic is exact", () => is({
  "0.1 + 0.2": "0.3",
  "1/3 * 3": "1",
  "1/3 + 2": "7/3 ≈ 2.33333333333",
  "17.5% * 240": "42",
  "-7/2": "-3.5",
  "123456789 * 987654321": "121932631112635269",
  "3e8 * 2": "600000000",
  "6.02e23 / 1e23": "6.02",
  "1/1000000000": "1e-9",
}));

test("the order of operations follows school rules", () => is({
  "2 + 3 * 4": "14",
  "(2 + 3) * 4": "20",
  "-2^2": "-4",
  "(-2)^2": "4",
  "2^3^2": "512",
  "2^-2": "0.25",
  "8 / 4 / 2": "1",
  "10 - 4 - 3": "3",
  "2 * -3": "-6",
  "2(3 + 4)": "14",
  "(1 + 2)(3 + 4)": "21",
  "3!^2": "36",
  "5 × 6 ÷ 3 − 1": "9",
  "[2 + {1 + 1}]²": "16",
}));

test("roots, powers and logarithms", () => is({
  "sqrt(144)": "12",
  "sqrt(9/4)": "1.5",
  "sqrt(2)": "≈ 1.41421356237",
  "√(16)": "4",
  "cbrt(-27)": "-3",
  "8^(2/3)": "4",
  "(-8)^(1/3)": "-2",
  "log(1000)": "3",
  "log(8, 2)": "3",
  "log(0.01)": "-2",
  "ln(e)": "≈ 1",
  "2^100": "≈ 1.26765060023e+30",
}));

test("angles need a unit", () => {
  is({ "sin(30deg)": "0.5", "sin(30°)": "0.5", "cos(60 deg)": "0.5", "sin(pi)": "0", "tan(45deg)": "1", "sin(0)": "0", "cos(pi/6)": "≈ 0.866025403784", "asin(0.5)/deg": "≈ 30", "1/30deg": "≈ 1.9098593171", "(1 + pi) * 1e-20": "≈ 4.14159265359e-20", "sin(1rad)": "≈ 0.841470984808" });
  fails({ "sin(30)": /30deg/, "tan(90deg)": /not defined/, "asin(2)": /-1 to 1/ });
});

test("statistics and counting", () => is({
  "mean(2, 4, 9)": "5",
  "median(9, 1, 4, 2)": "3",
  "stdevp(2, 4, 4, 4, 5, 5, 7, 9)": "2",
  "variance(1, 2, 3, 4)": "5/3 ≈ 1.66666666667",
  "nCr(5, 2)": "10",
  "nCr(52, 5)": "2598960",
  "nPr(5, 2)": "20",
  "5!": "120",
  "gcd(12, 18)": "6",
  "lcm(4, 6)": "12",
  "mod(-7, 3)": "2",
  "round(2.675, 2)": "2.68",
  "round(-2.5)": "-3",
  "floor(-1.2)": "-2",
  "ceil(1.2)": "2",
  "max(1, 200)": "200",
}));

test("comparisons say whether a claim is right", () => {
  assert.equal(evaluate("3*5 + 5 = 20").holds, true);
  assert.equal(evaluate("0.1 + 0.2 = 0.3").holds, true);
  assert.equal(evaluate("sqrt(2)^2 = 2").holds, true);
  assert.match(evaluate("7 * 8 = 54").text, /^FALSE \(left side 56, right side 54\)/);
  assert.match(evaluate("10/3 = 3.33").text, /^NOT EXACT, but close/);
  assert.match(evaluate("1005 = 1006").text, /^FALSE/);
  assert.match(evaluate("100 - 99 = 2").text, /^FALSE/);
  assert.equal(evaluate("sqrt(2)^2 - 2 = 0").holds, true);
  assert.match(evaluate("1.4142^2 - 2 = 0").text, /^NOT EXACT/);
  assert.match(evaluate("1.5^2 - 2 = 0").text, /^FALSE/);
  assert.equal(evaluate("pi ≈ 3.14").holds, true);
  assert.equal(evaluate("2/3 > 0.6").holds, true);
  assert.equal(evaluate("2 <= 1").holds, false);
});

test("what can't be worked out is said, not guessed", () => fails({
  "1/0": /division by zero/,
  "0^-1": /division by zero/,
  "sqrt(-4)": /not real/,
  "ln(0)": /above 0/,
  "1/2x": /brackets/,
  "1,000 + 1": /without commas/,
  "2 3": /sign is missing/,
  "(1 + 2": /missing/,
  "2 +": /not finished/,
  "5 cm": /unknown/,
  "1 < 2 < 3": /two sides/,
  "1.2.3": /can't read/,
  "": /empty/,
}));

test("hostile or huge input is refused quickly", () => {
  const start = performance.now();
  fails({
    "constructor": /unknown/,
    "__proto__": /can't read/,
    "toString()": /unknown/,
    "process.exit(1)": /./,
    "fetch('x')": /./,
    "9^9^9^9": /too large/,
    "171!": /0 to 170/,
    "1e999": /too long/,
    [`${"(".repeat(60)}1${")".repeat(60)}`]: /too many brackets/,
    [`1${"+1".repeat(300)}`]: /too long/,
    "nCr(100000000, 5)": /0 to 1000/,
  });
  evaluate("170!^3 / 169!^3");
  assert.ok(performance.now() - start < 500);
});

test("the tool answers every line, with values for letters", () => {
  const { results } = calculate({ expressions: ["3x + 5 = 20", "x^2", "y + 1"], variables: { x: 5 } });
  assert.deepEqual(results, [
    "3x + 5 = 20: TRUE (left side 20, right side 20)",
    "x^2 = 25",
    'y + 1: NOT WORKED OUT, "y" is unknown. Give letters a value in "variables".',
  ]);
  assert.deepEqual(calculate({ expressions: ["x^2 - 5x + 6 = 0"], variables: { x: "-1/2" } }).results, ["x^2 - 5x + 6 = 0: FALSE (left side 8.75, right side 0)"]);
  assert.deepEqual(calculate({ expressions: "2+2" }).results, ["2+2 = 4"]);
  assert.match(calculate({}).error, /^MISSING_EXPRESSION/);
  assert.match(calculate({ expressions: ["1"], variables: { "x;y": 1 } }).error, /^INVALID_VARIABLES/);
  assert.equal(calculate({ expressions: Array(40).fill("1") }).results.length, 12);
});

test("a quiz question is dropped only when its check proves the answer wrong", () => {
  assert.equal(isDisproved("15% * 80 = 12"), false);
  assert.equal(isDisproved("15% * 80 = 14"), true);
  assert.equal(isDisproved("10/3 = 3.33"), false);
  assert.equal(isDisproved("x = 5"), false);
  assert.equal(isDisproved("12"), false);
  assert.equal(isDisproved(undefined), false);
});
