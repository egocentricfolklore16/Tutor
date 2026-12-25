import { useCallback, useEffect, useState } from "react";
import { Loader2, Send, Trash2 } from "lucide-react";
import { useProfile } from "../../../../app/ProfileContext";
import Avatar from "../../../../components/common/Avatar";
import { formatRelativeTime } from "../../../../lib/communityChat";
import { addComment, deleteComment, fetchComments, MAX_POST_LENGTH } from "../../services/feedService";

export default function ActivityComments({ activityId, commentCount, currentUserId, isActivityOwner, onUserClick, onChanged }) {
  const [comments, setComments] = useState(null);
  const { profile } = useProfile();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setComments(await fetchComments(activityId));
    } catch (err) {
      console.error("Unable to load comments:", err);
      setComments((current) => current || []);
      setError("Comments couldn't be loaded.");
    }
  }, [activityId]);

  // The count changes when anyone comments, so this also picks up new comments live.
  useEffect(() => {
    load();
  }, [load, commentCount]);

  const run = async (action, failure) => {
    setError("");
    try {
      await action();
      await load();
      onChanged?.();
      return true;
    } catch (err) {
      console.error("Comment action failed:", err);
      setError(err?.message?.includes("too fast") ? err.message : failure);
      return false;
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSending(true);
    if (await run(() => addComment(activityId, currentUserId, text), "Your comment couldn't be sent. Please try again.")) setText("");
    setSending(false);
  };

  return (
    <div className="mt-2 border-t border-slate-200 pt-3 dark:border-slate-800">
      {comments === null ? (
        <div role="status" className="flex justify-center py-3"><Loader2 className="h-5 w-5 animate-spin text-emerald-600" /><span className="sr-only">Loading comments</span></div>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => {
            const name = comment.profile?.full_name || comment.profile?.username || "Learner";
            return (
              <li key={comment.id} className="flex items-start gap-2">
                <Avatar src={comment.profile?.user_img} name={name} size="sm" />
                <div className="min-w-0 flex-1 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <button type="button" onClick={() => onUserClick?.(comment.user_id)} className="rounded font-bold text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-white">{name}</button> · {formatRelativeTime(comment.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-100">{comment.body}</p>
                </div>
                {(comment.user_id === currentUserId || isActivityOwner) && (
                  <button type="button" onClick={() => run(() => deleteComment(comment.id), "That comment couldn't be deleted.")} aria-label={`Delete ${name}'s comment`} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-rose-950/40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <Avatar src={profile?.user_img} name={profile?.full_name} username={profile?.username} size="sm" />
        <input value={text} onChange={(event) => setText(event.target.value)} maxLength={MAX_POST_LENGTH} aria-label="Write a comment" placeholder="Write a comment" className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#18211f] dark:text-white dark:placeholder:text-slate-400" />
        <button type="submit" disabled={sending || !text.trim()} aria-label="Send comment" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
