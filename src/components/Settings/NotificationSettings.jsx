import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, Clock, Send, Smartphone, Trash2, Loader2, HelpCircle } from "lucide-react";
import supabase from "../../lib/supabase";
import { enablePush, disablePush, isPushSupported, isIosNeedingInstall } from "../../lib/push";
import { getNotificationPreferences, persistNotificationPreferences } from "../../lib/notifications";
import { formatPushError } from "../../hooks/useNotifications";
import { describeDevice } from "../../lib/device.js";

const SECTIONS = [
  {
    title: "Study reminders",
    description: "Turning these off stops the reminder completely.",
    items: [
      { key: "session_reminders", label: "Course sessions", description: "Before a course session starts", pushOnly: true },
      { key: "planner_reminders", label: "Planner activities and deadlines", description: "At the reminder time you set in the planner" },
      { key: "flashcard_reminders", label: "Flashcards to review", description: "Once a day, in the late afternoon, if cards are due" },
      { key: "streak_alerts", label: "Streak alerts", description: "When your streak is about to end", pushOnly: true },
      { key: "inactivity_nudges", label: "Come-back nudges", description: "If you haven't studied for a while", pushOnly: true },
      { key: "weekly_summary", label: "Weekly summary", description: "Your study time, every Sunday evening" },
    ],
  },
  {
    title: "Group session reminders",
    description: "For sessions in your study groups, unless you declined.",
    items: [
      { key: "group_reminders_enabled", label: "Remind me about group sessions" },
      { key: "group_reminder_30m", label: "30 minutes before", requires: "group_reminders_enabled" },
      { key: "group_reminder_15m", label: "15 minutes before", requires: "group_reminders_enabled" },
      { key: "group_reminder_0m", label: "When it starts", requires: "group_reminders_enabled" },
    ],
  },
  {
    title: "Community and progress",
    description: "Turning these off only stops alerts on your device. They still appear in your inbox.",
    items: [
      { key: "push_messages", label: "Messages", description: "Direct and group chats", pushOnly: true },
      { key: "show_message_preview", label: "Show message text", description: "Include what the message says in the alert", requires: "push_messages", pushOnly: true },
      { key: "push_friend_requests", label: "Friend requests", pushOnly: true },
      { key: "push_friend_accepts", label: "Accepted friend requests", pushOnly: true },
      { key: "push_groups", label: "Study groups", description: "Invitations, join requests, new and live sessions", pushOnly: true },
      { key: "push_forum", label: "Help forum", description: "Answers, accepted answers and votes", pushOnly: true },
      { key: "push_tutoring", label: "Tutoring", description: "Requests and replies", pushOnly: true },
      { key: "push_activity", label: "Cheers and comments", description: "On your activity and posts", pushOnly: true },
      { key: "push_milestones", label: "Achievements", description: "Levels, badges and streak milestones", pushOnly: true },
    ],
  },
];

const TOGGLE_KEYS = SECTIONS.flatMap((section) => section.items.map((item) => item.key));
const LOCAL_KEYS = ["group_reminders_enabled", "group_reminder_30m", "group_reminder_15m", "group_reminder_0m"];
const DEFAULT_PREFS = {
  push_enabled: true,
  ...Object.fromEntries(TOGGLE_KEYS.map((key) => [key, true])),
  quiet_hours_start: "",
  quiet_hours_end: "",
};

function Toggle({ label, description, checked, onChange, disabled }) {
  return (
    <label className={`flex min-h-12 items-center justify-between gap-4 py-2 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900 dark:text-white">{label}</span>
        {description && <span className="block text-xs text-slate-600 dark:text-slate-400">{description}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} className="peer sr-only" />
      <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full ${checked ? "bg-emerald-600 dark:bg-emerald-500" : "bg-slate-300 dark:bg-slate-700"} transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 peer-focus-visible:ring-offset-2 motion-reduce:after:transition-none`} />
    </label>
  );
}

