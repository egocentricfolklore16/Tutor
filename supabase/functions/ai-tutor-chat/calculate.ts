// The tutor's calculator. It reads expressions itself, so text from the model is never run as code.
// Fractions stay exact: 0.1 + 0.2 is 0.3 and 1/3 * 3 is 1. No Deno APIs, so it can be unit-tested.

const MAX_LENGTH = 300;
const MAX_EXPRESSIONS = 12;
const MAX_DEPTH = 40;
/** Exact numbers longer than this are worked out approximately instead. */
const MAX_BITS = 4096;
const SIGNIFICANT_DIGITS = 12;

export class CalcError extends Error {}

/** An exact fraction (d > 0, in lowest terms), or an approximate number. */
type Value = { n: bigint; d: bigint } | number;

const isExact = (v: Value): v is { n: bigint; d: bigint } => typeof v !== "number";
const abs = (n: bigint) => (n < 0n ? -n : n);
const bits = (n: bigint) => abs(n).toString(16).length * 4;
const gcd = (a: bigint, b: bigint): bigint => {
  [a, b] = [abs(a), abs(b)];
  while (b) [a, b] = [b, a % b];
  return a;
};

function toNumber(v: Value): number {
  if (!isExact(v)) return v;
  // Very long whole numbers don't fit in a number, so drop the digits that wouldn't count anyway.
  const extra = BigInt(Math.max(0, Math.max(bits(v.n), bits(v.d)) - 1000));
  return Number(v.n >> extra) / Number(v.d >> extra);
}

function approximate(x: number): number {
  if (Number.isNaN(x)) throw new CalcError("that has no real answer");
  if (!Number.isFinite(x)) throw new CalcError("the result is too large");
  return x;
}

function fraction(n: bigint, d = 1n): Value {
  if (d === 0n) throw new CalcError("division by zero");
  const common = gcd(n, d) || 1n;
  const sign = d < 0n ? -1n : 1n;
  const v = { n: (sign * n) / common, d: (sign * d) / common };
  return Math.max(bits(v.n), bits(v.d)) > MAX_BITS ? approximate(toNumber(v)) : v;
}

const whole = (n: number) => fraction(BigInt(n));

function add(a: Value, b: Value): Value {
  if (isExact(a) && isExact(b)) return fraction(a.n * b.d + b.n * a.d, a.d * b.d);
  const [x, y] = [toNumber(a), toNumber(b)];
  // sqrt(2)^2 - 2 is 0, not 0.0000000000000004.
  return Math.abs(x + y) < 1e-14 * Math.abs(x) ? whole(0) : approximate(x + y);
}
const negate = (a: Value): Value => (isExact(a) ? { n: -a.n, d: a.d } : -a);
const subtract = (a: Value, b: Value) => add(a, negate(b));
function multiply(a: Value, b: Value): Value {
  return isExact(a) && isExact(b) ? fraction(a.n * b.n, a.d * b.d) : approximate(toNumber(a) * toNumber(b));
}
function divide(a: Value, b: Value): Value {
  if (toNumber(b) === 0) throw new CalcError("division by zero");
  return isExact(a) && isExact(b) ? fraction(a.n * b.d, a.d * b.n) : approximate(toNumber(a) / toNumber(b));
}

/** The exact root when there is one, such as sqrt(9/4) or cbrt(-8). */
function root(v: Value, degree: number): Value {
  const x = toNumber(v);
  if (x < 0 && degree % 2 === 0) throw new CalcError("an even root of a negative number is not real");
  const near = (n: number) => Math.sign(n) * Math.pow(Math.abs(n), 1 / degree);
  if (isExact(v)) {
    const parts = [v.n, v.d].map((part) => {
      const guess = Math.round(near(Number(part)));
      return Number.isSafeInteger(guess) && BigInt(guess) ** BigInt(degree) === part ? BigInt(guess) : null;
    });
    if (parts[0] !== null && parts[1] !== null) return fraction(parts[0], parts[1]);
  }
  return approximate(near(x));
}

