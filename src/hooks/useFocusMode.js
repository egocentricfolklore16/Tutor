import { useCallback, useEffect, useState } from "react";

const storageKey = (studyId) => `hyper-tutor-focus:${studyId}`;

function readFocus(studyId) {
  try {
    return { active: false, goal: "", ...JSON.parse(sessionStorage.getItem(storageKey(studyId)) || "{}") };
  } catch {
    return { active: false, goal: "" };
  }
}

/** Keeps the screen on while `on`. The browser lets go of it whenever the page is hidden. */
function useScreenAwake(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return undefined;
    let lock = null;
    let ended = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (ended) next.release();
        else lock = next;
      } catch {
        // Refused, for example to save battery. Studying works without it.
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

/**
 * Focus mode: everything but the course leaves the screen (see `[data-focus-hide]` in index.css), and the
 * screen stays on. It and the student's goal survive a reload of the page.
 */
export function useFocusMode({ studyId, isStudying }) {
  const [focus, setFocus] = useState(() => readFocus(studyId));
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const { active, goal } = focus;

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(studyId), JSON.stringify(focus));
    } catch {
      // Storage is blocked; a reload then leaves focus mode.
    }
  }, [studyId, focus]);

  const enter = useCallback(() => {
    setFocus((previous) => ({ ...previous, active: true }));
    window.scrollTo(0, 0);
  }, []);
  const exit = useCallback(() => setFocus((previous) => ({ ...previous, active: false })), []);
  const setGoal = useCallback((text) => setFocus((previous) => ({ ...previous, goal: text })), []);

  useScreenAwake(active && isStudying);

  useEffect(() => {
    if (!active) return undefined;
    document.documentElement.classList.add("focus-mode");
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape belongs to an open dialog or a text field first.
      if (document.querySelector('[role="dialog"]') || event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      exit();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.documentElement.classList.remove("focus-mode");
      document.removeEventListener("keydown", onKeyDown);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [active, exit]);

  useEffect(() => {
    const update = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const toggleFullscreen = () => {
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    change.catch((error) => console.warn("Unable to change full screen:", error));
  };

  return { active, goal, setGoal, enter, exit, isFullscreen, toggleFullscreen: document.fullscreenEnabled ? toggleFullscreen : null };
}
