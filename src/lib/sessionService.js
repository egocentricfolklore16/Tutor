import supabase, { getSignedInUser } from "./supabase.js";
import { syncAndCheckAchievements } from "./achievementSync.js";

/**
 * Single source of truth for study session lifecycle operations:
 * - pauseSession / pauseSessionBeacon
 * - resumeSession
 * - heartbeatSession
 * - completeSession
 * - deleteSession
 */

export const pauseSession = async ({ id, time_left, elapsed_seconds }) => {
  if (!id) return { error: new Error("Missing session ID") };

  const parsedTimeLeft = Number(time_left);
  const parsedElapsed = Number(elapsed_seconds);

  const payload = {
    session_status: "paused",
    time_left: Number.isFinite(parsedTimeLeft) ? Math.max(0, Math.round(parsedTimeLeft)) : null,
    elapsed_seconds: Number.isFinite(parsedElapsed) ? Math.max(0, Math.round(parsedElapsed)) : 0,
    paused_at: new Date().toISOString(),
  };

  try {
    let { data, error } = await supabase
      .from("Study")
      .update(payload)
      .eq("id", id)
      .neq("session_status", "completed")
      .select();

    if (error) {
      // Retry once on failure
      const retryResult = await supabase
        .from("Study")
        .update(payload)
        .eq("id", id)
        .neq("session_status", "completed")
        .select();

      data = retryResult.data;
      error = retryResult.error;
    }

    return { data, error };
  } catch (err) {
    console.error("Error pausing study session:", err);
    return { error: err };
  }
};

export const pauseSessionBeacon = ({ id, time_left, elapsed_seconds }) => {
  if (!id) return;

  const parsedTimeLeft = Number(time_left);
  const parsedElapsed = Number(elapsed_seconds);

  const payload = JSON.stringify({
    session_status: "paused",
    time_left: Number.isFinite(parsedTimeLeft) ? Math.max(0, Math.round(parsedTimeLeft)) : null,
    elapsed_seconds: Number.isFinite(parsedElapsed) ? Math.max(0, Math.round(parsedElapsed)) : 0,
    paused_at: new Date().toISOString(),
  });

  const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL || "https://placeholder.supabase.co";
  const supabaseKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || "";
  // Security: URL-encode parameter to prevent PostgREST query string parameter injection
  const safeId = encodeURIComponent(id);
  const endpoint = `${supabaseUrl}/rest/v1/Study?id=eq.${safeId}&session_status=neq.completed`;

  // Security: Retrieve active user JWT token from localStorage so Supabase RLS evaluates auth.uid()
  let authToken = supabaseKey;
  try {
    if (typeof localStorage !== "undefined") {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith("sb-") || k.includes("supabase")) && k.endsWith("-auth-token")) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.access_token) {
              authToken = parsed.access_token;
              break;
            }
          }
        }
      }
    }
  } catch {
    // Fallback to anon key on storage error
  }

  try {
    if (typeof fetch === "function") {
      fetch(endpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${authToken}`,
          Prefer: "return=minimal",
        },
        body: payload,
        keepalive: true,
      }).catch((err) => console.error("Error sending pause keepalive fetch:", err));
    } else if (navigator?.sendBeacon) {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon(endpoint, blob);
    }
  } catch (err) {
    console.error("Error in pauseSessionBeacon:", err);
  }
};

export const resumeSession = async ({ id }) => {
  if (!id) return { error: new Error("Missing session ID") };

  try {
    const { data, error } = await supabase
      .from("Study")
      .update({
        session_status: "active",
        last_active_at: new Date().toISOString(),
        paused_at: null,
      })
      .eq("id", id)
      .neq("session_status", "completed")
      .select();

    return { data, error };
  } catch (err) {
    console.error("Error resuming study session:", err);
    return { error: err };
  }
};

export const heartbeatSession = async ({ id }) => {
  if (!id) return;

  try {
    await supabase
      .from("Study")
      .update({
        last_active_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("session_status", "active");
  } catch (err) {
    console.error("Error sending session heartbeat:", err);
  }
};

export const trackStudyRewardActivity = async ({ id, isResume = false }) => {
  if (!id) return { error: new Error("Missing session ID") };

  try {
    const { data, error } = await supabase.rpc("track_study_reward_activity", {
      p_session_id: id,
      p_is_resume: isResume,
    });
    if (error) {
      console.error("Study reward activity tracking RPC error:", error);
      return { error };
    }
    return { data, error: null };
  } catch (err) {
    console.error("Unexpected error tracking study reward activity:", err);
    return { error: err };
  }
};

/** What to tell a student when the server refuses to finish a session. */
export const describeCompletionError = (error) => {
  if (error?.message?.includes("STUDY_TIME_TOO_SHORT")) {
    const minutes = Math.max(1, Number.parseInt(error.details, 10) || 1);
    return `Almost there! Study for about ${minutes} more ${minutes === 1 ? "minute" : "minutes"} to complete this session, or leave now and continue later. Your progress is saved.`;
  }
  return "Your session couldn't be saved. Check your connection and try again.";
};

export const completeSession = async ({ id, userId, timeline = [] }) => {
  if (!id) return { error: new Error("Missing session ID") };

  try {
    let activeUserId = userId;
    if (!activeUserId) {
      const { data: { user } } = await getSignedInUser();
      activeUserId = user?.id || null;
    }

    if (!activeUserId) return { error: new Error("User not authenticated") };

    await trackStudyRewardActivity({ id });

    const { data, error } = await supabase.rpc("complete_study_session_v2", {
      p_session_id: id,
      p_timeline: timeline,
    });

    if (error) {
      console.error("Session completion RPC error:", error);
      return { error };
    }

    const result = Array.isArray(data) ? data[0] : data;
    const xpEarned = Number(result?.xp_earned) || 0;
    const gemsEarned = Number(result?.gems_earned) || 0;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("hyper-tutor-session-completed", {
          detail: {
            id: result?.history_id,
            session_id: id,
            duration_minutes: Number(result?.duration_minutes) || 0,
            completed_at: new Date().toISOString(),
            status: "completed",
            xp_earned: xpEarned,
            timeline,
          },
        })
      );
      if (xpEarned > 0 || gemsEarned > 0) {
        window.dispatchEvent(
          new CustomEvent("hyper-tutor-rewards-updated", {
            detail: { xp: xpEarned, gems: gemsEarned },
          })
        );
      }
      window.dispatchEvent(new Event("hyper-tutor-streak-updated"));
    }

    // Trigger achievement sync after session completion
    syncAndCheckAchievements({ quiet: false });

    return { data: result, error: null };
  } catch (err) {
    console.error("Unexpected error completing session:", err);
    return { error: err };
  }
};

export const deleteSession = async ({ id }) => {
  if (!id) return { error: new Error("Missing session ID") };

  try {
    // Delete session from Study; DB FK constraints (ON DELETE SET NULL)
    // automatically preserve child materials in the Library by clearing session_id.
    const { error } = await supabase.from("Study").delete().eq("id", id);
    if (error) return { error };

    return { error: null };
  } catch (err) {
    console.error("Error deleting session:", err);
    return { error: err };
  }
};
