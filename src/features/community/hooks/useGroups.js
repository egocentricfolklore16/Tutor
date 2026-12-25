import { useState, useEffect, useCallback, useRef } from "react";
import {
  fetchExploreGroups,
  fetchMyGroups,
  fetchGroupOverview,
  fetchMyGroupInvites,
  requestToJoinGroup,
  cancelJoinRequest,
  decideJoinRequest,
  leaveGroup,
  removeGroupMember,
  setGroupMemberRole,
  transferGroupOwnership,
  updateGroupPrivacy,
  inviteFriendToGroup,
  respondToGroupInvite,
} from "../services/groupsService.js";
import { useRealtimeTables } from "../../../lib/realtime/index.js";

export function useExploreGroups({ search = "", subject = "all", privacy = "all" } = {}) {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchExploreGroups({ search, subject, privacy });
      setGroups(data);
    } catch (err) {
      console.error("Error fetching explore groups:", err);
      setError(err.message || "Failed to load groups.");
    } finally {
      setLoading(false);
    }
  }, [search, subject, privacy]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  return { groups, loading, error, refetch: loadGroups, setGroups };
}

export function useMyGroups(userId) {
  const [myGroups, setMyGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadMyGroups = useCallback(async () => {
    if (!userId) {
      setMyGroups([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyGroups(userId);
      setMyGroups(data);
    } catch (err) {
      console.error("Error fetching my groups:", err);
      setError(err.message || "Failed to load my groups.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadMyGroups();
  }, [loadMyGroups]);

  return { myGroups, loading, error, refetch: loadMyGroups, setMyGroups };
}

export function useMyGroupInvites(userId) {
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(Boolean(userId));

  const loadInvites = useCallback(async () => {
    if (!userId) {
      setInvites([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchMyGroupInvites(userId);
      setInvites(data);
    } catch (err) {
      console.error("Error fetching my group invites:", err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  return { invites, loading, refetch: loadInvites };
}

export function useGroupOverview(groupId) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(groupId));
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    if (!groupId) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGroupOverview(groupId);
      if (res && res.success) {
        setData(res);
      } else {
        setData(null);
        setError(res?.error === "group_not_found" ? "This group no longer exists, or you don't have access to it." : "The group couldn't be loaded.");
      }
    } catch (err) {
      console.error("Error fetching group overview:", err);
      setError("The group couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return { overview: data, loading, error, refetch: loadOverview, setData };
}

export function useGroupActions() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const executeAction = async (actionFn, ...args) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await actionFn(...args);
      return res;
    } catch (err) {
      console.error("Group action failed:", err);
      setError(err.message || "Action failed.");
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    error,
    requestJoin: (groupId, msg) => executeAction(requestToJoinGroup, groupId, msg),
    cancelRequest: (reqId) => executeAction(cancelJoinRequest, reqId),
    decideRequest: (reqId, decision) => executeAction(decideJoinRequest, reqId, decision),
    leave: (groupId) => executeAction(leaveGroup, groupId),
    removeMember: (groupId, targetId, ban) => executeAction(removeGroupMember, groupId, targetId, ban),
    setRole: (groupId, targetId, role) => executeAction(setGroupMemberRole, groupId, targetId, role),
    transferOwner: (groupId, newOwnerId) => executeAction(transferGroupOwnership, groupId, newOwnerId),
    updatePrivacy: (groupId, privacy) => executeAction(updateGroupPrivacy, groupId, privacy),
    inviteFriend: (groupId, inviteeId) => executeAction(inviteFriendToGroup, groupId, inviteeId),
    respondToInvite: (inviteId, status) => executeAction(respondToGroupInvite, inviteId, status),
  };
}

export function useGroups(userId, options = {}) {
  const explore = useExploreGroups(options);
  const my = useMyGroups(userId);
  const myInvites = useMyGroupInvites(userId);
  const overview = useGroupOverview(options.selectedGroupId);
  const actions = useGroupActions();
  const refreshTimerRef = useRef(null);

  const refreshGroupsSoon = useCallback(() => {
    clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      explore.refetch();
      my.refetch();
      myInvites.refetch();
      if (options.selectedGroupId) overview.refetch();
    }, 300);
  }, [explore, my, myInvites, overview, options.selectedGroupId]);

  useRealtimeTables({
    subscriptions: userId
      ? [
          { table: "study_groups", filter: `owner_id=eq.${userId}` },
          { table: "study_group_members", filter: `user_id=eq.${userId}` },
          { table: "study_group_join_requests", filter: `user_id=eq.${userId}` },
          { table: "study_group_invites", filter: `invitee_id=eq.${userId}` },
          ...(options.selectedGroupId
            ? [
                { table: "study_group_members", filter: `group_id=eq.${options.selectedGroupId}` },
                { table: "study_group_join_requests", filter: `group_id=eq.${options.selectedGroupId}` },
              ]
            : []),
        ]
      : [],
    enabled: Boolean(userId),
    onChange: refreshGroupsSoon,
    onReconnect: refreshGroupsSoon,
    onRecover: refreshGroupsSoon,
  });

  useEffect(
    () => () => clearTimeout(refreshTimerRef.current),
    []
  );

  return {
    exploreGroups: explore.groups,
    exploreLoading: explore.loading,
    exploreError: explore.error,
    refetchExplore: explore.refetch,

    myGroups: my.myGroups,
    myGroupsLoading: my.loading,
    refetchMyGroups: my.refetch,

    myGroupInvites: myInvites.invites,
    myGroupInvitesLoading: myInvites.loading,
    refetchMyGroupInvites: myInvites.refetch,

    groupOverview: overview.overview,
    overviewLoading: overview.loading,
    overviewError: overview.error,
    refetchOverview: overview.refetch,

    groupActions: actions,
  };
}
