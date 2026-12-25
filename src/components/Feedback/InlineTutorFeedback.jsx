import React, { useState } from "react";
import { ThumbsUp, ThumbsDown, Check } from "lucide-react";
import { submitTutorResponseFeedback } from "../../lib/feedback";

export default function InlineTutorFeedback({ messageId, userId, context = {}, buttonClassName = "" }) {
  const [stage, setStage] = useState("idle"); // idle, note, saving, saved, error
  const [note, setNote] = useState("");

  const submit = async (rating, message = "") => {
    setStage("saving");
    const result = await submitTutorResponseFeedback({ userId, messageId, rating, message, context });
    setStage(result?.success ? "saved" : "error");
  };

  if (stage === "saved") {
    return (
      <span role="status" className="inline-flex items-center gap-1.5 px-2 text-xs text-emerald-700 dark:text-emerald-400">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Thanks for the feedback
      </span>
    );
  }

  if (stage === "note") {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(1, note.trim());
        }}
        className="flex w-full items-center gap-2 pl-2 pt-1"
      >
        <input
          autoFocus
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
          aria-label="What went wrong? (optional)"
          placeholder="What went wrong? (optional)"
          className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button type="submit" className="min-h-10 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70">
          Send
        </button>
      </form>
    );
  }

  return (
    <>
      <button type="button" aria-label="Good answer" title="Good answer" disabled={stage === "saving"} onClick={() => submit(5)} className={buttonClassName}>
        <ThumbsUp className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Bad answer" title="Bad answer" disabled={stage === "saving"} onClick={() => setStage("note")} className={buttonClassName}>
        <ThumbsDown className="h-4 w-4" />
      </button>
      {stage === "error" && <span role="alert" className="px-2 text-xs text-rose-600 dark:text-rose-400">Couldn&apos;t save. Please try again.</span>}
    </>
  );
}
