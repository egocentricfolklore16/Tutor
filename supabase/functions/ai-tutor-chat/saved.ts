// What happens after a tool has saved something. No Deno APIs, so it can be unit-tested.

export interface ActionTaken {
  tool: string;
  summary: string;
  [key: string]: unknown;
}

// A search saves nothing, and a knowledge gap is logged in the background: neither is what the student asked for.
const NOT_CONFIRMED = new Set(["search_ai_library", "log_knowledge_gap"]);

export const savedActions = (actions: ActionTaken[]) => actions.filter((a) => !NOT_CONFIRMED.has(a.tool));

/** The reply when work was saved but the model could not write its closing message. Null when nothing was saved. */
export function savedActionsReply(actions: ActionTaken[]): string | null {
  const saved = savedActions(actions);
  if (!saved.length) return null;
  if (saved.length === 1) return `All done. ${saved[0].summary}.`;
  return `All done. Here's what I saved:\n\n${saved.map((a) => `- ${a.summary}`).join("\n")}`;
}

/**
 * Shrinks a saved quiz, flashcard set or note in the tool call that is sent back to the model.
 * Repeating a 20-question quiz adds over 3,000 tokens, which alone can break the per-minute limit.
 */
export function compactToolCall(call: any): any {
  const name = call?.function?.name;
  if (!["create_quiz", "create_flashcards", "create_note"].includes(name)) return call;
  try {
    const args = JSON.parse(call.function.arguments || "{}");
    const short: Record<string, unknown> = {};
    if (typeof args.title === "string") short.title = args.title;
    if (name === "create_quiz") short.questions = [];
    if (name === "create_flashcards") short.cards = [];
    if (name === "create_note") short.content = "(saved)";
    return { ...call, function: { ...call.function, arguments: JSON.stringify(short) } };
  } catch {
    return call;
  }
}
