import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import NotificationToast from "../components/Notifications/NotificationToast";
import supabase from "../lib/supabase.js";
import { useRealtimeTable } from "../lib/realtime/index.js";
import { syncSubscription } from "../lib/push.js";
import {
  dismissNotification,
  getStoredNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../lib/notifications.js";
import { insertNotification, mergeNotifications, safeNotificationUrl, shouldShowToast } from "../lib/notificationContent.js";

const NotificationsContext = createContext(null);
const PAGE_SIZE = 40;
const isUnread = (item) => !item.is_read;

export function NotificationsProvider({ user, children }) {
  const userId = user?.id;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [rows, setRows] = useState([]);
  const [localItems, setLocalItems] = useState(getStoredNotifications);
  const [actorProfiles, setActorProfiles] = useState({});
  // Unread rows that are older than the ones loaded so far.
  const [olderUnread, setOlderUnread] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  // Pop-ups would cover the open notification panel, which already shows the same item.
  const panelOpenRef = useRef(false);
  const setPanelOpen = useCallback((open) => {
    panelOpenRef.current = open;
    if (open) setToast(null);
  }, []);

  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const requestedActorsRef = useRef(new Set());

  const loadActors = useCallback(async (items) => {
    const ids = [...new Set(items.map((item) => item.actor_id).filter(Boolean))].filter((id) => !requestedActorsRef.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => requestedActorsRef.current.add(id));
    const { data, error: profileError } = await supabase
      .from("community_profiles")
      .select("user_id, username, full_name, user_img")
      .in("user_id", ids);
    if (profileError) {
      ids.forEach((id) => requestedActorsRef.current.delete(id));
      console.error("Unable to load notification profiles:", profileError);
      return;
    }
    setActorProfiles((current) => ({ ...current, ...Object.fromEntries(data.map((profile) => [profile.user_id, profile])) }));
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [list, count] = await Promise.all([
      supabase.from("in_app_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(PAGE_SIZE),
      supabase.from("in_app_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_read", false),
    ]);
    if (list.error) {
      console.error("Unable to load notifications:", list.error);
      setError("Your notifications couldn't be loaded.");
    } else {
      setError(null);
      setRows(list.data);
      setHasMore(list.data.length === PAGE_SIZE);
      setOlderUnread(Math.max(0, (count.count || 0) - list.data.filter(isUnread).length));
      loadActors(list.data);
    }
    setLoading(false);
  }, [userId, loadActors]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const loadMore = useCallback(async () => {
    const oldest = rowsRef.current[rowsRef.current.length - 1];
    if (!userId || !oldest) return;
    setLoadingMore(true);
    const { data, error: loadError } = await supabase
      .from("in_app_notifications")
      .select("*")
      .eq("user_id", userId)
      .lt("created_at", oldest.created_at)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE);
    setLoadingMore(false);
    if (loadError) {
      console.error("Unable to load older notifications:", loadError);
      setError("Older notifications couldn't be loaded.");
      return;
    }
    setError(null);
    setRows((current) => [...current, ...data.filter((row) => !current.some((item) => item.id === row.id))]);
    setHasMore(data.length === PAGE_SIZE);
    setOlderUnread((current) => Math.max(0, current - data.filter(isUnread).length));
    loadActors(data);
  }, [userId, loadActors]);

  // Every write updates the screen first and reloads the real state if the server refuses.
  const write = useCallback(async (request) => {
    const { error: writeError } = await request;
    if (!writeError) return true;
    console.error("Unable to update notifications:", writeError);
    await refresh();
    return false;
  }, [refresh]);

  const markAsRead = useCallback(async (id) => {
    if (String(id).startsWith("local:")) {
      markNotificationRead(id.slice(6));
      return true;
    }
    setRows((current) => current.map((row) => (row.id === id ? { ...row, is_read: true } : row)));
    return write(supabase.from("in_app_notifications").update({ is_read: true }).eq("id", id));
  }, [write]);

  const markAllAsRead = useCallback(async () => {
    markAllNotificationsRead();
    if (!userId) return true;
    setRows((current) => current.map((row) => ({ ...row, is_read: true })));
    setOlderUnread(0);
    return write(supabase.from("in_app_notifications").update({ is_read: true }).eq("user_id", userId).eq("is_read", false));
  }, [userId, write]);

  const remove = useCallback(async (id) => {
    if (String(id).startsWith("local:")) {
      dismissNotification(id.slice(6));
      return true;
    }
    setRows((current) => current.filter((row) => row.id !== id));
    return write(supabase.from("in_app_notifications").delete().eq("id", id));
  }, [write]);

  const markConversationRead = useCallback(async (conversationId) => {
    if (!userId || !conversationId) return;
    const matches = (row) => row.type === "message" && !row.is_read && row.payload?.conversation_id === conversationId;
    setRows((current) => (current.some(matches) ? current.map((row) => (matches(row) ? { ...row, is_read: true } : row)) : current));
    await write(
      supabase
        .from("in_app_notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("type", "message")
        .eq("is_read", false)
        .eq("payload->>conversation_id", conversationId)
    );
  }, [userId, write]);

  const handleChange = useCallback(({ eventType, new: next, old }) => {
    if (eventType === "DELETE") {
      setRows((current) => current.filter((row) => row.id !== old.id));
      return;
    }
    if (eventType === "UPDATE") {
      setRows((current) => current.map((row) => (row.id === next.id ? { ...row, ...next } : row)));
      return;
    }
    setRows((current) => insertNotification(current, next));
    loadActors([next]);
    const conversationId = next.type === "message" ? next.payload?.conversation_id : null;
    if (conversationId && document.visibilityState === "visible" && pathRef.current.toLowerCase().endsWith(`/chat/${conversationId}`)) {
      markConversationRead(conversationId);
    } else if (!next.is_read && !panelOpenRef.current && shouldShowToast(next, pathRef.current)) {
      setToast(next);
    }
  }, [loadActors, markConversationRead]);

  useRealtimeTable({
    table: "in_app_notifications",
    filter: userId ? `user_id=eq.${userId}` : undefined,
    enabled: Boolean(userId),
    onChange: handleChange,
    onReconnect: refresh,
    onRecover: refresh,
  });

  useEffect(() => {
    const refreshLocal = () => setLocalItems(getStoredNotifications());
    window.addEventListener("storage", refreshLocal);
    window.addEventListener("hyper-tutor-notifications-updated", refreshLocal);
    return () => {
      window.removeEventListener("storage", refreshLocal);
      window.removeEventListener("hyper-tutor-notifications-updated", refreshLocal);
    };
  }, []);

  // The service worker asks the open app to change page when a push notification is tapped.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handleMessage = (event) => {
      if (event.data?.type === "NAVIGATE_NOTIFICATION") {
        event.ports[0]?.postMessage("handled");
        if (event.data.notificationId) markAsRead(event.data.notificationId);
        navigate(safeNotificationUrl(event.data.url) || "/notifications");
      } else if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGE") {
        syncSubscription(userId);
      }
    };
    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
  }, [markAsRead, navigate, userId]);

  const notifications = useMemo(() => mergeNotifications(rows, localItems), [rows, localItems]);
  const unreadCount = notifications.filter(isUnread).length + olderUnread;

  const value = useMemo(() => ({
    notifications,
    actorProfiles,
    unreadCount,
    loading,
    loadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
    markAsRead,
    markAllAsRead,
    markConversationRead,
    remove,
    setPanelOpen,
  }), [notifications, actorProfiles, unreadCount, loading, loadingMore, hasMore, error, refresh, loadMore, markAsRead, markAllAsRead, markConversationRead, remove, setPanelOpen]);

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      {toast && (
        <NotificationToast
          key={toast.id}
          notification={toast}
          actor={actorProfiles[toast.actor_id]}
          onOpen={(url) => {
            markAsRead(toast.id);
            setToast(null);
            navigate(url || "/notifications");
          }}
          onClose={() => setToast(null)}
        />
      )}
    </NotificationsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useAppNotifications must be used inside NotificationsProvider");
  return context;
}