function power(base: Value, exponent: Value): Value {
  if (toNumber(base) === 0 && toNumber(exponent) < 0) throw new CalcError("division by zero");
  if (isExact(base) && isExact(exponent)) {
    const size = abs(exponent.n);
    if (exponent.d === 1n && size * BigInt(Math.max(bits(base.n), bits(base.d))) <= BigInt(MAX_BITS)) {
      return exponent.n < 0n ? fraction(base.d ** size, base.n ** size) : fraction(base.n ** size, base.d ** size);
    }
    // x^(1/2) and x^(2/3), including odd roots of negative numbers.
    if (exponent.d > 1n && exponent.d <= 9n && size <= 64n) return power(root(base, Number(exponent.d)), fraction(exponent.n));
  }
  return approximate(Math.pow(toNumber(base), toNumber(exponent)));
}

function asWhole(v: Value, max: number, name: string): number {
  if (!isExact(v) || v.d !== 1n || v.n < 0n || v.n > BigInt(max)) throw new CalcError(`${name} needs whole numbers from 0 to ${max}`);
  return Number(v.n);
}

function product(from: number, to: number): bigint {
  let result = 1n;
  for (let i = from; i <= to; i += 1) result *= BigInt(i);
  return result;
}
const factorial = (v: Value) => fraction(product(1, asWhole(v, 170, "a factorial")));

/** Models forget whether a bare 30 means degrees, so they have to say. */
function angle(v: Value): number {
  if (isExact(v) && v.n !== 0n) throw new CalcError("write the angle as 30deg, or 30rad, or with pi");
  return toNumber(v);
}
/** sin(180deg) is 0, not 0.00000000000000012. */
const trig = (x: number): Value => (Math.abs(x - Math.round(x * 2) / 2) < 1e-14 ? fraction(BigInt(Math.round(x * 2)), 2n) : x);
function inUnit(v: Value, name: string): number {
  if (Math.abs(toNumber(v)) > 1) throw new CalcError(`${name} needs a number from -1 to 1`);
  return toNumber(v);
}
function positive(v: Value): number {
  const x = toNumber(v);
  if (x <= 0) throw new CalcError("a logarithm needs a number above 0");
  return x;
}
function logarithm(v: Value, base: Value): Value {
  const [x, b] = [positive(v), positive(base)];
  if (b === 1) throw new CalcError("a logarithm can't have base 1");
  const result = Math.log(x) / Math.log(b);
  // log(1000) is exactly 3.
  const near = Math.round(result);
  if (isExact(v) && isExact(base) && Math.abs(result - near) < 1e-9) {
    const back = power(base, whole(near));
    if (isExact(back) && back.n === v.n && back.d === v.d) return whole(near);
  }
  return approximate(result);
}

const total = (list: Value[]) => list.reduce(add);
const mean = (list: Value[]) => divide(total(list), whole(list.length));
const compare = (a: Value, b: Value) => (isExact(a) && isExact(b) ? Number(a.n * b.d > b.n * a.d) - Number(a.n * b.d < b.n * a.d) : Math.sign(toNumber(a) - toNumber(b)));
const sorted = (list: Value[]) => [...list].sort(compare);
function median(list: Value[]): Value {
  const s = sorted(list);
  const middle = s.length >> 1;
  return s.length % 2 ? s[middle] : mean([s[middle - 1], s[middle]]);
}
function spreadOf(list: Value[], divisor: number): Value {
  if (divisor < 1) throw new CalcError("a sample standard deviation needs at least two numbers");
  const centre = mean(list);
  return divide(total(list.map((v) => power(subtract(v, centre), whole(2)))), whole(divisor));
}
function round(v: Value, places: Value): Value {
  const scale = 10n ** BigInt(asWhole(places, 12, "round"));
  if (!isExact(v)) return fraction(BigInt(Math.round(approximate(v * Number(scale)))), scale);
  const doubled = 2n * abs(v.n) * scale + v.d;
  return fraction((v.n < 0n ? -1n : 1n) * (doubled / (2n * v.d)), scale);
}
function floor(v: Value): Value {
  if (!isExact(v)) return fraction(BigInt(Math.floor(v)));
  return fraction((v.n - (((v.n % v.d) + v.d) % v.d)) / v.d);
}
function integers(list: Value[], name: string): bigint[] {
  return list.map((v) => {
    if (!isExact(v) || v.d !== 1n) throw new CalcError(`${name} needs whole numbers`);
    return v.n;
  });
}

