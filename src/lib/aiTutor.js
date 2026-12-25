import supabase from "./supabase.js";
import { readEvents } from "../../supabase/functions/_shared/events.ts";
import { readChange } from "../../supabase/functions/_shared/scheduleChange.ts";

export const MAX_MESSAGE_LENGTH = 4000;

const ACTION_TYPES = {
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
};

/** Sources the server checked. Anything incomplete is dropped rather than shown as a broken link. */
function readSources(sources) {
  if (!Array.isArray(sources)) return [];
  return sources.filter((source) => source && Number.isInteger(source.n) && typeof source.title === "string" && typeof source.excerpt === "string" && source.excerpt);
}

export const sourceName = ({ kind, title, page }) => `${kind === "note" ? "Your note: " : ""}${title}${page ? `, page ${page}` : ""}`;

export const messageSources = (message) => message?.actions?.find((action) => action.type === "sources")?.data?.sources || [];

/** The number a citation link such as #source-2 points to, or null for any other link. */
export const citedNumber = (href) => Number(/^#source-(\d+)$/.exec(href || "")?.[1]) || null;

/** An answer as plain text to copy, with its sources written out underneath. */
export function copyableAnswer(message) {
  const sources = messageSources(message);
  const text = String(message?.text || "").replace(/\[(\d+)\]\(#source-\d+\)/g, "[$1]");
  return sources.length ? `${text}\n\n${sources.map((source) => `[${source.n}] ${sourceName(source)}`).join("\n")}` : text;
}

/**
 * Turns the server's action list ({ tool, summary, quiz_id }) into the shape the chat cards use.
 * Chats saved by older versions already have { type, status, summary, data }; those pass through.
 */
export function normalizeActions(actions) {
  if (!Array.isArray(actions)) return [];
  return actions.flatMap((action) => {
    if (!action || typeof action !== "object") return [];
    if (typeof action.type === "string") return [{ status: "success", summary: "", data: {}, ...action }];
    if (action.tool === "cite_sources") {
      const sources = readSources(action.sources);
      return sources.length ? [{ type: "sources", status: "success", summary: "", data: { sources } }] : [];
    }
    if (action.tool === "propose_change") {
      const change = readChange(action);
      return change ? [{ type: "proposal", status: "success", summary: change.summary, data: { change } }] : [];
    }
    const type = ACTION_TYPES[action.tool];
    if (!type) return []; // Lookups such as a library search have nothing to show.
    const data = {};
    if (action.quiz_id) data.quiz_id = action.quiz_id;
    if (action.session_id != null) data.session_id = action.session_id;
    return [{ type, status: "success", summary: action.summary || "", data }];
  });
}

/**
 * Builds the edge function call.
 * ai-chat loads and saves the conversation itself; ai-tutor-chat answers once and saves nothing.
 */
export function createTutorRequest({
  studentMessage,
  conversationId = null,
  sessionId = null,
  clientState = {},
  saveToChat = true,
  stream = false,
}) {
  let numericSessionId = null;
  if (sessionId != null) {
    numericSessionId = Number(sessionId);
    if (!Number.isFinite(numericSessionId)) {
      throw new Error("A valid study session is required to use the session tutor.");
    }
  }

  const body = {
    student_message: String(studentMessage || "").slice(0, MAX_MESSAGE_LENGTH),
    current_study_session_id: numericSessionId,
    client_state: clientState,
    ...(stream ? { stream } : {}),
  };
  return saveToChat
    ? { functionName: "ai-chat", body: { ...body, conversation_id: conversationId } }
    : { functionName: "ai-tutor-chat", body: { ...body, conversation_history: [] } };
}

const STATUS_MESSAGES = {
  401: "Your sign-in has expired. Please sign in again.",
  404: "This chat no longer exists. Send your message again to start a new one.",
  429: "You're sending messages very quickly. Please wait a minute and try again.",
  503: "Lumo is busy right now. Please try again in a few seconds.",
  504: "Lumo took too long to answer. Please try again.",
};

/**
 * Reads the real status and message from a failed edge function call.
 * supabase-js puts the Response on error.context; error.status is never set.
 */
export async function describeTutorError(error) {
  const response = error?.context;
  const status = typeof response?.status === "number" ? response.status : null;
  if (status === null) {
    return { status: null, message: "Couldn't reach Lumo. Check your connection and try again." };
  }
  let serverMessage = "";
  // For 429 the server says which limit was reached: a short pause or the daily one.
  if (status === 400 || status === 429) {
    try {
      const payload = await response.json();
      serverMessage = typeof payload?.error === "string" ? payload.error : "";
    } catch {
      // The body was not JSON; the general message below covers it.
    }
  }
  return { status, message: messageForStatus(status, serverMessage) };
}

const messageForStatus = (status, serverMessage) => serverMessage || STATUS_MESSAGES[status] || "Lumo couldn't answer right now. Please try again.";

/** Reads an answer while it is written. Resolves to the finished answer, or { error }. */
export async function readTutorStream(body, onProgress) {
  let text = "";
  try {
    for await (const event of readEvents(body)) {
      if (event.type === "done") return event;
      if (event.type === "error") {
        const serverMessage = event.status === 400 || event.status === 429 ? event.error : "";
        return { error: { status: event.status, message: messageForStatus(event.status, serverMessage) } };
      }
      if (event.type === "step") onProgress({ step: event.tool });
      if (event.type === "text") onProgress({ text: (text += event.text) });
      if (event.type === "reset") onProgress({ text: (text = "") });
    }
  } catch (error) {
    console.error("The answer was cut off:", error);
  }
  return { error: { status: null, message: "The connection dropped before Lumo finished. Please try again." } };
}

/** With `onProgress`, reports { text } and { step } while the answer is written. Older servers ignore it and answer at once. */
export async function invokeAiTutor({ onProgress, ...options }) {
  let request;
  try {
    request = createTutorRequest({ ...options, stream: Boolean(onProgress) });
  } catch (requestError) {
    return { error: { status: 400, message: requestError.message } };
  }

  const { data: response, error } = await supabase.functions.invoke(request.functionName, { body: request.body });
  if (error) return { error: await describeTutorError(error) };
  // supabase-js hands over the untouched Response when the server sends a stream.
  const data = response instanceof Response ? await readTutorStream(response.body, onProgress) : response;
  if (data?.error) return { error: data.error };

  const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
  if (!reply) {
    return { error: { status: 502, message: "Lumo couldn't answer right now. Please try again." } };
  }
  return {
    reply,
    actions: normalizeActions(data.actions_taken ?? data.actions),
    conversationId: data.conversation_id || null,
    title: data.title || null,
  };
}

export default invokeAiTutor;
