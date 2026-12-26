import { useEffect, useRef, useState } from "react";
import { findCycle, secondsUntil, workSecondsLeft } from "../lib/focusCycle.js";

const storageKey = (studyId) => `hyper-tutor-focus-cycle:${studyId}`;
const FRESH = { cycleId: "off", phase: "work", round: 1, startedAt: 0, breakEndsAt: 0 };

function readCycle(studyId) {
  try {
    return { ...FRESH, ...JSON.parse(sessionStorage.getItem(storageKey(studyId)) || "{}") };
  } catch {
    return FRESH;
  }
}

/**
 * Rounds of work and breaks. The study clock stops during a break, so a break never counts as study time,
 * and it starts again only when the student says so, in case they aren't back yet.
 * Kept for the browser tab, so opening a note and coming back continues the same round.
 * `phase` is "work", "break", or "ready" once a break is over.
 */
export function useFocusCycle({ studyId, elapsedSeconds, timeLeft, isStudying, pause, resume, onPhaseEnd }) {
  const [state, setState] = useState(() => readCycle(studyId));
  const [now, setNow] = useState(() => Date.now());
  const { cycleId, phase, round, startedAt, breakEndsAt } = state;
  const phaseEnd = useRef(onPhaseEnd);
  phaseEnd.current = onPhaseEnd;

  const cycle = findCycle(cycleId);
  const workLeft = workSecondsLeft(cycle, startedAt, elapsedSeconds);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(studyId), JSON.stringify(state));
    } catch {
      // Storage is blocked; the round then starts again after a reload.
    }
  }, [studyId, state]);

  // The study clock starts by itself when the page opens, which may be in the middle of a break.
  useEffect(() => {
    if (phase !== "work" && isStudying) pause();
  }, [phase, isStudying, pause]);

  useEffect(() => {
    // When the whole session is over there is nothing left to take a break from.
    if (phase !== "work" || workLeft !== 0 || !isStudying || timeLeft <= 0) return;
    const current = Date.now();
    setNow(current);
    setState((previous) => ({ ...previous, phase: "break", breakEndsAt: current + cycle.rest * 60_000 }));
    phaseEnd.current?.("work");
  }, [phase, workLeft, isStudying, timeLeft, cycle.rest]);

  useEffect(() => {
    if (phase !== "break") return undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current < breakEndsAt) return;
      setState((previous) => ({ ...previous, phase: "ready" }));
      phaseEnd.current?.("break");
    };
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [phase, breakEndsAt]);

  const beginRound = (number, id = cycleId) =>
    setState({ ...FRESH, cycleId: id, round: number, startedAt: elapsedSeconds });

  return {
    cycle,
    phase,
    round,
    secondsLeft: phase === "work" ? workLeft : phase === "break" ? secondsUntil(breakEndsAt, now) : 0,
    phaseSeconds: (phase === "work" ? cycle.work : cycle.rest) * 60 || 0,
    chooseCycle: (id) => {
      beginRound(1, id);
      if (phase !== "work") resume();
    },
    restart: () => beginRound(1),
    nextRound: () => {
      beginRound(round + 1);
      resume();
    },
  };
}
