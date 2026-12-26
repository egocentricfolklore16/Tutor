// Everything Hyper Tutor keeps about one student: how to copy it, and how to delete it.
// Used by the account-data function. It has no server-only code, so it can be tested without a server.

const PAGE = 1000;
const FILES_PER_REMOVAL = 100;

/** Buckets where a student's files are kept, in a folder named after their id. */
export const FILE_BUCKETS = ["resources", "user-images", "userImage"];

/** Deleting an account needs a sign-in at most this old, so that an open device isn't enough. */
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/**
 * Tables with a student's data: which columns say it is theirs, a unique order for reading in pages, and columns to
 * leave out (secrets, staff notes and who else was involved). When you add a table with student data, add it here.
 */
export const STUDENT_TABLES = {
  profiles: { by: ["user_id"], order: ["user_id"] },
  user_preferences: { by: ["user_id"], order: ["user_id"] },
  notification_preferences: { by: ["user_id"], order: ["user_id"] },
  Study: { by: ["user_id"] },
  recurring_sessions: { by: ["user_id"] },
  time_blocks: { by: ["user_id"] },
  deadlines: { by: ["user_id"] },
  study_plans: { by: ["student_id"] },
  courses: { by: ["user_id"] },
  course_topics: { by: ["user_id"] },
  roadmap_tickets: { by: ["user_id"] },
  session_notes: { by: ["user_id"] },
  session_flashcards: { by: ["user_id"] },
  flashcard_schedules: { by: ["user_id"], order: ["flashcard_id"] },
  flashcard_reviews: { by: ["user_id"] },
  session_quizzes: { by: ["user_id"] },
  session_quiz_questions: { by: ["user_id"] },
  session_quiz_attempts: { by: ["user_id"] },
  session_resources: { by: ["user_id"] },
  ai_conversations: { by: ["user_id"] },
  ai_messages: { by: ["user_id"] },
  ai_usage_logs: { by: ["student_id"] },
  ai_error_log: { by: ["user_id"] },
  knowledge_gaps: { by: ["student_id"] },
  learning_events: { by: ["user_id"] },
  study_history: { by: ["user_id"] },
  study_session_logs: { by: ["user_id"] },
  study_pomodoros: { by: ["user_id"] },
  daily_session_tracking: { by: ["user_id"] },
  users_streaks: { by: ["user_id"], order: ["user_id"] },
  streak_days: { by: ["user_id"] },
  streak_slipping: { by: ["user_id"] },
  user_streak_timezones: { by: ["user_id"], order: ["user_id"] },
  xp_events: { by: ["user_id"] },
  user_achievements: { by: ["user_id"], order: ["achievement_id"] },
  quest_claims: { by: ["user_id"] },
  study_reward_activity: { by: ["user_id"], order: ["session_id"] },
  study_reward_daily_totals: { by: ["user_id"], order: ["reward_date"] },
  activity_events: { by: ["user_id", "actor_id"] },
  activity_feed: { by: ["user_id"] },
  activity_feed_reactions: { by: ["user_id"] },
  activity_cheers: { by: ["user_id"] },
  activity_comments: { by: ["user_id"] },
  friendships: { by: ["requester_id", "addressee_id"] },
  match_requests: { by: ["requester_id", "tutor_id"] },
  peer_tutor_profiles: { by: ["user_id"], order: ["user_id"] },
  study_groups: { by: ["owner_id", "created_by"] },
  study_group_members: { by: ["user_id"] },
  study_group_invites: { by: ["inviter_id", "invitee_id"] },
  study_group_join_requests: { by: ["user_id"], omit: ["decided_by"] },
  study_group_bans: { by: ["user_id"], omit: ["banned_by"] },
  group_study_sessions: { by: ["host_id"] },
  group_study_session_participants: { by: ["user_id"] },
  study_rooms: { by: ["host_id", "created_by"] },
  study_room_members: { by: ["user_id"] },
  conversations: { by: ["created_by"] },
  conversation_participants: { by: ["user_id"] },
  conversation_mutes: { by: ["user_id"] },
  messages: { by: ["sender_id"] },
  message_reactions: { by: ["user_id"], order: ["message_id", "emoji"] },
  pinned_messages: { by: ["pinned_by"], order: ["message_id"] },
  forum_posts: { by: ["author_id"] },
  forum_answers: { by: ["author_id"] },
  forum_votes: { by: ["user_id"], order: ["target_type", "target_id"] },
  community_reports: { by: ["reporter_id"] },
  forum_reports: { by: ["reporter_id"] },
  message_reports: { by: ["reporter_id"] },
  feedback: { by: ["user_id"], omit: ["admin_notes", "priority", "sentiment"] },
  feedback_replies: { by: ["author_id"] },
  feedback_votes: { by: ["user_id"] },
  feedback_rewards: { by: ["user_id"] },
  feedback_prompt_events: { by: ["user_id"] },
  user_feedback_state: { by: ["user_id"], order: ["user_id"] },
  in_app_notifications: { by: ["user_id"] },
  notification_log: { by: ["user_id"] },
  push_subscriptions: { by: ["user_id"], omit: ["endpoint", "p256dh", "auth"] },
  payments: { by: ["user_id"] },
  subscriptions: { by: ["user_id"] },
};

