// Splits the student's materials into passages, picks the ones that fit a question, and checks the
// tutor's citations. No Deno APIs, so it can be unit-tested.

/** Starts every page in saved text, so a passage can be traced to its page without a separate table. */
export const PAGE_MARK = "\f";
export const MAX_PAGES = 300;
export const MAX_SAVED_CHARS = 400_000;
const PASSAGE_CHARS = 900;

export interface Material {
  kind: "file" | "image" | "note";
  title: string;
  resourceId?: string;
  text: string;
}

export interface Passage {
  kind: Material["kind"];
  title: string;
  resourceId: string | null;
  page: number | null;
  text: string;
}

/** Postgres can't store NUL characters, which some PDFs contain. */
const tidy = (text: string) => text.replace(/\u0000/g, "").replace(/\r\n?/g, "\n");

export const joinPages = (pages: string[]) =>
  pages.map((page) => PAGE_MARK + tidy(page).replaceAll(PAGE_MARK, " ").trim()).join("\n").slice(0, MAX_SAVED_CHARS);

export const plainText = (text: string) => tidy(text).replaceAll(PAGE_MARK, "\n").trim().slice(0, MAX_SAVED_CHARS);

/** The words of a Word document's main part, one line per paragraph. */
export function wordText(xml: string): string {
  const entities: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
  return plainText(
    xml
      .replace(/<w:(?:tab|br|cr)\b[^>]*>/g, " ")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:(?:instrText|delText)\b[^>]*>[\s\S]*?<\/w:(?:instrText|delText)>/g, "")
      .replace(/<[^>]*>/g, "")
      .replace(/&#x([0-9a-f]{1,6});|&#(\d{1,7});|&(lt|gt|quot|apos|amp);/gi, (_all, hex, dec, name) => {
        if (name) return entities[name.toLowerCase()];
        const code = hex ? parseInt(hex, 16) : Number(dec);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }),
  );
}

function chunk(text: string): string[] {
  const out: string[] = [];
  let rest = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  while (rest.length > PASSAGE_CHARS) {
    const head = rest.slice(0, PASSAGE_CHARS);
    const ends = [head.lastIndexOf("\n\n"), Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! ")) + 1, head.lastIndexOf("\n"), head.lastIndexOf(" ")];
    const cut = ends.find((end) => end > PASSAGE_CHARS / 2) ?? PASSAGE_CHARS;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function toPassages({ kind, title, resourceId, text }: Material): Passage[] {
  const paged = text.startsWith(PAGE_MARK);
  const pages = paged ? text.slice(1).split(PAGE_MARK) : [text];
  return pages.flatMap((page, index) =>
    chunk(page).map((part) => ({ kind, title, resourceId: resourceId ?? null, page: paged ? index + 1 : null, text: part }))
  );
}

// Words that say what to do rather than what to look for.
const IGNORED = new Set(("a an and are as at about all be by can could do does explain example file files for from give have help how i in into is it its " +
  "make me my note notes of on or page pages pdf please quiz question questions flashcard flashcards resource resources say says should show summarise summarize summary tell test that the their them " +
  "there these they this to upload uploaded uploads us use was we what when where which who why will with would you your").split(" "));

// "cells" and "cell", or "dividing" and "divides", should match without a dictionary for every language.
const words = (text: string) =>
  (text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !IGNORED.has(word)).map((word) => word.slice(0, 5).replace(/(?<=..)s$/, ""));

/** Passages spread evenly over every material, for a summary or a quiz on everything. */
function spread(passages: Passage[], budget: number): Passage[] {
  const groups = [...Map.groupBy(passages, (p) => `${p.resourceId ?? p.kind}|${p.title}`).values()];
  const picked: Passage[] = [];
  groups.sort((a, b) => a.length - b.length).forEach((group, index) => {
    const share = budget / (groups.length - index);
    const size = group.reduce((sum, p) => sum + p.text.length, 0);
    const count = size <= share ? group.length : Math.max(1, Math.floor(share / (size / group.length)));
    for (let i = 0; i < count; i += 1) {
      const passage = group[Math.floor((i * group.length) / count)];
      if (passage.text.length > budget) break;
      budget -= passage.text.length;
      picked.push(passage);
    }
  });
  return picked;
}

/** The passages that best match the question, in reading order. Without a match, a spread of everything or nothing. */
export function choosePassages(passages: Passage[], question: string, budget: number, spreadIfNone = true): Passage[] {
  const terms = [...new Set(words(question))];
  const docs = passages.map((p) => words(`${p.title} ${p.text}`));
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1);
  const scores = docs.map(() => 0);
  for (const term of terms) {
    const counts = docs.map((doc) => doc.reduce((n, word) => n + (word === term ? 1 : 0), 0));
    const found = counts.filter(Boolean).length;
    const rarity = Math.log(1 + (docs.length - found + 0.5) / (found + 0.5));
    counts.forEach((n, i) => {
      if (n) scores[i] += (rarity * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * docs[i].length) / average));
    });
  }
  const best = Math.max(0, ...scores);
  if (!best) {
    if (!spreadIfNone) return [];
    const chosen = new Set(spread(passages, budget));
    return passages.filter((p) => chosen.has(p));
  }
  const chosen = new Set<Passage>();
  for (const { passage } of passages.map((passage, i) => ({ passage, score: scores[i] })).filter((row) => row.score >= best * 0.15).sort((a, b) => b.score - a.score)) {
    if (passage.text.length > budget) break;
    budget -= passage.text.length;
    chosen.add(passage);
  }
  return passages.filter((p) => chosen.has(p));
}

