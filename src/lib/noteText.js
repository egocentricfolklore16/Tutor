import { normalizeMathDelimiters } from "./sanitizePartialMarkdown.js";

const CODE_OR_FORMULA = /(```[\s\S]*?(?:```|$)|`[^`\n]*`|\$\$[\s\S]*?\$\$)/;
const WORDS_PER_MINUTE = 200;

const simple = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** "$5 and $10" is money, not a formula. Only a pair that hugs its contents counts as maths. */
function escapeMoney(text) {
  let result = "";
  let index = 0;
  while (index < text.length) {
    if (text[index] === "\\") {
      result += text.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (text[index] !== "$") {
      result += text[index];
      index += 1;
      continue;
    }
    const end = text.indexOf("$", index + 1);
    const inside = end === -1 ? "" : text.slice(index + 1, end);
    const isMaths = inside.trim() && !inside.includes("\n\n") && /^\s/.test(inside) === /\s$/.test(inside) && !/\d/.test(text[end + 1] || "");
    if (isMaths) {
      result += text.slice(index, end + 1);
      index = end + 1;
    } else {
      result += "\\$";
      index += 1;
    }
  }
  return result;
}

/** The Markdown to show: without a first heading that repeats the title, and with maths the renderer understands. */
export function noteBody(content, title = "") {
  const text = String(content || "").trim();
  const heading = text.match(/^#{1,2}[ \t]+(.+?)[ \t#]*(?:\n|$)/);
  const body = heading && simple(heading[1]) === simple(title) ? text.slice(heading[0].length).trim() : text;
  return normalizeMathDelimiters(body)
    // A formula alone on its line is only centred if its dollar signs have lines of their own.
    .replace(/^((?:[ \t]*>)*[ \t]*)\$\$([^$\n]+)\$\$[ \t]*$/gm, (_all, start, formula) => `${start}$$\n${start}${formula.trim()}\n${start}$$`)
    .split(CODE_OR_FORMULA)
    .map((part, index) => (index % 2 ? part : escapeMoney(part)))
    .join("");
}

/** The words of a note without Markdown, for .txt files. */
export function plainNote(content) {
  return escapeMoney(String(content || ""))
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    // Tables: drop the line under the headings, then put a comma between cells.
    .replace(/^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*(?:\n|$)/gm, "")
    .replace(/^[ \t]*\|(.+)\|[ \t]*$/gm, (_all, cells) => cells.split("|").map((cell) => cell.trim()).filter(Boolean).join(", "))
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, "")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^([ \t]*)[*+-][ \t]+(?:\[[ xX]\][ \t]+)?/gm, "$1- ")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1$2")
    .replace(/(?<!\\)\$/g, "")
    .replace(/\\\$/g, "$")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The same without list dashes, for reading aloud and previews. */
export const spokenNote = (content) => plainNote(content).replace(/^\s*- /gm, "");

export const notePreview = (note, length = 280) =>
  spokenNote(noteBody(note?.content, note?.title)).replace(/\s*\n\s*/g, " ").slice(0, length);

export const readingMinutes = (content) =>
  Math.max(1, Math.round(plainNote(content).split(/\s+/).length / WORDS_PER_MINUTE));
