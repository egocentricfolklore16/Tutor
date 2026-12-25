import { useState, useEffect, useCallback, useRef } from "react";
import {
  fetchActivityFeed,
  toggleActivityCheer,
} from "../services/feedService";
import { useRealtimeTables } from "../../../lib/realtime/index.js";

export function useActivityFeed({ filter = "all", limit = 20, currentUserId = null } = {}) {
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const filterRef = useRef(filter);
  filterRef.current = filter;

  const requestIdRef = useRef(0);

  // Background refreshes keep the current items on screen instead of flashing the skeleton.
  const loadFeed = useCallback(async ({ background = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (!background) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await fetchActivityFeed({ filter, limit, currentUserId });
      if (requestId !== requestIdRef.current) return;
      setError(null);
      setItems(res.items);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      if (background) console.error("Activity feed refresh failed:", err);
      else setError(err?.message || "Failed to load activity feed");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [filter, limit, currentUserId]);
  const loadInitialFeed = useCallback(() => loadFeed(), [loadFeed]);
  const refreshFeed = useCallback(() => loadFeed({ background: true }), [loadFeed]);

  useEffect(() => {
    loadInitialFeed();
  }, [loadInitialFeed]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    try {
      const res = await fetchActivityFeed({
        filter: filterRef.current,
        cursor: nextCursor,
        limit,
        currentUserId,
      });
      if (requestId !== requestIdRef.current) return;
      setItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        const newItems = res.items.filter((i) => !existingIds.has(i.id));
        return [...prev, ...newItems];
      });
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      console.error("Error loading more feed items:", err);
    } finally {
      setLoadingMore(false);
    }
  };

  const realtimeRefreshTimerRef = useRef(null);
  const refreshFeedSoon = useCallback(() => {
    clearTimeout(realtimeRefreshTimerRef.current);
    realtimeRefreshTimerRef.current = setTimeout(refreshFeed, 300);
  }, [refreshFeed]);

  useRealtimeTables({
    subscriptions: [
      { table: "activity_events" },
      { table: "activity_cheers" },
      { table: "activity_comments" },
    ],
    onChange: refreshFeedSoon,
    onReconnect: refreshFeed,
    onRecover: refreshFeed,
  });

  useEffect(
    () => () => clearTimeout(realtimeRefreshTimerRef.current),
    []
  );

  const toggleCheer = useCallback(
    async (activityId) => {
      if (!activityId || !currentUserId) return;

      // Optimistic state update
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== activityId) return item;
          const wasCheered = Boolean(item.is_cheered);
          const currentCount = Number(item.cheer_count || 0);
          return {
            ...item,
            is_cheered: !wasCheered,
            cheer_count: wasCheered ? Math.max(0, currentCount - 1) : currentCount + 1,
          };
        })
      );

      try {
        const res = await toggleActivityCheer(activityId, currentUserId);
        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== activityId) return item;
            return {
              ...item,
              is_cheered: res.cheered,
            };
          })
        );
      } catch (err) {
        console.error("Error toggling activity cheer:", err);
        // Rollback optimistic update
        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== activityId) return item;
            const wasCheered = Boolean(item.is_cheered);
            const currentCount = Number(item.cheer_count || 0);
            return {
              ...item,
              is_cheered: !wasCheered,
              cheer_count: wasCheered ? Math.max(0, currentCount - 1) : currentCount + 1,
            };
          })
        );
      }
    },
    [currentUserId]
  );

  return {
    items,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMore,
    toggleCheer,
    refetch: loadInitialFeed,
    refresh: refreshFeed,
  };
}
