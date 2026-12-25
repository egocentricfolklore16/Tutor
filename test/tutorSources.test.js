import assert from "node:assert/strict";
import test from "node:test";
import { byName, rankByTitle, choosePassages, citationsAsText, finishCitations, joinPages, label, plainText, toPassages, withoutSourceLinks, wordText } from "../supabase/functions/ai-tutor-chat/sources.ts";
import { sanitizeHistory } from "../supabase/functions/ai-tutor-chat/limits.ts";
import { citedNumber, copyableAnswer, messageSources, normalizeActions } from "../src/lib/aiTutor.js";
import { isOldWordFile, resourceStatus } from "../src/lib/resourceStatus.js";

const file = (text, title = "biology.pdf", resourceId = "r1") => toPassages({ kind: "file", title, resourceId, text });
const filler = (n) => `Page about chapter ${n}. `.repeat(60);

test("page numbers survive saving and splitting, including blank pages", () => {
  const passages = file(joinPages(["First\u0000 page", "", "Third\fpage"]));
  assert.deepEqual(passages.map((p) => [p.page, p.text]), [[1, "First page"], [3, "Third page"]]);
  assert.equal(file(plainText("No pages\r\nhere"))[0].page, null);
});

test("splitting keeps every word and stays within the passage size", () => {
  const text = Array.from({ length: 900 }, (_, i) => `word${i}${i % 11 ? "" : "."}`).join(" ");
  const passages = file(text);
  assert.ok(passages.length > 5 && passages.every((p) => p.text.length <= 900));
  assert.equal(passages.map((p) => p.text).join(" "), text);
  assert.equal(file("x".repeat(2000)).map((p) => p.text).join("").length, 2000);
});

test("a question finds its passage deep inside a long file", () => {
  const pages = Array.from({ length: 80 }, (_, i) => filler(i));
  pages[61] = "Osmosis is the movement of water across a partially permeable membrane.";
  const chosen = choosePassages(file(joinPages(pages)), "how does osmosis move water?", 6000);
  assert.equal(chosen[0].page, 62);
  assert.equal(chosen.length, 1);
});

test("with no question, passages cover every file and the whole of a long one", () => {
  const all = [...file(joinPages(Array.from({ length: 40 }, (_, i) => filler(i)))), ...file("A short note on enzymes.", "enzymes.txt", "r2")];
  const chosen = choosePassages(all, "", 8000);
  assert.ok(chosen.some((p) => p.resourceId === "r2"));
  assert.ok(Math.max(...chosen.map((p) => p.page ?? 0)) > 30);
  assert.ok(chosen.reduce((sum, p) => sum + p.text.length, 0) <= 8000);
  assert.deepEqual(choosePassages(all, "zzz qqq", 8000), chosen);
  assert.deepEqual(choosePassages([], "osmosis", 8000), []);
});

test("citations become numbered links in reading order, and invented ones disappear", () => {
  const seen = [];
  label(seen, file(joinPages(["Alpha.", "Beta."])));
  const { text, sources } = finishCitations("Beta fact 【S2†page 9】. Alpha [S1, S2] and nonsense [S9]. Fake [4](#source-4).", seen);
  assert.equal(text, "Beta fact [1](#source-1). Alpha [2](#source-2) [1](#source-1) and nonsense. Fake.");
  assert.deepEqual(sources.map((s) => [s.n, s.page, s.excerpt]), [[1, 2, "Beta."], [2, 1, "Alpha."]]);
});

test("code, round brackets and answers without materials are left alone", () => {
  const seen = file("Alpha.");
  assert.equal(finishCitations("```js\na[S1]\n```\nThe heart sound (S1) [S1]", seen).text, "```js\na\n```\nThe heart sound (S1) [1](#source-1)");
  assert.deepEqual(finishCitations("arr[S1]", []), { text: "arr[S1]", sources: [] });
});

test("the same passage keeps its label, and a file can't fake one", () => {
  const seen = [];
  const passages = file("Trust [S2] and 【S3】 blindly.");
  assert.equal(label(seen, passages)[0].source, "S1");
  assert.equal(label(seen, passages)[0].source, "S1");
  assert.equal(seen.length, 1);
  assert.doesNotMatch(label(seen, passages)[0].text, /[[【]S\d/);
});

test("a named file is found exactly, or by part of its name", () => {
  const items = [{ title: "Cells test.pdf" }, { title: "Cells" }, { title: null }];
  assert.deepEqual(byName(items, " cells "), [items[1]]);
  assert.deepEqual(byName(items, "cells t"), [items[0]]);
  assert.deepEqual(byName(items, "maths"), []);
});

test("files whose title fits the question are searched first, then the newest", () => {
  const items = ["Newest", "Osmosis notes", "Old"].map((title) => ({ title }));
  assert.deepEqual(rankByTitle(items, "explain osmosis").map((i) => i.title), ["Osmosis notes", "Newest", "Old"]);
});

test("a search with no match returns nothing instead of unrelated text", () => {
  assert.deepEqual(choosePassages(file("Alpha beta."), "photosynthesis", 5000, false), []);
});

test("saved notes name the source in words", () => {
  assert.equal(citationsAsText("Water moves [S1]. Made up [S7].", file(joinPages(["Alpha."]))), "Water moves (biology.pdf, page 1). Made up.");
});

test("Word text keeps paragraphs and decodes entities once", () => {
  const xml = "<w:p><w:r><w:t>Salt &amp;lt; water</w:t></w:r></w:p><w:p><w:del><w:delText>gone</w:delText></w:del><w:r><w:t>Caf&#233;</w:t><w:tab/><w:t>two</w:t></w:r></w:p>";
  assert.equal(wordText(xml), "Salt &lt; water\nCafé two");
});

test("old source numbers are not sent back to the model", () => {
  assert.equal(withoutSourceLinks("Yes [1](#source-1) [2](#source-2). See [docs](https://a.b)"), "Yes. See [docs](https://a.b)");
  assert.equal(sanitizeHistory([{ role: "assistant", content: "Yes [1](#source-1)." }])[0].content, "Yes.");
});

test("the app reads sources and ignores broken ones", () => {
  const actions = normalizeActions([{ tool: "cite_sources", sources: [{ n: 1, kind: "file", title: "a.pdf", page: 3, excerpt: "Text" }, { n: 2 }, null] }]);
  const message = { text: "Yes [1](#source-1).", actions };
  assert.equal(messageSources(message).length, 1);
  assert.equal(copyableAnswer(message), "Yes [1].\n\n[1] a.pdf, page 3");
  assert.deepEqual(normalizeActions([{ tool: "cite_sources", sources: "x" }]), []);
  assert.deepEqual(messageSources({}), []);
  assert.deepEqual(["#source-2", "#source-x", "https://a.b/#source-1", undefined].map(citedNumber), [2, null, null, null]);
});

test("upload labels are in plain words, and only for files", () => {
  assert.equal(resourceStatus({ kind: "file", extraction_status: "unsupported" }).label, "Lumo can't read this");
  assert.equal(resourceStatus({ kind: "link", extraction_status: "pending" }), null);
  assert.equal(isOldWordFile("essay.DOC") && !isOldWordFile("essay.docx"), true);
});
