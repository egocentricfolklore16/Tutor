// Pure request/response adapters (no Deno APIs) so they can be unit-tested.

export const KICKOFF = "(The student just opened the tutor panel. Greet them briefly.)";

export interface LegacyBody {
  student_message: string;
  conversation_history: { role: string; content: string }[];
  current_study_session_id: unknown;
  client_state: unknown;
}

const isTurn = (m: any) =>
  m && typeof m === "object" && (m.role === "user" || m.role === "assistant") && typeof m.content === "string";

/**
 * Accepts any contract the app has used and returns the body ai-tutor-chat understands:
 *  - { student_message, conversation_history, current_study_session_id }
 *  - { session_id, messages: [{role, content}], client_state }
 *  - { message, conversationHistory }
 * Returns null when the body matches none of them.
 */
export function toLegacyBody(body: any): LegacyBody | null {
  if (!body || typeof body !== "object") return null;
  const sessionId = body.current_study_session_id ?? body.session_id ?? null;
  const clientState = body.client_state;

  if (typeof body.student_message === "string") {
    return {
      student_message: body.student_message,
      conversation_history: Array.isArray(body.conversation_history) ? body.conversation_history : [],
      current_study_session_id: sessionId,
      client_state: clientState,
    };
  }

  if (Array.isArray(body.messages)) {
    const turns = body.messages.filter(isTurn);
    const idx = turns.map((t: any) => t.role).lastIndexOf("user");
    if (idx === -1) {
      // Empty conversation (first open): ask for the greeting.
      return { student_message: KICKOFF, conversation_history: turns, current_study_session_id: sessionId, client_state: clientState };
    }
    return {
      student_message: turns[idx].content,
      conversation_history: turns.slice(0, idx),
      current_study_session_id: sessionId,
      client_state: clientState,
    };
  }

  if (typeof body.message === "string") {
    const history = Array.isArray(body.conversationHistory) ? body.conversationHistory.filter(isTurn) : [];
    return { student_message: body.message, conversation_history: history, current_study_session_id: sessionId, client_state: clientState };
  }
  return null;
}

const TYPE_MAP: Record<string, string> = {
  create_study_session: "scheduled_session",
  reschedule_study_session: "scheduled_session",
  set_session_recurring: "scheduled_session",
  create_flashcards: "flashcards",
  create_quiz: "quiz",
  update_study_plan: "study_plan",
  create_note: "note",
  create_resource: "resource",
  add_deadline: "deadline",
  block_time: "time_block",
  log_knowledge_gap: "knowledge_gap",
  search_ai_library: "library_search",
};

/** actions_taken only ever contains successful actions, so status is always "success". */
export function toActions(actionsTaken: unknown): { type: string; status: "success"; summary: string; data: Record<string, unknown> }[] {
  if (!Array.isArray(actionsTaken)) return [];
  return actionsTaken
    .filter((a) => a && typeof a === "object" && typeof (a as any).tool === "string")
    .map((a: any) => ({
      type: TYPE_MAP[a.tool] ?? a.tool,
      status: "success" as const,
      summary: typeof a.summary === "string" ? a.summary : "",
      data: a.quiz_id ? { quiz_id: a.quiz_id } : {},
    }));
}
