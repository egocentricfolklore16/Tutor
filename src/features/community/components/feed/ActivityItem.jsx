import { useState } from "react";
import { Clock, Flame, Crown, Shield, Award, Heart, MessageCircle, Trash2, Flag } from "lucide-react";
import { formatRelativeTime } from "../../../../lib/communityChat";
import { deleteActivity } from "../../services/feedService";
import ActivityComments from "./ActivityComments";
import Avatar from "../../../../components/common/Avatar";

export function ActivityItem({ item, onUserClick, onCheer, currentUserId, groupName, onChanged, onReport }) {
  const isCheered = Boolean(item.is_cheered);
  const cheerCount = Number(item.cheer_count || 0);
  const commentCount = Number(item.comment_count || 0);
  const isPost = item.type === "post";
  const isMine = item.actor_id === currentUserId;
  const [showComments, setShowComments] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleDelete = async () => {
    try {
      await deleteActivity(item.id);
      onChanged?.();
    } catch (error) {
      console.error("Unable to delete activity:", error);
      setDeleteError("This couldn't be deleted. Please try again.");
      setConfirmingDelete(false);
    }
  };

  const handleCheer = (e) => {
    e.stopPropagation();
    if (onCheer) {
      onCheer(item.id);
    }
  };

  const getEventBadge = () => {
    switch (item.type) {
      case "session_completed":
        return {
          icon: Clock,
          color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
          text: `Completed ${item.payload?.duration_minutes || 25}m study session`,
        };
      case "streak_milestone":
        return {
          icon: Flame,
          color: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
          text: `Reached a ${item.payload?.days || 7}-day study streak!`,
        };
      case "level_up":
        return {
          icon: Crown,
          color: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300",
          text: `Leveled up to Level ${item.payload?.level || 2}!`,
        };
      case "group_joined":
        return {
          icon: Shield,
          color: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
          text: `Joined study group "${item.payload?.group_name || "Study Group"}"`,
        };
      case "achievement_unlocked":
      default:
        return {
          icon: Award,
          color: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
          text: item.payload?.title ? `Unlocked "${item.payload.title}"` : "Unlocked a study achievement!",
        };
    }
  };

  const badge = isPost ? null : getEventBadge();
  const Icon = badge?.icon;
  const actor = item.actor_profile || {};
  const audience = item.visibility === "group" ? groupName || "Group" : item.visibility === "public" ? "Everyone" : "Friends";
  const actionClass = "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#14171c]">
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => onUserClick?.(actor.user_id)} aria-label={`View ${actor.full_name || actor.username || "learner"}'s profile`} className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
          <Avatar src={actor.user_img} name={actor.full_name} username={actor.username} size="md" level={actor.level} />
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <button type="button" onClick={() => onUserClick?.(actor.user_id)} className="truncate rounded text-sm font-bold text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-white">
              {actor.full_name || actor.username || "Learner"}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{formatRelativeTime(item.created_at)} · {audience}</span>
          </div>

          {isPost ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800 dark:text-slate-100">{item.payload?.text}</p>
          ) : (
            <div className={`inline-flex max-w-full items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-bold ${badge.color}`}>
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{badge.text}</span>
            </div>
          )}

          {item.payload?.subject && <p className="text-xs text-slate-600 dark:text-slate-400">Subject: {item.payload.subject}</p>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={handleCheer}
          aria-pressed={isCheered}
          aria-label={`Cheer activity (${cheerCount} cheers)`}
          className={`${actionClass} ${isCheered ? "text-rose-700 dark:text-rose-400" : ""}`}
        >
          <Heart className={`h-4 w-4 ${isCheered ? "fill-rose-500 text-rose-500" : ""}`} /> {cheerCount > 0 ? cheerCount : "Cheer"}
        </button>
        <button type="button" onClick={() => setShowComments((open) => !open)} aria-expanded={showComments} className={actionClass}>
          <MessageCircle className="h-4 w-4" /> {commentCount > 0 ? `${commentCount} ${commentCount === 1 ? "comment" : "comments"}` : "Comment"}
        </button>
        <span className="flex-1" />
        {isMine ? (
          confirmingDelete ? (
            <>
              <button type="button" onClick={handleDelete} className={`${actionClass} text-rose-700 dark:text-rose-400`}>Delete</button>
              <button type="button" onClick={() => setConfirmingDelete(false)} className={actionClass}>Keep</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete from feed" title="Delete" className={actionClass}><Trash2 className="h-4 w-4" /></button>
          )
        ) : (
          <button type="button" onClick={() => onReport?.(item)} aria-label="Report" title="Report" className={actionClass}><Flag className="h-4 w-4" /></button>
        )}
      </div>
      {deleteError && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{deleteError}</p>}
      {showComments && <ActivityComments activityId={item.id} commentCount={commentCount} currentUserId={currentUserId} isActivityOwner={isMine} onUserClick={onUserClick} onChanged={onChanged} />}
    </article>
  );
}
