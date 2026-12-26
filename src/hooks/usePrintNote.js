import { useCallback, useEffect, useRef } from "react";

/** Prints the open note in light colours with every answer showing. The title becomes the PDF's file name. */
export function usePrintNote(title) {
  const restoreRef = useRef(null);

  const prepare = useCallback(() => {
    if (restoreRef.current) return;
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    const oldTitle = document.title;
    const closed = [...document.querySelectorAll("[data-note-content] details:not([open])")];
    root.classList.remove("dark");
    if (title) document.title = title;
    closed.forEach((answer) => { answer.open = true; });
    restoreRef.current = () => {
      root.classList.toggle("dark", wasDark);
      document.title = oldTitle;
      closed.forEach((answer) => { answer.open = false; });
      restoreRef.current = null;
    };
  }, [title]);

  useEffect(() => {
    const restore = () => restoreRef.current?.();
    // These also run when the student prints from the browser's own menu.
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", prepare);
      window.removeEventListener("afterprint", restore);
      restore();
    };
  }, [prepare]);

  return () => window.print();
}
