import { useState, useEffect, useRef, useCallback } from "react";
import {
  pauseSession,
  pauseSessionBeacon,
  resumeSession,
  heartbeatSession,
  trackStudyRewardActivity,
  completeSession,
  describeCompletionError,
  deleteSession,
} from "../lib/sessionService";

export const useStudySession = ({ session, userId, sendTutorEvent }) => {
  const durationHours = session?.Duration || session?.hours || 0;
  const durationSeconds = Math.max(1, Number.parseFloat(durationHours) * 60 * 60);

  const initialTimeLeft =
    session?.time_left !== undefined && session?.time_left !== null && Number(session.time_left) >= 0
      ? Number(session.time_left)
      : durationSeconds;

  const initialElapsed =
    session?.elapsed_seconds !== undefined && session?.elapsed_seconds !== null
      ? Number(session.elapsed_seconds)
      : Math.max(0, durationSeconds - initialTimeLeft);

  const [timeLeft, setTimeLeft] = useState(initialTimeLeft);
  const [elapsedSeconds, setElapsedSeconds] = useState(initialElapsed);
  const [isStudying, setIsStudying] = useState(true);
  const [isGoalReached, setIsGoalReached] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const [isCompleted, setIsCompleted] = useState(false);
  const [pauseError, setPauseError] = useState("");
  const [awayMs, setAwayMs] = useState(0);

  const timeLeftRef = useRef(timeLeft);
  const elapsedRef = useRef(elapsedSeconds);
  const isStudyingRef = useRef(isStudying);
  const sessionIdRef = useRef(session?.id);
  const isFinishedRef = useRef(false);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
    elapsedRef.current = elapsedSeconds;
    isStudyingRef.current = isStudying;
    sessionIdRef.current = session?.id;
  }, [timeLeft, elapsedSeconds, isStudying, session?.id]);

  // Sync initial state when session prop changes
  useEffect(() => {
    if (!session?.id) return;
    const nextTime =
      session.time_left !== undefined && session.time_left !== null && Number(session.time_left) >= 0
        ? Number(session.time_left)
        : durationSeconds;

    const nextElapsed =
      session.elapsed_seconds !== undefined && session.elapsed_seconds !== null
        ? Number(session.elapsed_seconds)
        : Math.max(0, durationSeconds - nextTime);

    setTimeLeft(nextTime);
    setElapsedSeconds(nextElapsed);
    setIsGoalReached(false);
    setIsCompleted(false);
    isFinishedRef.current = false;
  }, [session?.id, durationSeconds, session?.time_left, session?.elapsed_seconds]);

  // Resume session on mount & send heartbeat
  useEffect(() => {
    if (!session?.id) return;

    let mounted = true;
    resumeSession({ id: session.id }).then(({ error }) => {
      if (error && mounted) {
        console.warn("Could not set session active on mount:", error);
        return;
      }
      if (mounted) trackStudyRewardActivity({ id: session.id, isResume: true });
    });

    const heartbeatInterval = setInterval(() => {
      if (
        sessionIdRef.current &&
        isStudyingRef.current &&
        !isFinishedRef.current &&
        document.visibilityState === "visible"
      ) {
        heartbeatSession({ id: sessionIdRef.current });
        trackStudyRewardActivity({ id: sessionIdRef.current });
      }
    }, 30000);

    return () => {
      mounted = false;
      clearInterval(heartbeatInterval);
      if (sessionIdRef.current && !isFinishedRef.current) {
        pauseSessionBeacon({
          id: sessionIdRef.current,
          time_left: timeLeftRef.current,
          elapsed_seconds: elapsedRef.current,
        });
      }
    };
  }, [session?.id]);

  // Save paused state on visibility or tab close. The clock waits while the page is hidden, because the
  // server only counts time it can see.
  useEffect(() => {
    let hiddenAt = 0;
    let saving = Promise.resolve();

    const handleBeforeUnload = () => {
      if (sessionIdRef.current && !isFinishedRef.current) {
        pauseSessionBeacon({
          id: sessionIdRef.current,
          time_left: timeLeftRef.current,
          elapsed_seconds: elapsedRef.current,
        });
      }
    };

    const handleVisibilityChange = () => {
      const id = sessionIdRef.current;
      if (!id || isFinishedRef.current) return;
      if (document.visibilityState === "hidden") {
        hiddenAt = isStudyingRef.current ? Date.now() : 0;
        saving = pauseSession({ id, time_left: timeLeftRef.current, elapsed_seconds: elapsedRef.current });
        return;
      }
      if (hiddenAt) setAwayMs(Date.now() - hiddenAt);
      hiddenAt = 0;
      if (!isStudyingRef.current) return;
      // The session was saved as paused. Until it is active again, the server refuses to count study time.
      saving.catch(() => {}).then(async () => {
        if (isFinishedRef.current || !isStudyingRef.current || document.visibilityState !== "visible") return;
        const { error } = await resumeSession({ id });
        if (error) console.warn("Could not set the session active again:", error);
        else await trackStudyRewardActivity({ id, isResume: true });
      });
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Timer interval
  useEffect(() => {
    if (!isStudying || isFinishedRef.current) return undefined;

    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setTimeLeft((prevTime) => {
        if (prevTime <= 1) {
          setIsStudying(false);
          setIsGoalReached(true);
          if (sendTutorEvent) sendTutorEvent("timer_ended");
          return 0;
        }
        return prevTime - 1;
      });

      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isStudying, sendTutorEvent]);

  // Explicit completion action
  const finishSession = useCallback(
    async (timeline = []) => {
      if (!session?.id || isFinishedRef.current) return;
      setIsCompleting(true);
      setCompletionError("");

      const { data, error } = await completeSession({
        id: session.id,
        userId,
        durationSeconds,
        timeline,
      });

      setIsCompleting(false);

      if (error) {
        setCompletionError(describeCompletionError(error));
      } else {
        isFinishedRef.current = true;
        setIsCompleted(true);
      }

      return { data, error };
    },
    [session?.id, userId, durationSeconds]
  );

  // Explicit delete action
  const deleteSessionCurrent = useCallback(async () => {
    if (!session?.id) return;
    isFinishedRef.current = true;
    return await deleteSession({ id: session.id });
  }, [session?.id]);

  // Pause session action
  const pause = useCallback(async () => {
    setIsStudying(false);
    setPauseError("");
    if (!session?.id || isFinishedRef.current) return { error: null };
    const { error } = await pauseSession({
      id: session.id,
      time_left: timeLeftRef.current,
      elapsed_seconds: elapsedRef.current,
    });
    if (error) {
      console.error("Pausing the session was not saved:", error);
      setPauseError("Your timer is paused, but your place isn't saved yet. Check your connection and try again.");
    }
    return { error: error ?? null };
  }, [session?.id]);

  // Resume timer action
  const resume = useCallback(async () => {
    setIsStudying(true);
    setPauseError("");
    if (session?.id && !isFinishedRef.current) {
      const { error } = await resumeSession({ id: session.id });
      if (!error) await trackStudyRewardActivity({ id: session.id, isResume: true });
    }
  }, [session?.id]);

  return {
    timeLeft,
    setTimeLeft,
    elapsedSeconds,
    isStudying,
    setIsStudying,
    isGoalReached,
    setIsGoalReached,
    isCompleting,
    completionError,
    pauseError,
    awayMs,
    clearAway: () => setAwayMs(0),
    isCompleted,
    durationSeconds,
    pause,
    resume,
    finishSession,
    deleteSessionCurrent,
  };
};
