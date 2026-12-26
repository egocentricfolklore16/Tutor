import { useEffect, useId, useRef, useState } from "react";
import { BellRing, Check, CheckCheck, Loader2, MessageSquare, Settings, Trash2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppNotifications } from "../../app/NotificationsContext";
import { updateFriendshipStatus } from "../../features/community/services/friendsService";
import { decideJoinRequest, respondToGroupInvite } from "../../features/community/services/groupsService";
import { formatRelativeTime } from "../../lib/communityChat";
import { describeNotification, groupNotificationsByDay } from "../../lib/notificationContent.js";
import useModalFocus from "../../hooks/useModalFocus.js";
import supabase from "../../lib/supabase";
import ErrorBoundary from "../common/ErrorBoundary";
import NotificationIcon from "./NotificationIcon";

const assertSuccess = (result) => {
  if (result?.success === false) throw new Error(result.error || "Request failed");
};

// Notifications that can be answered in place. `ref` is the payload field holding the request id.
const RESPONSES = {
  friend_request: {
    ref: "friendship_id",
    accepted: "You're now friends",
    respond: (id, accept) => updateFriendshipStatus(id, accept ? "accepted" : "declined"),
  },
  group_join_request: {
    ref: "request_id",
    accepted: "Approved",
    respond: async (id, accept) => assertSuccess(await decideJoinRequest(id, accept ? "accepted" : "declined")),
  },
  group_invite: {
    ref: "invite_id",
    accepted: "You joined the group",
    respond: (id, accept) => respondToGroupInvite(id, accept ? "accepted" : "declined"),
  },
  match_request: {
    ref: "request_id",
    accepted: "Accepted. A chat is ready for you both.",
    respond: async (id, accept) => {
      const { error } = await supabase.rpc("respond_match_request", { p_request_id: id, p_accept: accept });
      if (error) throw error;
    },
  },
};

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButton = `inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`;
const secondaryButton = `inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 ${focusRing}`;

function NotificationRow({ item, actor, onOpen, onRead, onRemove, onMessage }) {
  const { title, body, url } = describeNotification(item, actor);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const response = RESPONSES[item.type];
  const requestId = response && item.payload?.[response.ref];

  const run = async (action, failure) => {
    setBusy(true);
    try {
      setOutcome(await action());
    } catch (error) {
      console.error("Notification action failed:", error);
      setOutcome(failure);
    } finally {
      setBusy(false);
    }
  };

  const answer = (accept) => run(async () => {
    await response.respond(requestId, accept);
    await onRead(item.id);
    return accept ? response.accepted : "Declined";
  }, "That didn't work. It may already have been answered.");

  return (
    <li className={`relative rounded-2xl border p-3 transition ${item.is_read ? "border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18211f]" : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30"}`}>
      <div className="flex items-start gap-1">
        <button type="button" onClick={() => onOpen(item, url)} className={`flex min-w-0 flex-1 items-start gap-3 rounded-xl p-1 text-left ${focusRing}`}>
          <NotificationIcon item={item} actor={actor} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <strong className="truncate text-sm text-slate-900 dark:text-white">{title}</strong>
              {!item.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"><span className="sr-only">Unread</span></span>}
            </span>
            <span className="mt-0.5 line-clamp-3 break-words text-sm text-slate-600 dark:text-slate-300">{body}</span>
            {item.payload?.preview && item.type !== "activity_comment" && (
              <span className="mt-1 line-clamp-2 break-words text-xs italic text-slate-500 dark:text-slate-400">“{item.payload.preview}”</span>
            )}
            <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
              {item.type === "message" && item.payload?.count > 1 ? `${item.payload.count} messages · ` : ""}{formatRelativeTime(item.created_at)}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => onRemove(item.id)} aria-label={`Delete notification: ${title}`} title="Delete" className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 ${focusRing}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {outcome ? (
        <p role="status" className="ml-14 mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">{outcome}</p>
      ) : requestId && !item.is_read ? (
        <div className="ml-14 mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => answer(true)} className={primaryButton}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {item.type === "group_join_request" ? "Approve" : "Accept"}
          </button>
          <button type="button" disabled={busy} onClick={() => answer(false)} className={secondaryButton}><X className="h-3.5 w-3.5" /> Decline</button>
        </div>
      ) : (item.type === "friend_request_accepted" || (item.type === "match_accepted" && !item.payload?.conversation_id)) && item.actor_id ? (
        <div className="ml-14 mt-2">
          <button type="button" disabled={busy} onClick={() => run(() => onMessage(item), "The chat couldn't be opened. Please try again.")} className={primaryButton}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />} Message
          </button>
        </div>
      ) : null}
    </li>
  );
}

