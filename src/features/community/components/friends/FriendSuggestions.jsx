import { useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import Avatar from "../../../../components/common/Avatar";
import { fetchFriendSuggestions } from "../../services/friendsService";

const count = (n, singular) => `${n} ${singular}${n === 1 ? "" : "s"}`;

function reason(person) {
  if (person.mutual_friends) return count(person.mutual_friends, "mutual friend");
  if (person.shared_groups) return count(person.shared_groups, "shared group");
  return `${count(person.shared_subjects, "subject")} in common`;
}

export default function FriendSuggestions({ onSendRequest, onUserClick }) {
  const [people, setPeople] = useState([]);

  useEffect(() => {
    let active = true;
    fetchFriendSuggestions()
      .then((data) => active && setPeople(data))
      .catch((error) => console.error("Unable to load friend suggestions:", error));
    return () => {
      active = false;
    };
  }, []);

  const handleAdd = async (userId) => {
    if (await onSendRequest(userId)) setPeople((current) => current.filter((person) => person.user_id !== userId));
  };

  if (!people.length) return null;
  return (
    <section className="rounded-2xl bg-white p-5 shadow-surface dark:bg-[#14171c]">
      <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">People you may know</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {people.map((person) => (
          <li key={person.user_id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-[#18211f]">
            <button type="button" onClick={() => onUserClick(person.user_id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
              <Avatar src={person.user_img} name={person.full_name} username={person.username} size="sm" level={person.level} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">{person.full_name || person.username || "Learner"}</span>
                <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{reason(person)}</span>
              </span>
            </button>
            <button type="button" onClick={() => handleAdd(person.user_id)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
              <UserPlus className="h-4 w-4" /> Add
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