// [fewest inputs, most inputs, work]
const FUNCTIONS: Record<string, [number, number, (...args: Value[]) => Value]> = {
  sqrt: [1, 1, (v) => root(v, 2)],
  cbrt: [1, 1, (v) => root(v, 3)],
  abs: [1, 1, (v) => (toNumber(v) < 0 ? negate(v) : v)],
  exp: [1, 1, (v) => approximate(Math.exp(toNumber(v)))],
  ln: [1, 1, (v) => (toNumber(v) === 1 ? whole(0) : Math.log(positive(v)))],
  log: [1, 2, (v, base = whole(10)) => logarithm(v, base)],
  sin: [1, 1, (v) => trig(Math.sin(angle(v)))],
  cos: [1, 1, (v) => trig(Math.cos(angle(v)))],
  tan: [1, 1, (v) => {
    if (Math.abs(Math.cos(angle(v))) < 1e-14) throw new CalcError("tan is not defined at that angle");
    return trig(Math.tan(angle(v)));
  }],
  asin: [1, 1, (v) => Math.asin(inUnit(v, "asin"))],
  acos: [1, 1, (v) => Math.acos(inUnit(v, "acos"))],
  atan: [1, 1, (v) => Math.atan(toNumber(v))],
  round: [1, 2, (v, places = whole(0)) => round(v, places)],
  floor: [1, 1, floor],
  ceil: [1, 1, (v) => negate(floor(negate(v)))],
  mod: [2, 2, (a, b) => subtract(a, multiply(b, floor(divide(a, b))))],
  gcd: [2, 50, (...list) => fraction(integers(list, "gcd").reduce(gcd))],
  lcm: [2, 50, (...list) => fraction(integers(list, "lcm").reduce((a, b) => (a && b ? abs(a * b) / gcd(a, b) : 0n)))],
  ncr: [2, 2, (n, k) => {
    const [a, b] = [asWhole(n, 1000, "nCr"), asWhole(k, 1000, "nCr")];
    return b > a ? whole(0) : fraction(product(a - Math.min(b, a - b) + 1, a), product(1, Math.min(b, a - b)));
  }],
  npr: [2, 2, (n, k) => {
    const [a, b] = [asWhole(n, 300, "nPr"), asWhole(k, 300, "nPr")];
    return b > a ? whole(0) : fraction(product(a - b + 1, a));
  }],
  min: [1, 50, (...list) => sorted(list)[0]],
  max: [1, 50, (...list) => sorted(list)[list.length - 1]],
  sum: [1, 50, (...list) => total(list)],
  mean: [1, 50, (...list) => mean(list)],
  median: [1, 50, (...list) => median(list)],
  variance: [1, 50, (...list) => spreadOf(list, list.length - 1)],
  stdev: [1, 50, (...list) => root(spreadOf(list, list.length - 1), 2)],
  variancep: [1, 50, (...list) => spreadOf(list, list.length)],
  stdevp: [1, 50, (...list) => root(spreadOf(list, list.length), 2)],
};
const CONSTANTS: Record<string, Value> = { pi: Math.PI, e: Math.E, deg: Math.PI / 180, rad: 1.0 };

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![\d.])|\.\d+)|([a-z]+)|(<=|>=|[-+*/^!%(),=<>~]))/iy;

function tidy(raw: string): string {
  return raw
    .replace(/[×·∙⋅]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/π/g, "pi").replace(/√/g, "sqrt")
    .replace(/²/g, "^2").replace(/³/g, "^3").replace(/°/g, "deg").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≈/g, "~")
    .replace(/\*\*/g, "^").replace(/==/g, "=").replace(/[[{]/g, "(").replace(/[\]}]/g, ")").trim();
}

type Token = { kind: "number" | "name" | "sign"; text: string };

function tokens(text: string): Token[] {
  const found: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) throw new CalcError(`can't read "${text.slice(at, at + 12).trim()}"`);
    found.push(m[1] ? { kind: "number", text: m[1] } : m[2] ? { kind: "name", text: m[2] } : { kind: "sign", text: m[3] });
  }
  return found;
}

function readNumber(text: string): Value {
  const [digits, exponent = "0"] = text.toLowerCase().split("e");
  const [before, after = ""] = digits.split(".");
  const shift = Number(exponent) - after.length;
  if (Math.abs(shift) > 400) throw new CalcError("that number is too long");
  const n = BigInt(before + after);
  return shift < 0 ? fraction(n, 10n ** BigInt(-shift)) : fraction(n * 10n ** BigInt(shift));
}

type Variables = Record<string, Value>;

