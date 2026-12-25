import { Bell, CalendarClock, HelpCircle, GraduationCap, Heart, Layers3, MessageSquare, TrendingUp, Users } from "lucide-react";
import AchievementIcon from "../common/AchievementIcon";
import { getNotificationCategory } from "../../lib/notificationContent.js";

const ICONS = {
  messages: MessageSquare,
  friends: Users,
  groups: Users,
  forum: HelpCircle,
  tutoring: GraduationCap,
  activity: Heart,
  reminders: CalendarClock,
  progress: TrendingUp,
  general: Bell,
};

export default function NotificationIcon({ item, actor }) {
  if (actor?.user_img) {
    return <img src={actor.user_img} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  }
  const isAchievement = item.type === "achievement_unlocked";
  const category = getNotificationCategory(item.type);
  const Icon = item.type === "flashcards_due" ? Layers3 : ICONS[category];
  const color = category === "progress"
    ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300";
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${color}`} aria-hidden="true">
      {isAchievement ? <AchievementIcon icon={item.payload?.icon} className="h-5 w-5" textClassName="text-base" /> : <Icon className="h-5 w-5" />}
    </span>
  );
}
