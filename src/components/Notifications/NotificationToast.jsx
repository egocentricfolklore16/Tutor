import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import NotificationIcon from "./NotificationIcon";
import { describeNotification } from "../../lib/notificationContent.js";

const VISIBLE_MS = 7000;

export default function NotificationToast({ notification, actor, onOpen, onClose }) {
  const [paused, setPaused] = useState(false);
  const { title, body, url } = describeNotification(notification, actor);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(onClose, VISIBLE_MS);
    return () => clearTimeout(timer);
    // The provider passes a new onClose on each render, which must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  // Above study rooms and dialogs, because session reminders have to be seen there.
  return createPortal(
    <div
      role="status"
      data-focus-hide
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="fixed left-3 right-3 top-20 z-[1300] flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-overlay motion-safe:animate-fade-in sm:left-auto sm:right-5 sm:w-96 dark:border-slate-700 dark:bg-[#18211f]"
    >
      <button type="button" onClick={() => onOpen(url)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-white/5">
        <NotificationIcon item={notification} actor={actor} />
        <span className="min-w-0">
          <strong className="block truncate text-sm text-slate-900 dark:text-white">{title}</strong>
          <span className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{body}</span>
        </span>
      </button>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-white/10">
        <X className="h-4 w-4" />
      </button>
    </div>,
    document.body
  );
}