/** `size` collects the largest number that was added up, to judge how much rounding matters when the answer is 0. */
function parse(list: Token[], variables: Variables, size = { largest: 0 }): Value {
  let at = 0;
  let depth = 0;
  const peek = (text: string) => list[at]?.kind === "sign" && list[at].text === text;
  const take = (text: string) => peek(text) && Boolean((at += 1));
  const need = (text: string) => {
    if (!take(text)) throw new CalcError(list[at]?.text === "," ? "write numbers without commas, such as 1000" : `"${text}" is missing`);
  };

  const sum = (): Value => {
    if ((depth += 1) > MAX_DEPTH) throw new CalcError("too many brackets");
    let left = term();
    while (peek("+") || peek("-")) {
      const isPlus = take("+") || !take("-");
      const right = term();
      size.largest = Math.max(size.largest, Math.abs(toNumber(left)), Math.abs(toNumber(right)));
      left = isPlus ? add(left, right) : subtract(left, right);
    }
    depth -= 1;
    return left;
  };
  const term = (): Value => {
    let left = signed();
    let divided = false;
    while (at < list.length) {
      if (take("*")) [left, divided] = [multiply(left, signed()), false];
      else if (take("/")) [left, divided] = [divide(left, signed()), true];
      else if (list[at].kind === "name" || peek("(")) {
        // 2x and 2(3 + 4). But is 1/2x half of x, or 1 over 2x?
        if (divided) throw new CalcError("add brackets or * to show what is divided, such as 1/(2*x)");
        left = multiply(left, powered());
      } else if (list[at].kind === "number") throw new CalcError(`a sign is missing before ${list[at].text}`);
      else break;
    }
    return left;
  };
  const signed = (): Value => {
    let sign = 1;
    while (peek("-") || peek("+")) if (list[at++].text === "-") sign = -sign;
    const v = powered();
    return sign < 0 ? negate(v) : v;
  };
  const powered = (): Value => {
    const base = marked();
    // Right to left: 2^3^2 is 2^9. The exponent may have its own sign.
    return take("^") ? power(base, signed()) : base;
  };
  const marked = (): Value => {
    let v = single();
    while (peek("!") || peek("%")) v = take("!") ? factorial(v) : (need("%"), divide(v, whole(100)));
    // A unit belongs to its number, so 1/30deg is 1/(30deg).
    const unit = list[at]?.kind === "name" ? list[at].text.toLowerCase() : "";
    if (unit !== "deg" && unit !== "rad") return v;
    at += 1;
    return multiply(v, CONSTANTS[unit]);
  };
  const single = (): Value => {
    const token = list[at];
    if (!token) throw new CalcError("the expression is not finished");
    at += 1;
    if (token.kind === "number") return readNumber(token.text);
    if (token.kind === "sign") {
      if (token.text !== "(") throw new CalcError(`"${token.text}" is out of place`);
      const v = sum();
      need(")");
      return v;
    }
    if (Object.hasOwn(variables, token.text)) return variables[token.text];
    const name = token.text.toLowerCase();
    if (Object.hasOwn(FUNCTIONS, name)) {
      const [fewest, most, work] = FUNCTIONS[name];
      need("(");
      const args = [sum()];
      while (take(",")) args.push(sum());
      need(")");
      if (args.length < fewest || args.length > most) throw new CalcError(`${token.text} got the wrong number of inputs`);
      return work(...args);
    }
    if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name];
    throw new CalcError(`"${token.text}" is unknown. Give letters a value in "variables"`);
  };

  const result = sum();
  if (at < list.length) throw new CalcError(peek(",") ? "write numbers without commas, such as 1000" : `"${list[at].text}" is out of place`);
  return result;
}

/** 7/3 as "7/3 ≈ 2.33333333333", 3/10 as "0.3" and sqrt(2) as "≈ 1.41421356237". */
function say(v: Value): string {
  const rounded = String(Number(toNumber(v).toPrecision(SIGNIFICANT_DIGITS)));
  if (!isExact(v)) return `≈ ${rounded}`;
  if (v.d === 1n) return bits(v.n) <= 100 ? String(v.n) : `≈ ${rounded}`;
  // The decimal is exact if it leads back to the same fraction.
  const back = readNumber(rounded.replace(/^-/, ""));
  if (isExact(back) && back.n === abs(v.n) && back.d === v.d) return rounded;
  return bits(v.n) + bits(v.d) <= 100 ? `${v.n}/${v.d} ≈ ${rounded}` : `≈ ${rounded}`;
}

