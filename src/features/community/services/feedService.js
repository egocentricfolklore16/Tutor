import supabase from "../../../lib/supabase.js";

/**
 * Fetch activity feed with cursor-based pagination
 */
export async function fetchActivityFeed({
  filter = "all",
  cursor = null,
  limit = 20,
  currentUserId = null,
}) {
  let query = supabase
    .from("activity_events")
    .select("id, actor_id, type, payload, visibility, group_id, created_at")
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (cursor) {
    query = query.lt("created_at", cursor);
  }

  if (filter === "milestones") {
    query = query.in("type", ["streak_milestone", "level_up", "achievement_unlocked"]);
  } else if (filter === "posts") {
    query = query.eq("type", "post");
  } else if (filter === "friends") {
    query = query.eq("visibility", "friends");
  } else if (filter === "groups") {
    query = query.eq("visibility", "group");
  }

  const { data, error } = await query;
  if (error) throw error;

  const rawEvents = data || [];
  const hasMore = rawEvents.length > limit;
  const events = hasMore ? rawEvents.slice(0, limit) : rawEvents;

  const actorIds = [...new Set(events.map((e) => e.actor_id))];
  let profileMap = new Map();

  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("community_profiles")
      .select("user_id, username, full_name, user_img, level")
      .in("user_id", actorIds);

    profileMap = new Map((profiles || []).map((p) => [p.user_id, p]));
  }

  // Batch fetch activity cheers in a single query
  const eventIds = events.map((e) => e.id);
  const cheerCountsMap = new Map();
  const userCheeredSet = new Set();

  if (eventIds.length > 0) {
    try {
      const { data: cheersData } = await supabase
        .from("activity_cheers")
        .select("activity_id, user_id")
        .in("activity_id", eventIds);

      (cheersData || []).forEach((c) => {
        const prev = cheerCountsMap.get(c.activity_id) || 0;
        cheerCountsMap.set(c.activity_id, prev + 1);
        if (currentUserId && c.user_id === currentUserId) {
          userCheeredSet.add(c.activity_id);
        }
      });
    } catch {
      // Graceful fallback if cheers table is missing or query fails
    }
  }

  const commentCounts = new Map();
  if (eventIds.length > 0) {
    const { data: comments, error: commentsError } = await supabase
      .from("activity_comments")
      .select("activity_id")
      .in("activity_id", eventIds);
    if (commentsError) console.error("Unable to load comment counts:", commentsError);
    (comments || []).forEach((comment) => {
      commentCounts.set(comment.activity_id, (commentCounts.get(comment.activity_id) || 0) + 1);
    });
  }

  const items = events.map((event) => {
    const backendCount = cheerCountsMap.get(event.id);
    const initialCount = backendCount !== undefined ? backendCount : (event.payload?.cheers || 0);

    return {
      ...event,
      cheer_count: initialCount,
      comment_count: commentCounts.get(event.id) || 0,
      is_cheered: userCheeredSet.has(event.id),
      actor_profile: profileMap.get(event.actor_id) || {
        user_id: event.actor_id,
        username: "learner",
        full_name: "Learner",
        user_img: null,
        level: 1,
      },
    };
  });

  const nextCursor = hasMore && events.length > 0 ? events[events.length - 1].created_at : null;

  return { items, nextCursor, hasMore };
}

/**
 * Toggle persistent cheer on an activity event
 */
export async function toggleActivityCheer(activityId, currentUserId) {
  if (!activityId || !currentUserId) return { cheered: false };

  const { data: existing, error: lookupError } = await supabase
    .from("activity_cheers")
    .select("id")
    .eq("activity_id", activityId)
    .eq("user_id", currentUserId)
    .maybeSingle();
  if (lookupError) throw lookupError;

  if (existing) {
    const { error } = await supabase
      .from("activity_cheers")
      .delete()
      .eq("id", existing.id);

    if (error) throw error;
    return { cheered: false };
  } else {
    const { error } = await supabase
      .from("activity_cheers")
      .insert({
        activity_id: activityId,
        user_id: currentUserId,
      });

    if (error) throw error;
    return { cheered: true };
  }
}

/**
 * Publish manual activity event
 */
export async function publishActivityEvent(actorId, type, payload = {}, visibility = "friends", groupId = null) {
  if (!actorId) return null;

  const { data, error } = await supabase
    .from("activity_events")
    .insert({
      actor_id: actorId,
      type,
      payload,
      visibility,
      group_id: groupId,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export const MAX_POST_LENGTH = 500;

/** Share a post with everyone, friends, or one group (`groupId`). */
export function createPost({ userId, text, visibility, groupId = null }) {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.length > MAX_POST_LENGTH) {
    throw new Error(`Write between 1 and ${MAX_POST_LENGTH} characters.`);
  }
  return publishActivityEvent(userId, "post", { text: trimmed }, groupId ? "group" : visibility, groupId);
}

export async function deleteActivity(activityId) {
  const { data, error } = await supabase.from("activity_events").delete().eq("id", activityId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("This activity couldn't be deleted.");
}

export async function fetchComments(activityId) {
  const { data, error } = await supabase
    .from("activity_comments")
    .select("id, user_id, body, created_at")
    .eq("activity_id", activityId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  const userIds = [...new Set(data.map((comment) => comment.user_id))];
  if (!userIds.length) return [];
  const { data: profiles } = await supabase
    .from("community_profiles")
    .select("user_id, username, full_name, user_img, level")
    .in("user_id", userIds);
  const byId = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
  return data.map((comment) => ({ ...comment, profile: byId.get(comment.user_id) || null }));
}

export async function addComment(activityId, userId, body) {
  const trimmed = (body || "").trim();
  if (!trimmed || trimmed.length > MAX_POST_LENGTH) {
    throw new Error(`Write between 1 and ${MAX_POST_LENGTH} characters.`);
  }
  const { error } = await supabase.from("activity_comments").insert({ activity_id: activityId, user_id: userId, body: trimmed });
  if (error) throw error;
}

export async function deleteComment(commentId) {
  const { error } = await supabase.from("activity_comments").delete().eq("id", commentId);
  if (error) throw error;
}
