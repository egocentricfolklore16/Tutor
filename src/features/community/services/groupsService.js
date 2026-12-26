import supabase, { getSignedInUser } from "../../../lib/supabase.js";

export async function fetchExploreGroups({ search = "", subject = "all", privacy = "all", limit = 20, offset = 0 } = {}) {
  const { data, error } = await supabase.rpc("get_explore_groups", {
    p_search: search,
    p_subject: subject,
    p_privacy_filter: privacy,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) throw error;
  return data || [];
}

export async function fetchMyGroups(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from("study_group_members")
    .select("*, group:study_groups(*)")
    .eq("user_id", userId);

  if (error) throw error;
  return data || [];
}

export async function fetchGroupOverview(groupId) {
  if (!groupId) return null;
  const { data, error } = await supabase.rpc("get_group_overview", {
    p_group_id: groupId,
  });

  if (error) throw error;
  return data;
}

export async function createGroup({ userId, name, description, subject, privacy = "public" }) {
  if (!userId || !name?.trim() || !subject?.trim()) {
    throw new Error("Group name and subject are required.");
  }

  const { data: newGrp, error } = await supabase
    .from("study_groups")
    .insert({
      name: name.trim(),
      description: (description || "").trim(),
      subject: subject.trim(),
      privacy,
      owner_id: userId,
      created_by: userId,
    })
    .select()
    .single();

  if (error) throw error;

  // The database adds the creator as owner and creates the group chat.
  return newGrp;
}

export async function requestToJoinGroup(groupId, message = "") {
  const { data, error } = await supabase.rpc("request_to_join_group", {
    p_group_id: groupId,
    p_message: message,
  });

  if (error) throw error;
  return data;
}

export async function cancelJoinRequest(requestId) {
  const { data, error } = await supabase.rpc("cancel_join_request", {
    p_request_id: requestId,
  });

  if (error) throw error;
  return data;
}

export async function decideJoinRequest(requestId, decision) {
  const { data, error } = await supabase.rpc("decide_join_request", {
    p_request_id: requestId,
    p_decision: decision,
  });

  if (error) throw error;
  return data;
}

export async function leaveGroup(groupId) {
  const { data, error } = await supabase.rpc("leave_group", {
    p_group_id: groupId,
  });

  if (error) throw error;
  return data;
}

export async function removeGroupMember(groupId, targetUserId, ban = false) {
  const { data, error } = await supabase.rpc("remove_group_member", {
    p_group_id: groupId,
    p_target_user_id: targetUserId,
    p_ban: ban,
  });

  if (error) throw error;
  return data;
}

export async function setGroupMemberRole(groupId, targetUserId, newRole) {
  const { data, error } = await supabase.rpc("set_group_member_role", {
    p_group_id: groupId,
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });

  if (error) throw error;
  return data;
}

export async function transferGroupOwnership(groupId, newOwnerId) {
  const { data, error } = await supabase.rpc("transfer_group_ownership", {
    p_group_id: groupId,
    p_new_owner_id: newOwnerId,
  });

  if (error) throw error;
  return data;
}

export async function updateGroupPrivacy(groupId, newPrivacy) {
  const { data, error } = await supabase.rpc("update_group_privacy", {
    p_group_id: groupId,
    p_new_privacy: newPrivacy,
  });

  if (error) throw error;
  return data;
}

export async function updateGroupDetails(groupId, { name, description, privacy }) {
  const { data, error } = await supabase
    .from("study_groups")
    .update({
      name: name.trim(),
      description: (description || "").trim(),
      privacy,
      updated_at: new Date().toISOString(),
    })
    .eq("id", groupId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteGroup(groupId) {
  const { error } = await supabase.from("study_groups").delete().eq("id", groupId);
  if (error) throw error;
  return true;
}

export async function inviteFriendToGroup(groupId, inviteeId) {
  const { data: { user } } = await getSignedInUser();
  if (!user) throw new Error("Must be logged in to send invites.");

  const { data, error } = await supabase
    .from("study_group_invites")
    .insert({
      group_id: groupId,
      inviter_id: user.id,
      invitee_id: inviteeId,
      status: "pending",
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function fetchMyGroupInvites(userId) {
  if (!userId) return [];
  const { data, error } = await supabase.rpc("get_my_group_invites");
  if (error) throw error;
  if (!data?.length) return [];

  const { data: inviters } = await supabase
    .from("community_profiles")
    .select("user_id, user_img")
    .in("user_id", [...new Set(data.map((invite) => invite.inviter?.user_id).filter(Boolean))]);
  const images = new Map((inviters || []).map((person) => [person.user_id, person.user_img]));
  return data.map((invite) => ({ ...invite, inviter: { ...invite.inviter, user_img: images.get(invite.inviter?.user_id) || null } }));
}

export async function respondToGroupInvite(inviteId, status) {
  if (!["accepted", "declined"].includes(status)) {
    throw new Error("Invalid status response.");
  }
  const { data, error } = await supabase.rpc("respond_to_group_invite", {
    p_invite_id: inviteId,
    p_accept: status === "accepted",
  });
  if (error) throw error;
  if (!data?.success) throw new Error("This invitation is no longer available.");
  return data;
}