interface Outcome {
  text: string;
  /** For a comparison: whether it holds, and whether it is at least close. */
  holds?: boolean;
  close?: boolean;
}

const COMPARISONS = ["=", "<", ">", "<=", ">=", "~"];
const difference = (a: number, b: number) => Math.abs(a - b) / (Math.max(Math.abs(a), Math.abs(b)) || 1);

/** Works out one expression, or checks one comparison such as "3*5 + 5 = 20". Throws CalcError when it can't. */
export function evaluate(raw: unknown, variables: Variables = {}): Outcome {
  if (typeof raw !== "string" || !raw.trim()) throw new CalcError("the expression is empty");
  if (raw.length > MAX_LENGTH) throw new CalcError("the expression is too long. Split it up");
  const list = tokens(tidy(raw));
  const signs = list.flatMap((t, i) => (t.kind === "sign" && COMPARISONS.includes(t.text) ? [i] : []));
  if (!signs.length) return { text: say(parse(list, variables)) };
  if (signs.length > 1) throw new CalcError("compare two sides at a time");

  const sign = list[signs[0]].text;
  const size = { largest: 0 };
  const [left, right] = [parse(list.slice(0, signs[0]), variables, size), parse(list.slice(signs[0] + 1), variables, size)];
  const [l, r] = [toNumber(left), toNumber(right)];
  const apart = difference(l, r);
  const equal = isExact(left) && isExact(right) ? compare(left, right) === 0 : apart < 1e-9;
  const order = equal ? 0 : compare(left, right);
  const holds = sign === "=" ? equal : sign === "~" ? apart < 0.01 : sign === "<" ? order < 0 : sign === ">" ? order > 0 : sign === "<=" ? order <= 0 : order >= 0;
  // Two whole numbers are not a matter of rounding. Next to 0, compare with the numbers that led there.
  const isWhole = (v: Value) => isExact(v) && v.d === 1n;
  const nearZero = (l === 0 || r === 0) && Math.abs(l - r) < 0.001 * size.largest;
  const rounded = sign === "=" && !(isWhole(left) && isWhole(right)) && (apart < 0.01 || nearZero);
  const close = holds || rounded;
  const verdict = holds ? "TRUE" : close ? "NOT EXACT, but close enough to be rounding" : "FALSE";
  return { text: `${verdict} (left side ${say(left)}, right side ${say(right)})`, holds, close };
}

function readVariables(raw: unknown): Variables {
  const variables: Variables = {};
  if (!raw || typeof raw !== "object") return variables;
  for (const [name, value] of Object.entries(raw).slice(0, 20)) {
    if (!/^[a-z]+$/i.test(name)) throw new CalcError(`"${name.slice(0, 20)}" can't be a variable. Use letters only`);
    if (Object.hasOwn(FUNCTIONS, name.toLowerCase())) throw new CalcError(`"${name}" is a function. Use another letter`);
    variables[name] = parse(tokens(tidy(String(value).slice(0, MAX_LENGTH))), variables);
  }
  return variables;
}

const reason = (err: unknown) => (err instanceof CalcError ? err.message : "it could not be worked out");

/** What the tutor's calculate tool returns: one line for each expression, or an error for the ones it can't read. */
export function calculate(args: any): { results: string[] } | { error: string } {
  const list = (Array.isArray(args?.expressions) ? args.expressions : [args?.expressions]).slice(0, MAX_EXPRESSIONS);
  if (!list.some((item: unknown) => typeof item === "string" && item.trim())) return { error: "MISSING_EXPRESSION: pass what to work out in expressions." };
  let variables: Variables;
  try {
    variables = readVariables(args.variables);
  } catch (err) {
    return { error: `INVALID_VARIABLES: ${reason(err)}.` };
  }
  return {
    results: list.map((item: unknown) => {
      const shown = String(item ?? "").slice(0, MAX_LENGTH);
      try {
        const { text, holds } = evaluate(item, variables);
        return holds === undefined ? `${shown} ${text.startsWith("≈") ? text : `= ${text}`}` : `${shown}: ${text}`;
      } catch (err) {
        return `${shown}: NOT WORKED OUT, ${reason(err)}.`;
      }
    }),
  };
}

/** True when a quiz question's own check shows that the marked answer is wrong. A check that can't be read proves nothing. */
export function isDisproved(check: unknown): boolean {
  if (typeof check !== "string" || !check.trim()) return false;
  try {
    return evaluate(check).close === false;
  } catch {
    return false;
  }
}
