import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Play } from "lucide-react";
import { Link } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { minutesLeft, pickNextSession } from "../../lib/nextSession.js";
import supabase from "../../lib/supabase";

const LABELS = {
  resume: { eyebrow: "Pick up where you left off", action: "Continue" },
  today: { eyebrow: "Planned for today", action: "Start" },
  upcoming: { eyebrow: "Next in your plan", action: "Start early" },
  missed: { eyebrow: "Still here when you're ready", action: "Start" },
};

function ContinueCard() {
  const { profile } = useProfile();
  const userId = profile?.user_id;
  const [next, setNext] = useState(undefined);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    const { data, error } = await supabase
      .from("Study")
      .select("id, Subject, Topic, Date, Start, Duration, session_status, completed, time_left, elapsed_seconds, paused_at, last_active_at")
      .eq("user_id", userId)
      .neq("session_status", "completed");
    if (error) {
      console.error("Unable to load the next study session:", error);
      setFailed(true);
      return;
    }
    setNext(pickNextSession(data));
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        We couldn&apos;t load your next session.
        <button type="button" onClick={load} className="min-h-11 rounded-xl px-3 font-semibold text-emerald-700 dark:text-emerald-300">Try again</button>
      </div>
    );
  }
  if (next === undefined) {
    return <div aria-hidden="true" className="h-28 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900" />;
  }

  const session = next?.session;
  const label = next ? LABELS[next.kind] : { eyebrow: "Your first session", action: "Choose a topic" };
  const minutes = session ? minutesLeft(session) : null;
  const title = session ? session.Topic || session.Subject || "Study session" : "What do you want to learn today?";
  const detail = session
    ? [session.Topic ? session.Subject : null, minutes && `${minutes} min ${next.kind === "resume" ? "left" : "planned"}`].filter(Boolean).join(" · ")
    : "Pick a subject and a topic, and your tutor will help you start.";

  return (
    <section aria-labelledby="continue-title" className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-slate-900 sm:p-5">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{label.eyebrow}</p>
        <h2 id="continue-title" className="mt-1 break-words text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-xl">{title}</h2>
        {detail && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{detail}</p>}
      </div>
      <Link
        to={session ? `/courses/${session.id}` : "/courses"}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 text-base font-bold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 sm:w-auto"
      >
        {next?.kind === "resume" && <Play className="h-4 w-4" aria-hidden="true" />}
        {label.action}
        {next?.kind !== "resume" && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </Link>
    </section>
  );
}

export default ContinueCard;
