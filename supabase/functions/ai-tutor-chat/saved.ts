// What happens after a tool has saved something. No Deno APIs, so it can be unit-tested.

export interface ActionTaken {
  tool: string;
  summary: string;
  [key: string]: unknown;
}

// A search saves nothing, and a knowledge gap is logged in the background: neither is what the student asked for.
const NOT_CONFIRMED = new Set(["search_ai_library", "log_knowledge_gap"]);

export const savedActions = (actions: ActionTaken[]) => actions.filter((a) => !NOT_CONFIRMED.has(a.tool));

/** A schedule change that waits for the student to confirm it. */
export const PROPOSAL = "propose_change";

/** The reply when work was saved or proposed but the model could not write its closing message. Null when there is neither. */
export function savedActionsReply(actions: ActionTaken[]): string | null {
  const done = savedActions(actions);
  const saved = done.filter((a) => a.tool !== PROPOSAL);
  const proposed = done.length - saved.length;
  const parts: string[] = [];
  if (saved.length === 1) parts.push(`All done. ${saved[0].summary}.`);
  if (saved.length > 1) parts.push(`All done. Here's what I saved:\n\n${saved.map((a) => `- ${a.summary}`).join("\n")}`);
  if (proposed) parts.push(`Please check the ${proposed === 1 ? "change" : `${proposed} changes`} below. Nothing goes on your schedule until you tap Confirm.`);
  return parts.join("\n\n") || null;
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
