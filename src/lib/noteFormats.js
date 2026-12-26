// The kinds of notes Lumo can write. noteBlocks.js draws the labels below as coloured panels.
const STYLE = [
  "Write it in Markdown and follow these rules.",
  "Start with a one or two sentence overview, without a heading. Do not repeat the note's title.",
  "Use ## for sections and ### for parts of a section. Keep paragraphs to 3 sentences at most and put the key term in bold.",
  "Use a table to compare things or to list terms, dates or formulas. Write maths in LaTeX: $...$ in a sentence, and $$ on its own lines for a formula that stands alone.",
  "Put what matters most in a blockquote that starts with one of these bold labels, in English exactly as written here: **Key idea:**, **Definition:**, **Example:**, **Common mistake:**, **Exam tip:**. For instance: > **Key idea:** Energy is never lost, only changed.",
  "Write a self-test question as a blockquote with the answer as its own paragraph, so that the app can hide the answer: a line `> **Question:** ...`, a line `>`, then a line `> **Answer:** ...`. Use a separate blockquote for each question, with an empty line between them.",
  "No HTML and no emoji. Stay under 900 words.",
].join(" ");

export const NOTE_FORMATS = [
  {
    id: "guide",
    label: "Study guide",
    description: "Everything explained, with examples and a self-test",
    layout: "Format: a full study guide. One ## section for each main idea, in the order they should be learned, each with a short explanation and a Definition, Key idea or Example panel where it helps. Then ## Common mistakes, ## Recap with 4 to 6 bullet points, and ## Test yourself with 3 to 5 questions.",
  },
  {
    id: "summary",
    label: "Quick summary",
    description: "One page with only the main points",
    layout: "Format: a one-page summary of 300 words at most. After the overview write ## Main points with 5 to 8 bullet points that each start with a bold term, one Key idea panel, and ## Remember with the 3 things to know by heart.",
  },
  {
    id: "revision",
    label: "Revision sheet",
    description: "Terms, formulas and facts in tables",
    layout: "Format: a revision sheet to scan before an exam. Use tables rather than paragraphs: ## Key terms (term, meaning), ## Formulas and facts (what it is, when to use it) and, if things are easily confused, ## Compare. Then Common mistake and Exam tip panels.",
  },
  {
    id: "cornell",
    label: "Cornell notes",
    description: "Cue questions beside the notes, then a summary",
    layout: "Format: Cornell notes. One ## section for each main idea, each with a two-column table headed Cue and Notes: a short question or keyword on the left, and the notes that answer it on the right, with 3 to 5 rows. End with ## Summary, 3 to 4 sentences that tie everything together.",
  },
  {
    id: "questions",
    label: "Questions and answers",
    description: "Tap to reveal each answer and test yourself",
    layout: "Format: questions and answers for active recall. Group 8 to 12 questions under 2 to 4 ## sections, going from recall to understanding to applying. Write every one as a Question and Answer blockquote, with answers of 1 to 3 sentences.",
  },
];

export const findNoteFormat = (id) => NOTE_FORMATS.find((format) => format.id === id) ?? NOTE_FORMATS[0];

/** What the app asks Lumo when a student presses "Create notes". */
export function noteRequest({ formatId, useResources, resourceTitles = [] }) {
  const format = findNoteFormat(formatId);
  return [
    "Create one complete study note for this session and save it with create_note.",
    format.layout,
    STYLE,
    // File names come last, because a very long message is cut off at the end.
    useResources && resourceTitles.length
      ? `Base it on my existing notes and only these uploaded resources: ${resourceTitles.join("; ")}.`
      : "Base it on the session topic and my existing notes. Do not use my uploaded resources.",
  ].join("\n\n");
}
