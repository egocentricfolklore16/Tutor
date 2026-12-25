import React, { useEffect, useRef } from "react";
import { AlertCircle, Ban, Calendar, Check, Flag, Loader2, Repeat } from "lucide-react";
import { changeTitle } from "../../../../supabase/functions/_shared/scheduleChange.ts";
import { PROBLEMS } from "../../../lib/scheduleProposals.js";

const ICONS = { session: Calendar, move: Calendar, repeat: Repeat, deadline: Flag, block: Ban };

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 disabled:opacity-60 motion-reduce:transition-none";
const PRIMARY = `${BUTTON} bg-emerald-700 text-white hover:bg-emerald-800`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`;

function ProposalCard({ change, onAnswer, onOpenPlanner }) {
  const { state, isSaving, problem } = change;
  const confirmed = state === "confirmed";
  const declined = state === "declined";
  const Icon = confirmed ? Check : ICONS[change.kind];
  const title = changeTitle(change);
  // Tapping again can't help when the time has passed or the session is gone.
  const canConfirm = !problem || problem === "failed";

  // The tapped button disappears, so hand keyboard focus to the one that replaces it.
  const cardRef = useRef(null);
  const shownRef = useRef(`${state}${problem || ""}`);
  useEffect(() => {
    const shown = `${state}${problem || ""}`;
    if (shownRef.current === shown) return;
    shownRef.current = shown;
    if (document.activeElement === document.body) cardRef.current?.querySelector("button")?.focus();
  }, [state, problem]);

  return (
    <li
      ref={cardRef}
      className={`rounded-2xl border p-3 text-sm ${
        confirmed
          ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
          : "border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100"
      }`}
    >
      <div className="flex gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
        <div className="min-w-0 flex-1 break-words">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{declined ? `${title}: not saved` : title}</p>
          <p className="mt-0.5 font-semibold">{change.summary}</p>
          {change.detail && <p className="mt-0.5 text-slate-700 dark:text-slate-300">{change.detail}</p>}
        </div>
      </div>

      {problem && (
        <p role="alert" className="mt-3 flex gap-2 text-rose-800 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {PROBLEMS[problem]}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {confirmed && <button type="button" onClick={onOpenPlanner} className={PRIMARY}>Open planner</button>}
        {declined && <button type="button" onClick={() => onAnswer([change], "waiting")} className={SECONDARY}>Undo</button>}
        {state === "waiting" && (
          <>
            {canConfirm && (
              <button type="button" disabled={isSaving} onClick={() => onAnswer([change], "confirmed")} aria-label={isSaving ? undefined : `Confirm: ${title}, ${change.summary}`} className={PRIMARY}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {isSaving ? "Saving..." : "Confirm"}
              </button>
            )}
            <button type="button" disabled={isSaving} onClick={() => onAnswer([change], "declined")} aria-label={`No thanks: ${title}, ${change.summary}`} className={SECONDARY}>
              No thanks
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Schedule changes Lumo suggests. Nothing is saved until the student confirms it here. */
export default function ProposalCards({ changes, onAnswer, onOpenPlanner }) {
  const open = changes.filter((change) => change.state === "waiting" && !change.isSaving && (!change.problem || change.problem === "failed"));
  const answered = changes.filter((change) => change.state !== "waiting");
  return (
    <section aria-label="Suggested schedule changes" className="mt-3">
      <ul className="space-y-2">
        {changes.map((change) => <ProposalCard key={change.id} change={change} onAnswer={onAnswer} onOpenPlanner={onOpenPlanner} />)}
      </ul>
      {open.length > 1 && (
        <button type="button" onClick={() => onAnswer(open, "confirmed")} className={`${PRIMARY} mt-2 w-full`}>
          Confirm all {open.length}
        </button>
      )}
      <p role="status" className="sr-only">
        {answered.map((change) => `${changeTitle(change)}${change.state === "declined" ? ": not saved" : `: ${change.summary}`}.`).join(" ")}
      </p>
    </section>
  );
}
