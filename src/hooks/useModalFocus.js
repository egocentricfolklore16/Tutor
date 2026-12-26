import { useEffect } from "react";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** While a dialog is open, keyboard focus stays inside it. Afterwards it returns to where it was. */
export default function useModalFocus(isOpen, panelRef) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const opener = document.activeElement;
    const items = () => [...(panelRef.current?.querySelectorAll(FOCUSABLE) ?? [])].filter((item) => item.getClientRects().length);
    (panelRef.current?.querySelector("[data-autofocus]") ?? items()[0])?.focus();

    const keepInside = (event) => {
      if (event.key !== "Tab") return;
      const all = items();
      if (!all.length) return;
      const leaving = event.shiftKey ? all[0] : all[all.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (inside && document.activeElement !== leaving) return;
      event.preventDefault();
      (event.shiftKey ? all[all.length - 1] : all[0]).focus();
    };
    document.addEventListener("keydown", keepInside);
    return () => {
      document.removeEventListener("keydown", keepInside);
      opener?.focus?.();
    };
  }, [isOpen, panelRef]);
}