async function must(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

const isStudents = (columns, userId) => columns.map((column) => `${column}.eq.${userId}`).join(",");

/** Reads every row, a page at a time. `query` makes a fresh query, which must have a unique order. */
async function readAll(query) {
  const rows = [];
  for (;;) {
    const page = await must(query().range(rows.length, rows.length + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

async function readTable(admin, table, userId) {
  const { by, order = ["id"], omit = [] } = STUDENT_TABLES[table];
  const rows = await readAll(() =>
    order.reduce((query, column) => query.order(column), admin.from(table).select("*").or(isStudents(by, userId)))
  );
  return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !omit.includes(column))));
}

/** A copy of everything stored about the student. It throws rather than return a copy with something missing. */
export async function collectAccount(admin, user) {
  const tables = Object.keys(STUDENT_TABLES);
  const data = {};
  for (let start = 0; start < tables.length; start += 8) {
    const names = tables.slice(start, start + 8);
    const results = await Promise.all(names.map((table) => readTable(admin, table, user.id)));
    names.forEach((table, index) => { data[table] = results[index]; });
  }
  return {
    account: {
      id: user.id,
      email: user.email ?? null,
      created_at: user.created_at ?? null,
      last_sign_in_at: user.last_sign_in_at ?? null,
      sign_in_methods: user.app_metadata?.providers ?? [],
      details_from_sign_up: user.user_metadata ?? {},
    },
    data,
  };
}

/** Paths of all the student's files in a bucket, including those in folders. */
export async function listFiles(storage, bucket, userId) {
  const paths = [];
  const folders = [userId];
  while (folders.length) {
    const folder = folders.pop();
    const entries = [];
    for (;;) {
      const page = await must(storage.from(bucket).list(folder, { limit: PAGE, offset: entries.length, sortBy: { column: "name", order: "asc" } }));
      entries.push(...page);
      if (page.length < PAGE) break;
    }
    // Storage lists a folder as an entry without an id.
    for (const { id, name } of entries) (id ? paths : folders).push(`${folder}/${name}`);
  }
  return paths;
}

async function deleteFiles(admin, userId) {
  for (const bucket of FILE_BUCKETS) {
    const paths = await listFiles(admin.storage, bucket, userId);
    for (let start = 0; start < paths.length; start += FILES_PER_REMOVAL) {
      await must(admin.storage.from(bucket).remove(paths.slice(start, start + FILES_PER_REMOVAL)));
    }
    if (paths.length && (await listFiles(admin.storage, bucket, userId)).length) {
      throw new Error(`Some files in ${bucket} could not be deleted`);
    }
  }
}

/** Groups with other members go to an admin, or else to whoever has been there longest. */
async function handOverGroups(admin, userId) {
  const groups = await readAll(() =>
    admin.from("study_groups").select("id, owner_id").or(isStudents(["owner_id", "created_by"], userId)).order("id")
  );
  for (const { id, owner_id: ownerId } of groups) {
    if (ownerId !== userId) {
      await must(admin.from("study_groups").update({ created_by: ownerId }).eq("id", id));
      continue;
    }
    const others = await must(
      admin.from("study_group_members").select("user_id, role").eq("group_id", id).eq("status", "approved").neq("user_id", userId).order("joined_at")
    );
    const next = others.find(({ role }) => role === "admin") ?? others[0];
    if (!next) continue;
    await must(admin.from("study_groups").update({ owner_id: next.user_id, created_by: next.user_id }).eq("id", id));
    await must(admin.from("study_group_members").update({ role: "admin" }).eq("group_id", id).eq("user_id", userId));
    await must(admin.from("study_group_members").update({ role: "owner" }).eq("group_id", id).eq("user_id", next.user_id));
  }

  const sessions = await readAll(() => admin.from("group_study_sessions").select("id, group_id").eq("host_id", userId).order("id"));
  for (const { id, group_id: groupId } of sessions) {
    const [group] = await must(admin.from("study_groups").select("owner_id").eq("id", groupId));
    if (group && group.owner_id !== userId) {
      await must(admin.from("group_study_sessions").update({ host_id: group.owner_id }).eq("id", id));
    }
  }
}

/** Otherwise the other person's messages would disappear with the chat. */
async function handOverChats(admin, userId) {
  const chats = await readAll(() => admin.from("conversations").select("id").eq("created_by", userId).order("id"));
  for (const { id } of chats) {
    const [other] = await must(
      admin.from("conversation_participants").select("user_id").eq("conversation_id", id).neq("user_id", userId).order("joined_at").limit(1)
    );
    if (other) await must(admin.from("conversations").update({ created_by: other.user_id }).eq("id", id));
  }
}

/** Keeps the time that others spent in a room. */
async function handOverRooms(admin, userId) {
  const rooms = await readAll(() =>
    admin.from("study_rooms").select("id, host_id, status").or(isStudents(["host_id", "created_by"], userId)).order("id")
  );
  for (const { id, host_id: hostId, status } of rooms) {
    if (hostId !== userId) {
      await must(admin.from("study_rooms").update({ created_by: hostId }).eq("id", id));
      continue;
    }
    const others = await must(
      admin.from("study_room_members").select("user_id, left_at").eq("room_id", id).neq("user_id", userId).order("joined_at")
    );
    const next = others.find(({ left_at: leftAt }) => !leftAt) ?? others[0];
    if (!next) {
      await must(admin.from("study_rooms").delete().eq("id", id));
      continue;
    }
    await must(
      admin.from("study_rooms")
        .update({ host_id: next.user_id, created_by: next.user_id, status: next.left_at ? "closed" : status })
        .eq("id", id)
    );
  }
}

/**
 * Deletes the student and everything stored about them. Deleting the sign-in deletes most rows by itself, so this
 * first does what that doesn't. Every step can be repeated, so a student can try again after a failure.
 */
export async function deleteAccount(admin, userId) {
  await handOverGroups(admin, userId);
  await handOverChats(admin, userId);
  await handOverRooms(admin, userId);
  // The database would keep these without the student's id, but with their name, email or words.
  await must(admin.from("in_app_notifications").delete().eq("actor_id", userId));
  await must(admin.from("feedback").delete().eq("user_id", userId));
  await must(admin.from("ai_error_log").delete().eq("user_id", userId));
  // Files go before the sign-in: without it, nobody could ask to have leftover files deleted.
  await deleteFiles(admin, userId);
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw error;
}

/** When the student last proved who they are, from a token the server has already checked. 0 when unknown. */
export function lastSignInAt(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { amr } = JSON.parse(atob(payload));
    const times = amr.map(({ timestamp }) => Number(timestamp)).filter(Number.isFinite);
    return times.length ? Math.max(...times) * 1000 : 0;
  } catch {
    return 0;
  }
}

export const signedInRecently = (token, now = Date.now()) => now - lastSignInAt(token) <= RECENT_SIGN_IN_MS;