export default function NotificationSettings({ userId }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const [pushSupported, setPushSupported] = useState(true);
  const [iosInstallNeeded, setIosInstallNeeded] = useState(false);

  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const toastTimerRef = useRef(null);

  const [devices, setDevices] = useState([]);

  const showToast = (text, isError = false) => {
    clearTimeout(toastTimerRef.current);
    setToastMessage({ text, isError });
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 5000);
  };
  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  const loadNotificationData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);

    setPushSupported(isPushSupported());
    setIosInstallNeeded(isIosNeedingInstall());

    try {
      const localPrefs = getNotificationPreferences();

      // 1. Fetch preferences
      const { data: prefData, error: prefError } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (prefError) throw prefError;

      const saved = {
        ...Object.fromEntries(LOCAL_KEYS.map((key) => [key, localPrefs[key]])),
        ...Object.fromEntries(Object.entries(prefData || {}).filter(([key, value]) => key in DEFAULT_PREFS && value !== null)),
      };
      setPrefs({
        ...DEFAULT_PREFS,
        ...saved,
        quiet_hours_start: (saved.quiet_hours_start || "").slice(0, 5),
        quiet_hours_end: (saved.quiet_hours_end || "").slice(0, 5),
      });
      // The in-browser fallback reads its own copy, so keep it in step with other devices.
      persistNotificationPreferences({ ...localPrefs, ...Object.fromEntries(LOCAL_KEYS.map((key) => [key, saved[key]])) });

      // 2. Fetch registered push subscription devices
      const { data: devData } = await supabase
        .from("push_subscriptions")
        .select("id, user_agent, created_at, last_seen_at")
        .eq("user_id", userId)
        .order("last_seen_at", { ascending: false });

      setDevices(devData || []);
    } catch (err) {
      console.error("Failed to load notification settings:", err);
      setToastMessage({ text: "Your saved notification settings couldn't be loaded.", isError: true });
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadNotificationData();
  }, [loadNotificationData]);

  const handleToggleMasterPush = async (nextVal) => {
    setSaving(true);
    try {
      if (nextVal) {
        await enablePush(userId);
        showToast("Push notifications enabled!");
      } else {
        await disablePush(userId);
        showToast("Push notifications disabled.");
      }
      setPrefs((prev) => ({ ...prev, push_enabled: nextVal }));
      await loadNotificationData();
    } catch (err) {
      console.error("Error toggling push:", err);
      showToast(formatPushError(err), true);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePref = async (key, value) => {
    const previous = prefs[key];
    setPrefs((current) => ({ ...current, [key]: value }));
    // Save only what changed, so one setting can never block or overwrite the others.
    const { error } = await supabase
      .from("notification_preferences")
      .upsert({ user_id: userId, [key]: value === "" ? null : value, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) {
      console.error("Error updating preference:", error);
      setPrefs((current) => ({ ...current, [key]: previous }));
      showToast("That setting couldn't be saved. Please try again.", true);
      return;
    }
    if (LOCAL_KEYS.includes(key)) persistNotificationPreferences({ ...getNotificationPreferences(), [key]: value });
    showToast("Saved.");
  };

  const handleRemoveDevice = async (deviceId) => {
    try {
      const { error } = await supabase.from("push_subscriptions").delete().eq("id", deviceId);
      if (error) throw error;
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      showToast("Registered device removed.");
    } catch (err) {
      console.error("Error removing device:", err);
      showToast("That device couldn't be removed. Please try again.", true);
    }
  };

  const handleSendTestNotification = async () => {
    setSendingTest(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) throw new Error("Unauthenticated session");

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-test-notification`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ userId }),
        }
      );

      const resJson = await response.json();

      if (resJson.success) {
        showToast("Test notification sent! Check your phone/desktop.");
      } else {
        showToast(resJson.message || "Could not send test notification.", true);
      }
    } catch (err) {
      console.error("Error sending test notification:", err);
      showToast("The test notification couldn't be sent. Please try again.", true);
    } finally {
      setSendingTest(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toastMessage && (
        <div role={toastMessage.isError ? "alert" : "status"} className={`sticky top-20 z-10 rounded-xl p-3 text-sm font-semibold text-white shadow-sm ${toastMessage.isError ? "bg-rose-700" : "bg-emerald-700"}`}>
          {toastMessage.text}
        </div>
      )}

      {/* iOS Safari Installation Hint */}
      {iosInstallNeeded && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/20">
          <div className="flex gap-3">
            <HelpCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-bold">iOS Push Notification Setup</p>
              <p className="mt-1">
                To receive notifications on iOS, tap the Share button in Safari and select <strong>"Add to Home Screen"</strong>, then open Hyper Tutor from your Home Screen.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Master Enable Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#14171c]">
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <Bell className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <Toggle
                label="Alerts on your devices"
                description={pushSupported ? "Get notified even when Hyper Tutor is closed" : "This browser doesn't support push notifications"}
                checked={pushSupported && prefs.push_enabled && devices.length > 0}
                onChange={handleToggleMasterPush}
                disabled={saving || !pushSupported}
              />
            </div>
          </div>
        </div>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.title} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#14171c]">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{section.title}</h3>
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-400">{section.description}</p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {section.items.map((item) => (
              <Toggle
                key={item.key}
                label={item.label}
                description={item.description}
                checked={prefs[item.key]}
                onChange={(value) => handleUpdatePref(item.key, value)}
                disabled={(item.pushOnly && !prefs.push_enabled) || (item.requires && !prefs[item.requires])}
              />
            ))}
          </div>
        </section>
      ))}

      {/* Quiet Hours */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#14171c]">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="h-4 w-4 text-emerald-600" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Quiet Hours</h3>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          No alerts between these times, in your own timezone. Everything still appears in your inbox. Planner and group session reminders still come through.
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="quiet-start" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Start time</label>
            <input
              id="quiet-start"
              type="time"
              value={prefs.quiet_hours_start}
              onChange={(e) => handleUpdatePref("quiet_hours_start", e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18211f] dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="quiet-end" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">End time</label>
            <input
              id="quiet-end"
              type="time"
              value={prefs.quiet_hours_end}
              onChange={(e) => handleUpdatePref("quiet_hours_end", e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#18211f] dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Test Notification & Device List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#14171c] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Registered Devices ({devices.length})</h3>
          <button
            type="button"
            onClick={handleSendTestNotification}
            disabled={sendingTest || !prefs.push_enabled || devices.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {sendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            <span>Send Test Notification</span>
          </button>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">No active devices registered for push notifications.</p>
        ) : (
          <div className="space-y-2">
            {devices.map((dev) => (
              <div key={dev.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#18211f]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="h-4 w-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">{describeDevice(dev.user_agent)}</p>
                    {dev.last_seen_at && <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">Last active {new Date(dev.last_seen_at).toLocaleDateString()}</p>}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveDevice(dev.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  title="Remove device"
                  aria-label="Remove device"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