/** Items whose title shares the most words with the question first, then the newest. `items` arrive newest first. */
export function rankByTitle<T extends { title?: string | null }>(items: T[], question: string): T[] {
  const terms = new Set(words(question));
  const score = (item: T) => new Set(words(item.title ?? "").filter((word) => terms.has(word))).size;
  return items.map((item) => ({ item, score: score(item) })).sort((a, b) => b.score - a.score).map((row) => row.item);
}

/** Items with this name. An exact name wins, so that "Cells" doesn't also open "Cells test". */
export function byName<T extends { title?: string | null }>(items: T[], name: string): T[] {
  const plain = (text: unknown) => String(text ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const exact = items.filter((item) => plain(item.title) === plain(name));
  return exact.length ? exact : items.filter((item) => plain(item.title).includes(plain(name)));
}

/** Gives each passage the model sees a label such as S3. The same passage keeps its label if it is read twice. */
export function label(seen: Passage[], passages: Passage[]) {
  return passages.map((passage) => {
    let index = seen.findIndex((p) => p.resourceId === passage.resourceId && p.title === passage.title && p.page === passage.page && p.text === passage.text);
    if (index < 0) index = seen.push(passage) - 1;
    return {
      source: `S${index + 1}`,
      from: passage.title,
      ...(passage.page ? { page: passage.page } : {}),
      // A label written inside the student's file must not pass for one of ours.
      text: passage.text.replace(/[[【]\s*(S\d+)/g, "($1"),
    };
  });
}

// Some models write 【S3】 or 【S3†page 2】. Round brackets are left alone: "(S1)" can be part of the subject.
const CITATION = /\s*[[【]\s*(S\d{1,3}(?:\s*[,;&]\s*S\d{1,3})*)(?:†[^\]】]*)?\s*[\]】]/g;
const labels = (match: string) => (match.match(/\d+/g) ?? []).map((n) => Number(n) - 1);

const describe = (p: Passage) => `${p.title}${p.page ? `, page ${p.page}` : ""}`;

/**
 * Turns [S3] into a numbered link and returns what each number points to. The text shown to the student is the
 * passage we read, not the model's version of it. Labels that match no passage are removed.
 */
export function finishCitations(reply: string, seen: Passage[]) {
  if (!seen.length) return { text: reply, sources: [] };
  const order: number[] = [];
  const text = withoutSourceLinks(reply).split(/(```[\s\S]*?(?:```|$))/).map((part, i) => part.replace(CITATION, (_all, ids) => {
    if (i % 2) return "";
    const known = [...new Set(labels(ids))].filter((n) => seen[n]);
    return known.map((n) => {
      if (!order.includes(n)) order.push(n);
      const shown = order.indexOf(n) + 1;
      return ` [${shown}](#source-${shown})`;
    }).join("");
  })).join("").trim();
  const sources = order.map((n, i) => {
    const { kind, title, page, resourceId, text: excerpt } = seen[n];
    return { n: i + 1, kind, title: title.slice(0, 200), page, resource_id: resourceId, excerpt };
  });
  return { text, sources };
}

// The end of the text may be half a label, such as "[S1" on its way to "[S12]". Wait until it is clear.
const UNFINISHED = /\s*(?:[[【][^\]】]{0,80}(?:\]\(?[^)\s]{0,40})?)?$/;
const LIVE_STEP = 24;

/** Passes a reply on while it is written, with its labels already turned into links. null starts it again. */
export function liveReply(send: (event: Record<string, unknown>) => void, seen: Passage[]) {
  let raw = "";
  let checked = 0;
  let sent = "";
  return (part: string | null) => {
    if (part === null) {
      if (sent) send({ type: "reset" });
      raw = sent = "";
      checked = 0;
      return;
    }
    raw += part;
    if (raw.length - checked < LIVE_STEP) return;
    checked = raw.length;
    const { text } = finishCitations(raw.replace(UNFINISHED, ""), seen);
    if (text.length <= sent.length || !text.startsWith(sent)) return;
    send({ type: "text", text: text.slice(sent.length) });
    sent = text;
  };
}

/** For saved notes, cards and quizzes, where a label would mean nothing later. */
export const citationsAsText = (text: string, seen: Passage[]) =>
  !seen.length ? text : text.replace(CITATION, (_all, ids) => {
    const names = [...new Set(labels(ids).filter((n) => seen[n]).map((n) => describe(seen[n])))];
    return names.length ? ` (${names.join("; ")})` : "";
  });

export const withoutCitations = (text: string, seen: Passage[]) => (seen.length ? text.replace(CITATION, "") : text);

/** Old answers are sent back as history. Their numbers mean nothing in a new request. */
export const withoutSourceLinks = (text: string) => text.replace(/\s*\[\d+\]\(#source-\d+\)/g, "");
