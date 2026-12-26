import { useEffect, useState } from "react";
import ResponsiveSheet from "./ResponsiveSheet";
import { FEEDBACK_TYPES, submitFeedback } from "../../lib/feedback.js";

function FeedbackDialog({ open, onClose, onLogout, user }) {
  const isLeaving = Boolean(onLogout);
  const [reason, setReason] = useState(isLeaving ? "Taking a break" : "Something is not working");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setSubmitted(false);
      setError("");
    }
  }, [open]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");

    const feedbackMessage = [`Reason: ${reason}`, message.trim()].filter(Boolean).join("\n\n");
    const result = await submitFeedback(
      {
        user_id: user?.id || null,
        type: FEEDBACK_TYPES.GENERAL,
        category: isLeaving ? "logout" : "general",
        message: feedbackMessage,
      },
      { source: isLeaving ? "logout-feedback" : "dashboard-feedback" }
    );

    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || "Unable to send feedback. Please try again.");
      return;
    }
    setSubmitted(true);
  };

  return (
    <ResponsiveSheet
      isOpen={open}
      onClose={onClose}
      title={isLeaving ? "Before you go" : "Give us feedback"}
      maxWidth="max-w-md"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              Log out anyway
            </button>
          )}
        </div>
      }
    >
      <div className="w-full text-center">
        <img
          src={isLeaving ? "/owl/logo4-removebg-preview.webp" : "/owl/logo3.webp"}
          alt=""
          className="mx-auto mb-3 h-36 w-36 object-contain sm:h-44 sm:w-44"
        />
        <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
          {isLeaving
            ? "We would love to keep helping you learn. Please tell us what would make Hyper Tutor better before you leave."
            : "Tell us what is working and what would make Hyper Tutor better."}
        </p>
      </div>

      {submitted ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-2xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          Thanks for helping us improve Hyper Tutor.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            {isLeaving ? "What is the main reason you are leaving?" : "What is this about?"}
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-[#18211f] dark:text-white"
            >
              {isLeaving && <option>Taking a break</option>}
              <option>Not finding what I need</option>
              <option>Something is not working</option>
              <option>Other</option>
            </select>
          </label>

          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            How can we improve?
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={3}
              placeholder="Share your thoughts..."
              className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-[#18211f] dark:text-white"
            />
          </label>

          {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting ? "Sending..." : "Send feedback"}
          </button>
        </form>
      )}
    </ResponsiveSheet>
  );
}

export default FeedbackDialog;
