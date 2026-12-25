import supabase from "./supabase.js";
import { applyChange, hasPassed } from "../../supabase/functions/_shared/scheduleChange.ts";
import { getLocalDateKey } from "./plannerUtils.js";

export const PROBLEMS = {
  passed: "That time has already passed. Ask Lumo for a new one.",
  gone: "That session no longer exists, so there is nothing to change.",
  failed: "Couldn't save this. Check your connection and try again.",
};

export const messageProposals = (message) => (message?.actions || []).filter((action) => action.type === "proposal").map((action) => action.data.change);

/** Saves one confirmed change. Resolves to a key of PROBLEMS, or null when it is saved. */
export async function confirmChange(change, userId, { db = supabase, now = new Date() } = {}) {
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (hasPassed(change, getLocalDateKey(now), time)) return "passed";
  try {
    const result = await applyChange(db, userId, change);
    return result.problem || null;
  } catch (error) {
    console.error("Could not save a schedule change:", error);
    return "failed";
  }
}

/** Copies chat messages with some proposals changed. `updates` maps a proposal's id to its new fields. */
export const withProposals = (messages, updates) => messages.map((message) => {
  if (!messageProposals(message).some((change) => updates[change.id])) return message;
  return {
    ...message,
    actions: message.actions.map((action) => {
      const update = action.type === "proposal" && updates[action.data.change.id];
      return update ? { ...action, data: { ...action.data, change: { ...action.data.change, ...update } } } : action;
    }),
  };
});

/** Remembers the student's answers in the saved chat, so the cards look the same after a reload. */
export async function saveProposalStates(conversationId, states, db = supabase) {
  const ids = Object.keys(states);
  if (!conversationId || !ids.length) return;
  const { data: row, error } = await db
    .from("ai_messages").select("id, actions").eq("conversation_id", conversationId)
    .contains("actions", JSON.stringify([{ id: ids[0] }])).limit(1).maybeSingle();
  if (error) throw error;
  if (!row) return;
  const actions = row.actions.map((action) => (states[action.id] ? { ...action, state: states[action.id] } : action));
  const { error: updateError } = await db.from("ai_messages").update({ actions }).eq("id", row.id);
  if (updateError) throw updateError;
}
