import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { rehypeNoteBlocks } from "../src/lib/noteBlocks.js";
import { NOTE_FORMATS, noteRequest } from "../src/lib/noteFormats.js";
import { noteBody, notePreview, plainNote, readingMinutes } from "../src/lib/noteText.js";
import { MAX_MESSAGE_LENGTH } from "../src/lib/aiTutor.js";

const html = (content, title) => renderToStaticMarkup(
  React.createElement(ReactMarkdown, { remarkPlugins: [remarkGfm, remarkMath], rehypePlugins: [rehypeNoteBlocks] }, noteBody(content, title)),
);

test("labelled quotes become panels and other quotes stay quotes", () => {
  assert.match(html("> **Key idea:** Energy is conserved."), /<blockquote data-panel="idea" data-label="Key idea">\s*<p>Energy is conserved\.<\/p>/);
  assert.match(html("> **Common mistake**: mixing them up"), /data-panel="mistake"[^>]*>\s*<p>mixing them up/);
  assert.match(html("> **Definition:**\n>\n> A cell is small."), /data-panel="definition"[^>]*>\s*<p>A cell is small/);
  assert.doesNotMatch(html("> To be or not to be"), /data-panel/);
  assert.doesNotMatch(html("> **Shakespeare** wrote this"), /data-panel/);
  assert.doesNotMatch(html("> **Shakespeare:** wrote this"), /data-panel/);
});

test("an answer is hidden, also when it follows the question without an empty line", () => {
  for (const text of ["> **Question:** Why?\n>\n> **Answer:** Because.\n>\n> More.", "> **Question:** Why?\n> **Answer:** Because.\n>\n> More."]) {
    assert.match(html(text), /Why\?\s*<\/p><details><summary>Show answer<\/summary><p>Because\.<\/p><p>More\.<\/p><\/details>/);
  }
  assert.doesNotMatch(html("> **Question:** Why?"), /<details>/);
});

test("sections are numbered for the list of contents", () => {
  assert.match(html("## One\n\n### Part\n\n## The $x^2$ rule"), /id="note-section-1" data-section="One".*<h3>Part.*id="note-section-2" data-section="The x\^2 rule"/s);
});

test("a first heading that repeats the title is left out", () => {
  assert.equal(noteBody("# Cell Structure\n\nCells.", "Cell structure"), "Cells.");
  assert.equal(noteBody("# Overview\n\nCells.", "Cell structure"), "# Overview\n\nCells.");
});

test("money is not read as maths, and formulas are", () => {
  assert.doesNotMatch(html("It costs $5 and $10 today."), /math/);
  assert.match(html("It costs $5 and $10 today."), /\$5 and \$10/);
  assert.match(html("It costs $5. Then $x + 1$ follows."), /\$5\. Then <code class="language-math math-inline">x \+ 1/);
  assert.match(html("so \\(a^2\\) and"), /math-inline">a\^2/);
  assert.match(html("Text\n\n$$E = mc^2$$\n\nMore"), /math-display">E = mc\^2/);
  assert.match(html("> **Key idea:** Look:\n>\n> $$E = mc^2$$"), /data-panel="idea".*math-display">E = mc\^2/s);
  assert.match(html("`echo $A $B`"), /<code>echo \$A \$B<\/code>/);
});

test("plain text keeps the words and drops the Markdown", () => {
  const plain = plainNote("## Terms\n\n| Term | Meaning |\n|---|:---|\n| **Cell** | unit |\n\n- one\n- a_b < c\n\n> **Key idea:** $x^2$ costs $5");
  assert.equal(plain, "Terms\n\nTerm, Meaning\nCell, unit\n\n- one\n- a_b < c\n\nKey idea: x^2 costs $5");
  assert.equal(notePreview({ title: "A", content: "# A\n\n- one\n- **two**" }), "one two");
  assert.equal(notePreview({ title: "A", content: null }), "");
  assert.equal(readingMinutes("word ".repeat(600)), 3);
});

test("every format fits in one message to Lumo with room for file names", () => {
  assert.equal(new Set(NOTE_FORMATS.map((format) => format.id)).size, NOTE_FORMATS.length);
  for (const { id, layout } of NOTE_FORMATS) {
    const request = noteRequest({ formatId: id, useResources: true, resourceTitles: ["Chapter 1.pdf"] });
    assert.ok(request.includes(layout));
    assert.match(request, /Chapter 1\.pdf/);
    assert.ok(request.length < MAX_MESSAGE_LENGTH - 1000, `${id}: ${request.length}`);
  }
  assert.match(noteRequest({ formatId: "guide", useResources: false, resourceTitles: ["x.pdf"] }), /Do not use my uploaded resources/);
});
