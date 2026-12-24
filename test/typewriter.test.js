import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {
  normalizeMathDelimiters,
  sanitizePartialMarkdown,
} from "../src/lib/sanitizePartialMarkdown.js";

test("sanitizePartialMarkdown returns empty string for null or empty text", () => {
  assert.equal(sanitizePartialMarkdown(null), "");
  assert.equal(sanitizePartialMarkdown(""), "");
});

test("sanitizePartialMarkdown leaves balanced markdown untouched", () => {
  const completeText = "Here is **bold** text and `inline code` and a block:\n```js\nconsole.log(1);\n```";
  assert.equal(sanitizePartialMarkdown(completeText), completeText);
});

test("sanitizePartialMarkdown closes unclosed triple backtick code fences", () => {
  const partial = "Here is code:\n```js\nconst x = 10;";
  const expected = "Here is code:\n```js\nconst x = 10;\n```";
  assert.equal(sanitizePartialMarkdown(partial), expected);
});

test("sanitizePartialMarkdown closes unclosed single backtick inline code", () => {
  const partial = "Try using `const x = 5";
  const expected = "Try using `const x = 5`";
  assert.equal(sanitizePartialMarkdown(partial), expected);
});

test("sanitizePartialMarkdown closes unclosed block LaTeX $$ delimiters", () => {
  const partial = "The formula is:\n$$\\int_0^1 f(x)dx";
  const expected = "The formula is:\n$$\\int_0^1 f(x)dx\n$$";
  assert.equal(sanitizePartialMarkdown(partial), expected);
});

test("sanitizePartialMarkdown closes unclosed inline LaTeX $ math delimiters", () => {
  const partial = "When $x > 0";
  const expected = "When $x > 0$";
  assert.equal(sanitizePartialMarkdown(partial), expected);
});

test("sanitizePartialMarkdown leaves an unclosed currency amount alone", () => {
  assert.equal(sanitizePartialMarkdown("That costs $25.00"), "That costs $25.00");
});

test("normalizeMathDelimiters converts LaTeX inline and block delimiters", () => {
  assert.equal(
    normalizeMathDelimiters("Inline \\(x \\times 2\\), block:\n\\[x = 2\\]"),
    "Inline $x \\times 2$, block:\n$$x = 2$$"
  );
});

test("streaming LaTeX delimiters are closed for partial math rendering", () => {
  const inline = sanitizePartialMarkdown(normalizeMathDelimiters("Working through \\(x > 0"));
  const block = sanitizePartialMarkdown(normalizeMathDelimiters("The result is:\n\\[x^2 = 4"));
  assert.equal(inline, "Working through $x > 0$");
  assert.equal(block, "The result is:\n$$x^2 = 4\n$$");
});

test("math delimiters render with KaTeX without converting currency or brackets", () => {
  const source = normalizeMathDelimiters(
    "Inline \\(x \\times 2\\), then:\n\\[\nx^2 = 4\n\\]\nCost $25.00 [plain text]."
  );
  const html = renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      {
        remarkPlugins: [remarkMath],
        rehypePlugins: [[rehypeKatex, { throwOnError: false, strict: false }]],
      },
      source
    )
  );

  assert.equal((html.match(/class="katex"/g) || []).length, 2);
  assert.match(html, /Cost \$25\.00 \[plain text\]\./);
});

test("normalizeMathDelimiters leaves ordinary brackets and code unchanged", () => {
  const text = "[ordinary text] `$x$ \\(code\\)`\n```tex\n\\[code\\]\n```";
  assert.equal(normalizeMathDelimiters(text), text);
});