function NotificationCenterInner({ onClose, inlineMode }) {
  const titleId = useId();
  const panelRef = useRef(null);
  useModalFocus(!inlineMode, panelRef);
  const navigate = useNavigate();
  const {
    notifications, actorProfiles, unreadCount, loading, loadingMore, hasMore, error,
    refresh, loadMore, markAsRead, markAllAsRead, remove, setPanelOpen,
  } = useAppNotifications();
  const [filter, setFilter] = useState("all");
  // Rows read while the Unread tab is open stay visible, so answers don't vanish under the pointer.
  const [keptIds, setKeptIds] = useState(() => new Set());

  useEffect(() => {
    setPanelOpen(true);
    return () => setPanelOpen(false);
  }, [setPanelOpen]);

  useEffect(() => {
    if (inlineMode) return;
    const handleKeyDown = (event) => event.key === "Escape" && onClose?.();
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inlineMode, onClose]);

  const read = (id) => {
    setKeptIds((current) => new Set(current).add(id));
    return markAsRead(id);
  };
  const go = (url) => {
    onClose?.();
    navigate(url);
  };
  const open = (item, url) => {
    if (!item.is_read) read(item.id);
    if (url) go(url);
  };
  const openChat = async (item) => {
    const { data, error: chatError } = await supabase.rpc("get_or_create_direct_conversation", { p_other_user_id: item.actor_id });
    if (chatError) throw chatError;
    markAsRead(item.id);
    go(`/community/chat/${data}`);
    return null;
  };

  const visible = filter === "all" ? notifications : notifications.filter((item) => !item.is_read || keptIds.has(item.id));
  const groups = groupNotificationsByDay(visible);

  const content = (
    <div className={`flex min-h-0 flex-1 flex-col ${inlineMode ? "w-full" : "px-5 pb-5"}`}>
      {!inlineMode && (
        <div className="flex items-center justify-between py-4">
          <h2 id={titleId} className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white">
            <BellRing className="h-5 w-5 text-emerald-600 dark:text-emerald-400" /> Notifications
          </h2>
          <button type="button" aria-label="Close notifications" onClick={onClose} className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`}>
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
          {[["all", "All"], ["unread", `Unread${unreadCount ? ` (${unreadCount})` : ""}`]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setKeptIds(new Set()); }} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${focusRing} ${filter === id ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white" : "text-slate-600 dark:text-slate-300"}`}>
              {label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" onClick={markAllAsRead} disabled={unreadCount === 0} className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-300 dark:hover:bg-emerald-950/50 ${focusRing}`}>
          <CheckCheck className="h-4 w-4" /> Mark all read
        </button>
        <button type="button" onClick={() => go("/Settings?tab=Notifications")} aria-label="Notification settings" title="Notification settings" className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`}>
          <Settings className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            {error} <button type="button" onClick={refresh} className={secondaryButton}>Try again</button>
          </div>
        )}
        {loading ? (
          <div className="flex min-h-48 items-center justify-center" role="status"><Loader2 className="h-7 w-7 animate-spin text-emerald-600" /><span className="sr-only">Loading notifications</span></div>
        ) : visible.length === 0 ? (
          !error && (
            <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
              {filter === "unread" ? "You're all caught up." : "Nothing here yet. Messages, reminders and community updates will show up here."}
            </p>
          )
        ) : (
          groups.map((group) => (
            <section key={group.label}>
              <h3 className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">{group.label}</h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <NotificationRow key={item.id} item={item} actor={actorProfiles[item.actor_id]} onOpen={open} onRead={read} onRemove={remove} onMessage={openChat} />
                ))}
              </ul>
            </section>
          ))
        )}
        {hasMore && !loading && (
          <button type="button" onClick={loadMore} disabled={loadingMore} className={`${secondaryButton} mx-auto flex min-h-11`}>
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />} Show older
          </button>
        )}
      </div>
    </div>
  );

  if (inlineMode) return content;
  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/50 backdrop-blur-xs" onClick={onClose}>
      <aside
        ref={panelRef}
        className="motion-dialog absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#14171c] dark:text-slate-100"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {content}
      </aside>
    </div>
  );
}

export default function NotificationCenter(props) {
  return <ErrorBoundary><NotificationCenterInner {...props} /></ErrorBoundary>;
}
