import { useCallback, useEffect, useRef, useState } from "react";
import supabase, { getSignedInUser } from "../lib/supabase";
import { useRealtimeTables } from "../lib/realtime";

const PAGE = 1000;

/** Every row of a query. The server sends at most 1,000 at a time, which would cut totals short. */
async function fetchAll(query) {
  const rows = [];
  for (;;) {
    const { data, error } = await query().order("id").range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Planned and finished sessions, and how many files were added. Stays up to date while the page is open. */
export function useProgressData() {
  const [state, setState] = useState({ status: "loading", sessions: [], resourceCount: null });
  const [userId, setUserId] = useState(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const finish = (update) => {
      if (request === latest.current) setState(update);
    };
    try {
      const { data: { user } } = await getSignedInUser();
      if (!user) {
        finish({ status: "unauthenticated", sessions: [], resourceCount: null });
        return;
      }
      setUserId(user.id);
      const [planned, history, resources] = await Promise.all([
        fetchAll(() => supabase.from("Study").select("id, Subject, Date, Duration, completed").eq("user_id", user.id).neq("session_status", "completed")),
        fetchAll(() => supabase.from("study_history").select("id, subject, completed_at, duration_minutes").eq("user_id", user.id)),
        supabase.from("session_resources").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]);
      const finished = history.map((row) => ({
        id: row.id,
        Subject: row.subject,
        Date: row.completed_at,
        Duration: (row.duration_minutes || 0) / 60,
        isCompleted: true,
      }));
      if (resources.error) console.error("Unable to count resources:", resources.error);
      finish({ status: "ready", sessions: [...planned, ...finished], resourceCount: resources.error ? null : resources.count ?? 0 });
    } catch (error) {
      console.error("Unable to load progress:", error);
      // A failed refresh keeps the numbers already on screen.
      finish((previous) => (previous.status === "ready" ? previous : { ...previous, status: "error" }));
    }
  }, []);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, status: "loading" }));
    return load();
  }, [load]);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("hyper-tutor-session-completed", load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      latest.current += 1;
      window.removeEventListener("hyper-tutor-session-completed", load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useRealtimeTables({
    subscriptions: userId ? [{ table: "Study", filter: `user_id=eq.${userId}` }] : [],
    enabled: Boolean(userId),
    onChange: load,
    onReconnect: load,
    onRecover: load,
  });

  return { ...state, retry };
}
