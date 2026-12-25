import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import Modal from "./ResponsiveSheet.jsx";
import { setDialogHost } from "./dialogs.js";
import { Z_INDEX } from "../../constants/zIndex.js";

export default function DialogHost() {
  const [toast, setToast] = useState(null);
  const [request, setRequest] = useState(null);
  const pendingRef = useRef(null);

  const settle = useCallback((confirmed) => {
    pendingRef.current?.(confirmed);
    pendingRef.current = null;
    setRequest(null);
  }, []);
  const cancel = useCallback(() => settle(false), [settle]);

  useEffect(() => {
    setDialogHost({
      notify: (message, tone) => setToast({ message, tone, id: Date.now() }),
      confirm: (options) =>
        new Promise((resolve) => {
          pendingRef.current?.(false);
          pendingRef.current = resolve;
          setRequest(options);
        }),
    });
    return () => setDialogHost(null);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // A dialog can open on top of another one. Escape must close only this one.
  useEffect(() => {
    if (!request) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [request, cancel]);

  const failed = toast?.tone === "error";
  return (
    <>
      <Modal
        isOpen={Boolean(request)}
        onClose={cancel}
        title={request?.title}
        maxWidth="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={cancel}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => settle(true)}
              className={`min-h-11 rounded-xl px-4 text-sm font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                request?.danger ? "bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500" : "bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500"
              }`}
            >
              {request?.confirmLabel}
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{request?.message}</p>
      </Modal>
      {toast &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-4 bottom-20 flex justify-center pb-[env(safe-area-inset-bottom)] md:bottom-6" style={{ zIndex: Z_INDEX.MODAL_PANEL + 1 }}>
            <div role={failed ? "alert" : "status"} className="flex max-w-md items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-lg dark:bg-white dark:text-slate-900">
              {failed ? <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 dark:text-rose-600" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 dark:text-emerald-600" />}
              <span className="min-w-0 break-words">{toast.message}</span>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
