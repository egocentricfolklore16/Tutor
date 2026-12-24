import supabase from "./supabase.js";

export function createTutorRequest({
  studentMessage,
  sessionId = null,
  clientState = {},
  conversationHistory = [],
}) {
  const history = conversationHistory
    .filter((message) => message && (message.sender === "user" || message.sender === "ai"))
    .map((message) => ({
      role: message.sender === "user" ? "user" : "assistant",
      content: String(message.text || "").slice(0, 4000),
    }))
    .slice(-19);
  const message = String(studentMessage || "").slice(0, 4000);

  if (sessionId != null) {
    const numericSessionId = Number(sessionId);
    if (!Number.isFinite(numericSessionId)) {
      throw new Error("A valid study session is required to use the session tutor.");
    }

    return {
      functionName: "ai-tutor",
      body: {
        session_id: numericSessionId,
        messages: [...history, { role: "user", content: message }],
        client_state: clientState,
      },
    };
  }

  return {
    functionName: "ai-tutor-chat",
    body: {
      message,
      conversationHistory: history,
    },
  };
}

export async function invokeAiTutor({
  studentMessage,
  conversationId = null,
  sessionId = null,
  clientState = {},
  conversationHistory = [],
}) {
  let request;
  try {
    request = createTutorRequest({
      studentMessage,
      sessionId,
      clientState,
      conversationHistory,
    });
  } catch (requestError) {
    return { error: { status: 400, message: requestError.message } };
  }

  const { data, error } = await supabase.functions.invoke(request.functionName, { body: request.body });

  if (error) {
    const status = error.status;
    let message = "Lumo couldn't answer right now. Please try again.";
    if (status === 401) message = "Please sign in again.";
    else if (status === 429) message = "You've reached the request limit. Please take a short break.";
    else if (status === 503) message = "Lumo is busy. Please try again shortly.";
    else if (status === 404) message = "The study session or tutor conversation is no longer available.";
    return { error: { status, message } };
  }

  if (data?.error) {
    return { error: { status: 400, message: "Lumo couldn't answer right now. Please try again." } };
  }

  return {
    reply: data?.reply || "",
    actions: Array.isArray(data?.actions) ? data.actions : [],
    conversationId: data?.conversation_id || conversationId,
    title: data?.title || null,
  };
}

/**
 * Refetches all session-scoped materials (notes, flashcards, resources, quizzes).
 * @param {number|string} sessionId
 */
export async function refreshSessionMaterials(sessionId) {
  if (!sessionId) return { notes: [], flashcards: [], resources: [], quizzes: [] };
  const [
    { data: notes },
    { data: flashcards },
    { data: resources },
    { data: quizzes },
  ] = await Promise.all([
    supabase.from("session_notes").select("*").eq("session_id", sessionId),
    supabase.from("session_flashcards").select("*").eq("session_id", sessionId),
    supabase.from("session_resources").select("*").eq("session_id", sessionId),
    supabase.from("session_quizzes").select("*, questions:session_quiz_questions(*)").eq("session_id", sessionId),
  ]);

  return {
    notes: notes || [],
    flashcards: flashcards || [],
    resources: resources || [],
    quizzes: quizzes || [],
  };
}

/**
 * Backward compatibility wrapper for existing components.
 */
export async function sendAiTutorMessage({
  message,
  history = [],
  sessionId = null,
}) {
  return invokeAiTutor({ studentMessage: message, sessionId, conversationHistory: history });
}

export default invokeAiTutor;
