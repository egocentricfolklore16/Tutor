import { useState, useEffect, useCallback, useRef } from "react";
import supabase, { getSignedInUser } from "../lib/supabase";
import { toDate, toTime } from "../lib/dates";
import { scheduleGroupSessionReminders, getNotificationPreferences } from "../lib/notifications";
import { useRealtimeTables } from "../lib/realtime/index.js";

/**
 * Custom hook to fetch personal study sessions and group study sessions
 * from groups the user is an approved member of, excluding declined group sessions.
 */
export function useCombinedSessions() {
  const [realtimeUserId, setRealtimeUserId] = useState(null);
  const realtimeRefreshTimerRef = useRef(null);
  const [sessions, setSessions] = useState([]);
  const [personalSessions, setPersonalSessions] = useState([]);
  const [groupSessions, setGroupSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Keep a ref to groupSessions so interval and event listeners access the latest sessions without triggering effect re-subscriptions
  const groupSessionsRef = useRef(groupSessions);
  groupSessionsRef.current = groupSessions;

  const fetchCombinedSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { user } } = await getSignedInUser();
      if (!user) {
        setSessions([]);
        setLoading(false);
        return;
      }

      // 1. Query personal study sessions
      const { data: personalData, error: personalErr } = await supabase
        .from("Study")
        .select("*")
        .eq("user_id", user.id)
        .neq("session_status", "completed");

      if (personalErr) throw personalErr;

      const normalizedPersonal = (personalData || []).map((item) => {
        const startIso = item.Date && item.Start ? `${item.Date}T${item.Start.slice(0, 5)}:00` : null;
        const startDateObj = startIso ? toDate(startIso) : new Date();
        const isValidDate = Boolean(startDateObj);
        const startMs = isValidDate ? toTime(startDateObj) : Date.now();
        return {
          ...item,
          id: item.id,
          title: item.Topic || item.Subject || "Course",
          subject: item.Subject || "General",
          Date: item.Date,
          Start: item.Start,
          Duration: item.Duration || 1,
          duration_minutes: (Number(item.Duration) || 1) * 60,
          scheduled_start: isValidDate ? startDateObj.toISOString() : new Date().toISOString(),
          scheduled_start_ms: startMs,
          is_group_session: false,
          Status: item.Status || "Medium",
        };
      });

      // 2. Query user's approved groups
      const { data: groupMemberRows, error: memberErr } = await supabase
        .from("study_group_members")
        .select("*")
        .eq("user_id", user.id);

      let normalizedGroup = [];

      if (!memberErr && groupMemberRows && groupMemberRows.length > 0) {
        const approvedGroupIds = groupMemberRows
          // Only some deployments have a status column on members.
          .filter((m) => !m.status || m.status === "approved")
          .map((m) => m.group_id);

        // Fetch group names
        const { data: groupsData } = await supabase
          .from("study_groups")
          .select("id, name")
          .in("id", approvedGroupIds);

        const groupNameMap = {};
        (groupsData || []).forEach((g) => {
          groupNameMap[g.id] = g.name;
        });

        // Query group study sessions for user's approved groups
        const { data: gssRows, error: gssErr } = await supabase
          .from("group_study_sessions")
          .select("*")
          .in("group_id", approvedGroupIds)
          .neq("status", "completed");

        if (!gssErr && gssRows && gssRows.length > 0) {
          const gssIds = gssRows.map((s) => s.id);

          // Fetch participants for user RSVP status and going counts
          const { data: partRows } = await supabase
            .from("group_study_session_participants")
            .select("*")
            .in("session_id", gssIds);

          const partMap = {};
          (partRows || []).forEach((p) => {
            if (!partMap[p.session_id]) partMap[p.session_id] = [];
            partMap[p.session_id].push(p);
          });

          normalizedGroup = gssRows
            .map((item) => {
              const parts = partMap[item.id] || [];
              const userParticipant = parts.find((p) => p.user_id === user.id);
              const userRsvp = userParticipant ? userParticipant.status : "not_responded";
              const goingCount = parts.filter((p) => p.status === "going").length;

              const startDateObj = toDate(item.scheduled_start);
              const startMs = toTime(startDateObj);
              const dateStr = startDateObj
                ? startDateObj.toISOString().slice(0, 10)
                : "";
              const timeStr = startDateObj
                ? startDateObj.toTimeString().slice(0, 5)
                : "";

              return {
                id: item.id,
                title: item.title || "Group Study Session",
                subject: item.subject || "General",
                Date: dateStr,
                Start: timeStr,
                Duration: (Number(item.duration_minutes) || 60) / 60,
                duration_minutes: Number(item.duration_minutes) || 60,
                scheduled_start: item.scheduled_start,
                scheduled_start_ms: startMs,
                is_group_session: true,
                group_id: item.group_id,
                group_name: groupNameMap[item.group_id] || "Study Group",
                user_rsvp: userRsvp,
                going_count: goingCount,
                participants: parts,
                Status: "Medium",
                session_status: item.status || "scheduled",
                host_id: item.host_id,
              };
            })
            // Exclude group sessions where user marked RSVP as declined
            .filter((s) => s.user_rsvp !== "declined");
        }
      }

      setPersonalSessions(normalizedPersonal);
      setGroupSessions(normalizedGroup);

      // BOLT OPTIMIZATION: Pre-parsed `scheduled_start_ms` timestamp avoids O(N log N) Date allocations & string parses during sort comparator.
      const combined = [...normalizedPersonal, ...normalizedGroup].sort((a, b) => {
        return (a.scheduled_start_ms || 0) - (b.scheduled_start_ms || 0);
      });

      setSessions(combined);

      // Schedule/update group session reminders
      scheduleGroupSessionReminders(normalizedGroup, getNotificationPreferences());
    } catch (err) {
      console.error("Error fetching combined sessions:", err);
      setError(err.message || "Failed to load sessions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCombinedSessions();

    // Check reminders periodically and on tab focus using groupSessionsRef to prevent re-attaching listeners on state updates
    const interval = setInterval(() => {
      if (groupSessionsRef.current.length > 0) {
        scheduleGroupSessionReminders(groupSessionsRef.current, getNotificationPreferences());
      }
    }, 45000);

    const handleFocus = () => {
      if (groupSessionsRef.current.length > 0) {
        scheduleGroupSessionReminders(groupSessionsRef.current, getNotificationPreferences());
      }
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchCombinedSessions]);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) setRealtimeUserId(session?.user?.id || null);
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshCombinedSoon = useCallback(() => {
    clearTimeout(realtimeRefreshTimerRef.current);
    realtimeRefreshTimerRef.current = setTimeout(fetchCombinedSessions, 300);
  }, [fetchCombinedSessions]);

  useRealtimeTables({
    subscriptions: realtimeUserId
      ? [
          { table: "Study", filter: `user_id=eq.${realtimeUserId}` },
          { table: "study_group_members", filter: `user_id=eq.${realtimeUserId}` },
          { table: "group_study_sessions" },
          { table: "group_study_session_participants", filter: `user_id=eq.${realtimeUserId}` },
        ]
      : [],
    enabled: Boolean(realtimeUserId),
    onChange: refreshCombinedSoon,
    onReconnect: fetchCombinedSessions,
    onRecover: fetchCombinedSessions,
  });

  useEffect(
    () => () => clearTimeout(realtimeRefreshTimerRef.current),
    []
  );

  return {
    sessions,
    personalSessions,
    groupSessions,
    loading,
    error,
    refreshSessions: fetchCombinedSessions,
  };
}

export default useCombinedSessions;
