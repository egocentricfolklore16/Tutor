import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { useProfile } from "../../../../app/ProfileContext";
import Avatar from "../../../../components/common/Avatar";
import { createPost, MAX_POST_LENGTH } from "../../services/feedService";

export default function PostComposer({ currentUserId, groups, onPosted }) {
  const { profile } = useProfile();
  const [text, setText] = useState("");
  const [audience, setAudience] = useState("friends");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setPosting(true);
    setError("");
    try {
      const groupId = audience.startsWith("group:") ? audience.slice(6) : null;
      await createPost({ userId: currentUserId, text, visibility: audience, groupId });
      setText("");
      onPosted?.();
    } catch (err) {
      console.error("Unable to post:", err);
      setError(err?.message?.includes("too fast") ? err.message : "Your post couldn't be shared. Please try again.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#14171c]">
      <div className="flex items-center gap-3">
        <Avatar src={profile?.user_img} name={profile?.full_name} username={profile?.username} size="md" />
        <label htmlFor="community-post" className="text-sm font-bold text-slate-900 dark:text-white">Share something with your study circle</label>
      </div>
      <textarea
        id="community-post"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MAX_POST_LENGTH}
        rows={2}
        placeholder="A win, a study tip, or what you're working on today"
        className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-[#18211f] dark:text-white dark:placeholder:text-slate-400 dark:focus:ring-emerald-900"
      />
      {error && <p role="alert" className="mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select value={audience} onChange={(event) => setAudience(event.target.value)} aria-label="Who can see this post" className="min-h-11 min-w-0 max-w-[55%] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#18211f] dark:text-slate-100">
          <option value="friends">Friends</option>
          <option value="public">Everyone</option>
          {groups.map((group) => <option key={group.id} value={`group:${group.id}`}>{group.name}</option>)}
        </select>
        <span className="flex-1 text-right text-xs text-slate-500 dark:text-slate-400">{text.length > MAX_POST_LENGTH - 100 ? `${MAX_POST_LENGTH - text.length} left` : ""}</span>
        <button type="submit" disabled={posting || !text.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50">
          {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Post
        </button>
      </div>
    </form>
  );
}
