// Turns the labelled quotes in a note, such as "> **Key idea:** ...", into panels, and numbers its headings.
const KINDS = {
  idea: ["key idea", "key point", "key takeaway", "important", "remember", "note"],
  definition: ["definition", "key term"],
  example: ["example", "worked example"],
  mistake: ["common mistake", "common mix-up", "watch out", "warning"],
  tip: ["exam tip", "tip", "memory aid", "mnemonic"],
  question: ["question"],
};
const KIND_OF = new Map(Object.entries(KINDS).flatMap(([kind, labels]) => labels.map((label) => [label, kind])));

export const nodeText = (node) => (node.type === "text" ? node.value : (node.children || []).map(nodeText).join(""));

const element = (tagName, properties, children) => ({ type: "element", tagName, properties, children });
const isBlank = (node) => node.type === "text" && !node.value.trim();

/** A paragraph that starts with a bold label, split into the label and the rest. */
function readLabel(paragraph) {
  if (paragraph?.tagName !== "p") return null;
  const children = paragraph.children.filter((child, index) => index > 0 || !isBlank(child));
  const [first, next, ...others] = children;
  if (first?.tagName !== "strong") return null;
  const bold = nodeText(first).trim();
  const colonOutside = next?.type === "text" && /^\s*:/.test(next.value);
  if (!bold.endsWith(":") && !colonOutside) return null;
  const rest = next?.type === "text"
    ? [{ ...next, value: next.value.replace(colonOutside ? /^\s*:\s*/ : /^\s+/, "") }, ...others]
    : children.slice(1);
  return { label: bold.replace(/\s*:$/, ""), rest };
}

/** Starts a new paragraph at "**Answer:**" when it was written straight after the question. */
function separateAnswer(paragraph) {
  if (paragraph.tagName !== "p") return [paragraph];
  const at = paragraph.children.findIndex((child, index) => index > 0 && child.tagName === "strong" && /^answer\s*:?$/i.test(nodeText(child).trim()));
  if (at === -1) return [paragraph];
  return [{ ...paragraph, children: paragraph.children.slice(0, at) }, { ...paragraph, children: paragraph.children.slice(at) }];
}

function toPanel(quote) {
  const blocks = quote.children.filter((child) => !isBlank(child));
  const opening = readLabel(blocks[0]);
  const kind = opening && KIND_OF.get(opening.label.toLowerCase());
  if (!kind) return;

  const first = { ...blocks[0], children: opening.rest };
  let body = [...(nodeText(first).trim() ? [first] : []), ...blocks.slice(1)];
  if (kind === "question") {
    body = body.flatMap(separateAnswer);
    const at = body.findIndex((block) => /^answer$/i.test(readLabel(block)?.label ?? ""));
    if (at !== -1) {
      const answer = { ...body[at], children: readLabel(body[at]).rest };
      body = [...body.slice(0, at), element("details", {}, [element("summary", {}, [{ type: "text", value: "Show answer" }]), answer, ...body.slice(at + 1)])];
    }
  }
  quote.properties = { dataPanel: kind, dataLabel: opening.label };
  quote.children = body;
}

export function rehypeNoteBlocks() {
  return (tree) => {
    let sections = 0;
    const visit = (node) => {
      if (node.tagName === "h1" || node.tagName === "h2") {
        sections += 1;
        node.properties = { ...node.properties, id: `note-section-${sections}`, dataSection: nodeText(node).trim() };
      }
      if (node.tagName === "blockquote") toPanel(node);
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
