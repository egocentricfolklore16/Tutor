import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Clock,
  FileText,
  HelpCircle,
  Library,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Loader2,
  Maximize2,
  X as CloseIcon,
  Flame,
  Trophy,
} from "lucide-react";
import supabase, { getSignedInUser } from "../../../lib/supabase";
import { formatTimeSlot } from "../../../lib/plannerUtils.js";
import { useAITutor } from "../../../app/AITutorContext";
import { confirmAction } from "../../common/dialogs.js";
import { useStudySession } from "../../../hooks/useStudySession";
import { useFocusCycle } from "../../../hooks/useFocusCycle";
import { useFocusMode } from "../../../hooks/useFocusMode";
import { useFocusSound } from "../../../hooks/useFocusSound";
import { describeAway, formatClock } from "../../../lib/focusCycle.js";
import { useGamification } from "../../../features/gamification";
import Flashcards from "./Flashcards";
import { useProfile } from "../../../app/ProfileContext";
import FocusBar from "./FocusBar";
import FocusSettings from "./FocusSettings";
import NoteEditor from "./NoteEditor";
import PracticeQuestions from "./PracticeQuestions";
import ResourceAttachments from "./ResourceAttachments";
import LoadingCompanion from "../../common/LoadingCompanion";

// Lumo's panel names mapped to the tools on this page.
const PANEL_TOOLS = { quizzes: "quizzicle", flashcards: "flashcards", notes: "notes", resources: "resources" };

const openToolKey = (studyId) => `hyper-tutor-open-tool:${studyId}`;
const readOpenTool = (studyId) => {
  try {
    const saved = sessionStorage.getItem(openToolKey(studyId));
    return Object.values(PANEL_TOOLS).includes(saved) ? saved : "pomodoro";
  } catch {
    return "pomodoro";
  }
};

const StudyEnvironment = ({ session: incomingSession, user: _incomingUser }) => {
  const {
    mode: tutorMode,
    sendTutorEvent,
    setActiveSessionId,
    setFocusMode: setContextFocusMode,
    setPomodoroState,
    setMinutesRemaining,
    setPanel,
    panel,
    requestedQuizId,
    setRequestedQuizId,
    setQuizInProgress,
  } = useAITutor();

  const { streak } = useGamification();
  const { currentStreak } = streak;

  const { Studyid } = useParams();
  const [activeTool, setActiveTool] = useState(() => readOpenTool(Studyid));
  const [session, setSession] = useState(incomingSession || null);
  const [isLoading, setIsLoading] = useState(!incomingSession);
  const [error, setError] = useState("");
  const [_profile, setProfile] = useState(null);
  // Known without asking the server, so that a dropped connection doesn't stop work from being saved.
  const { userId } = useProfile();
  const [timeline, setTimeline] = useState([]);

  const [completionResult, setCompletionResult] = useState(null);

  const handleTimelineEvent = (eventItem) => {
    if (!eventItem) return;
    setTimeline((prev) => [...prev, eventItem]);
  };

  const [searchParams, setSearchParams] = useSearchParams();

  // Reloading the page brings back the tool that was open in this course.
  useEffect(() => {
    try {
      sessionStorage.setItem(openToolKey(Studyid), activeTool);
    } catch {
      // Storage is blocked; the page opens on the timer instead.
    }
  }, [Studyid, activeTool]);
  const navigate = useNavigate();

  const toTitleCase = (value) =>
    String(value || "")
      .toLowerCase()
      .replace(/\b\w/g, (character) => character.toUpperCase());

  useEffect(() => {
    if (incomingSession || !Studyid) return;

    const fetchSession = async () => {
      setIsLoading(true);
      const { data, error: fetchError } = await supabase
        .from("Study")
        .select("*")
        .eq("id", Studyid)
        .single();

      if (fetchError) {
        setError("Unable to load this course.");
        console.error("Supabase session fetch error:", fetchError);
      } else {
        setSession(data);
      }
      setIsLoading(false);
    };

    fetchSession();
  }, [Studyid, incomingSession]);

  useEffect(() => {
    const fetchProfile = async () => {
      const {
        data: { user: authUser },
      } = await getSignedInUser();

      if (!authUser) return;

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("user_id", authUser.id)
        .single();

      if (profileError) {
        console.error("Supabase profile fetch error:", profileError);
      }

      setProfile({
        name: data?.full_name || authUser.user_metadata?.full_name || authUser.user_metadata?.userName || "User",
        email: authUser.email || "",
        avatar: authUser.user_metadata?.avatar_url || "",
      });
    };

    fetchProfile();
  }, []);

  const {
    timeLeft,
    setTimeLeft,
    elapsedSeconds,
    isStudying,
    isGoalReached,
    setIsGoalReached,
    isCompleting,
    completionError,
    pauseError,
    awayMs,
    clearAway,
    isCompleted,
    durationSeconds,
    pause,
    resume,
    finishSession,
  } = useStudySession({
    session,
    userId,
    sendTutorEvent,
  });

  const { settings: sound, change: changeSound, ring } = useFocusSound(isStudying && !isCompleted);
  const focus = useFocusMode({ studyId: Studyid, isStudying });
  const { exit: exitFocus } = focus;
  const cycle = useFocusCycle({ studyId: Studyid, elapsedSeconds, timeLeft, isStudying, pause, resume, onPhaseEnd: ring });
  const hasBreaks = Boolean(cycle.cycle.work);

  const ringRef = useRef(ring);
  ringRef.current = ring;
  useEffect(() => {
    if (isGoalReached) ringRef.current();
  }, [isGoalReached]);

  useEffect(() => {
    if (isCompleted) exitFocus();
  }, [isCompleted, exitFocus]);

  useEffect(() => {
    setMinutesRemaining(Math.max(0, Math.floor(timeLeft / 60)));
  }, [timeLeft, setMinutesRemaining]);

  useEffect(() => {
    setContextFocusMode("Deep work");
    setPomodoroState(cycle.phase === "break" ? "break" : isStudying ? "focus" : "idle");
  }, [isStudying, cycle.phase, setContextFocusMode, setPomodoroState]);

  useEffect(() => {
    if (session?.id) setActiveSessionId(session.id);
  }, [session?.id, setActiveSessionId]);

  // Leaving the course: Lumo must stop treating it as the current one.
  useEffect(() => () => {
    setActiveSessionId(null);
    setPomodoroState("idle");
    setQuizInProgress(null);
    setPanel("none");
  }, [setActiveSessionId, setPomodoroState, setQuizInProgress, setPanel]);

  useEffect(() => {
    const mappedPanel = activeTool === "quizzicle" ? "quizzes" : activeTool;
    setPanel(mappedPanel);
  }, [activeTool, setPanel]);

  useEffect(() => {
    if (PANEL_TOOLS[panel]) setActiveTool(PANEL_TOOLS[panel]);
  }, [panel]);

  useEffect(() => {
    const requestedTool = searchParams.get("tool");
    if (searchParams.get("quizId")) {
      setActiveTool("quizzicle");
    } else if (PANEL_TOOLS[requestedTool]) {
      setActiveTool(PANEL_TOOLS[requestedTool]);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("tool");
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const requestedQuizIdFromRoute = searchParams.get("quizId");
  const handleQuizOpened = useCallback(() => {
    setRequestedQuizId(null);
    if (requestedQuizIdFromRoute) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("quizId");
      setSearchParams(nextParams, { replace: true });
    }
  }, [requestedQuizIdFromRoute, searchParams, setRequestedQuizId, setSearchParams]);

  const handleExplicitFinish = async () => {
    const { data } = (await finishSession(timeline)) || {};
    if (data) setCompletionResult(data);
  };

  const handleLeaveSession = async () => {
    const { error } = await pause();
    if (error && !(await confirmAction({
      title: "Leave without saving?",
      message: "We couldn't save your place. If you leave now, the time from this sitting may be lost.",
      confirmLabel: "Leave anyway",
    }))) return;
    navigate("/courses");
  };

  const duration = session?.Duration || session?.hours || 0;

  if (isLoading) {
    return <LoadingCompanion message="Loading your study environment..." />;
  }

  if (error || !session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center dark:bg-[#18211f]">
        <p className="mb-4 text-sm leading-6 text-rose-600 dark:text-rose-400">{error || "Course not found."}</p>
        <button
          type="button"
          onClick={() => navigate("/courses")}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sessions
        </button>
      </div>
    );
  }

  if (isCompleted) {
    const elapsedMinutes = Number(completionResult?.duration_minutes) || Math.round((durationSeconds - timeLeft) / 60) || Math.round((session?.elapsed_seconds || 0) / 60) || 1;
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-8 text-center text-slate-900 dark:bg-[#18211f] dark:text-slate-100">
        <div className="flex w-full max-w-xl flex-col items-center">
          <img src="/owl/logo8-removebg-preview.webp" alt="Lumo celebrating session completion" className="h-48 w-48 object-contain sm:h-64 sm:w-64" />
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">Session complete</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">Great work staying focused!</h1>
          {focus.goal && <p className="mt-2 max-w-full break-words text-sm leading-6 text-slate-600 dark:text-slate-300">Your goal was: {focus.goal}</p>}

          <div className="mt-6 grid w-full max-w-md grid-cols-3 gap-2 sm:gap-3">
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/80">
              <Clock className="mx-auto h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Time Studied</p>
              <p className="mt-1 text-base font-bold">{elapsedMinutes} min</p>
            </div>
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/80">
              <Trophy className="mx-auto h-5 w-5 text-amber-500" />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">XP Gained</p>
              <p className="mt-1 text-base font-bold">+{Number(completionResult?.xp_earned) || 0} XP</p>
            </div>
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/80">
              <Flame className="mx-auto h-5 w-5 text-orange-500" />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Streak</p>
              <p className="mt-1 text-base font-bold">{completionResult?.current_streak ?? currentStreak} {(completionResult?.current_streak ?? currentStreak) === 1 ? "day" : "days"}</p>
            </div>
          </div>


          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={() => navigate("/courses")} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400 motion-reduce:transition-none">Back to Courses</button>
            <button type="button" onClick={() => navigate("/Dashboard")} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 motion-reduce:transition-none">Dashboard</button>
          </div>
        </div>
      </main>
    );
  }

  const subject = toTitleCase(session.Subject || session.subject || "Untitled subject");
  const topic = toTitleCase(session.Topic || session.topic || "No topic provided");
  const rawDate = session.Date || session.date;
  const date = rawDate
    ? new Date(`${String(rawDate).slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    : "Date not set";
  const start = formatTimeSlot(session.Start || session.time) || "Time not set";

  const isBreak = cycle.phase !== "work";
  const clockSeconds = hasBreaks ? cycle.secondsLeft : timeLeft;
  const clockTotal = hasBreaks ? cycle.phaseSeconds : durationSeconds || 3600;
  const progressPercent = Math.min(100, Math.max(0, (clockSeconds / clockTotal) * 100));
  const clock = formatClock(clockSeconds);
  const clockLabel = cycle.phase === "break" ? "Break" : cycle.phase === "ready" ? "Break is over" : hasBreaks ? `Round ${cycle.round}` : "Remaining";
  const mainLabel = cycle.phase === "break" ? "Skip break" : cycle.phase === "ready" ? `Start round ${cycle.round + 1}` : isStudying ? "Pause" : "Resume";
  const handleMain = isBreak ? cycle.nextRound : isStudying ? pause : resume;
  const statusText = cycle.phase === "break"
    ? "Rest your eyes and move around. Your study clock is stopped."
    : cycle.phase === "ready" ? "Ready when you are." : isStudying ? "Session in progress" : "Session paused";
  const away = describeAway(awayMs);
  const isFocus = focus.active;

  const toolItems = [
    { id: "notes", label: "Notes", icon: FileText },
    { id: "pomodoro", label: "Timer", icon: Clock },
    { id: "flashcards", label: "Flashcards", icon: Library },
    { id: "quizzicle", label: "Quizicle", icon: HelpCircle },
    { id: "resources", label: "Resources", icon: BookOpen },
  ];

  const renderTool = () => {
    if (activeTool === "notes") {
      return <NoteEditor studyId={Studyid || session.id} userId={userId} topic={topic} onTimelineEvent={handleTimelineEvent} />;
    }
    if (activeTool === "flashcards") {
      return <Flashcards studyId={Studyid || session.id} userId={userId} onTimelineEvent={handleTimelineEvent} />;
    }
    if (activeTool === "quizzicle") {
      return <PracticeQuestions studyId={Studyid || session.id} userId={userId} topic={topic} onTimelineEvent={handleTimelineEvent} requestedQuizId={requestedQuizId || requestedQuizIdFromRoute} onQuizOpened={handleQuizOpened} />;
    }
    if (activeTool === "resources") {
      return <ResourceAttachments studyId={Studyid || session.id} userId={userId} onTimelineEvent={handleTimelineEvent} />;
    }

    return <FocusSettings cycleId={cycle.cycle.id} onCycleChange={cycle.chooseCycle} sound={sound} onSoundChange={changeSound} />;
  };

  const renderClock = () => (
    <div className="flex flex-col items-center">
        <div className="relative my-2 aspect-square w-[min(16rem,70vw)] sm:w-72">
          <svg className="absolute inset-0 h-full w-full -rotate-90 transform" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" stroke="currentColor" strokeWidth="8" className="text-slate-200 dark:text-slate-800" fill="transparent" />
            <circle
              cx="50"
              cy="50"
              r="42"
              stroke="currentColor"
              strokeWidth="8"
              strokeDasharray={264}
              strokeDashoffset={264 - (264 * progressPercent) / 100}
              strokeLinecap="round"
              className={`transition-all duration-500 motion-reduce:transition-none ${isBreak ? "text-amber-500" : "text-emerald-500"}`}
              fill="transparent"
            />
          </svg>
          <div role="timer" aria-live="off" className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-4xl font-black tabular-nums tracking-tight text-slate-900 dark:text-slate-50 sm:text-5xl">
              {clock}
            </span>
            <span className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">
              {clockLabel}
            </span>
          </div>
        </div>
        <p role="status" className="text-sm leading-6 text-slate-600 dark:text-slate-300">
          {statusText}
        </p>
        <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleMain}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400"
          >
            {isStudying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {mainLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimeLeft(durationSeconds);
              cycle.restart();
              resume();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
          <button
            type="button"
            onClick={handleExplicitFinish}
            disabled={isCompleting}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-400"
          >
            {isCompleting ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Finish session
          </button>
        </div>
    </div>
  );

  // Shown in both views, so that nothing important is missed in focus mode.
  const renderNotices = () => (
    <>
      {isFocus && isBreak && activeTool !== "pomodoro" && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 dark:bg-amber-950/40">
          <p className="text-sm leading-6 text-amber-900 dark:text-amber-200">
            <strong className="block">{cycle.phase === "break" ? "Time for a break" : "Break is over"}</strong>
            {statusText}
          </p>
          <button type="button" onClick={handleMain} className="min-h-11 rounded-xl border border-amber-700 px-4 text-sm font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-amber-400 dark:text-amber-200 dark:hover:bg-amber-900">
            {mainLabel}
          </button>
        </div>
      )}
      {away && (
        <div role="status" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 dark:bg-amber-950/40">
          <span className="text-sm leading-6 text-amber-900 dark:text-amber-200">Welcome back. Your clock waited while you were away for {away}.</span>
          <button type="button" aria-label="Dismiss" onClick={clearAway} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-amber-800 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-amber-300 dark:hover:bg-amber-900">
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="flex flex-col items-center">
        {pauseError && (
          <div role="alert" className="mt-4 flex max-w-md flex-wrap items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {pauseError}
            <button type="button" onClick={pause} className="min-h-11 rounded-xl px-3 font-bold underline">Save again</button>
          </div>
        )}
        {completionError && (
          <p role="alert" className="mt-4 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {completionError}
          </p>
        )}
      </div>
      {isGoalReached && (
        <div role="status" className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Goal reached</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">Target study time reached. Continue for 30 minutes or finish this session.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { setIsGoalReached(false); setTimeLeft(1800); resume(); }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Study 30m more
              </button>
              <button
                type="button"
                onClick={handleExplicitFinish}
                disabled={isCompleting}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-400"
              >
                {isCompleting ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Finish now
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );

  const renderTimer = () => (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Focus session</p>
          <h1 className="mt-1 break-words text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">{subject}</h1>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{topic}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleLeaveSession}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> Leave (Pause)
          </button>
          <button
            type="button"
            onClick={focus.enter}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" /> Focus mode
          </button>
        </div>
      </div>

      <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">{renderClock()}</div>
      {renderNotices()}

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-sm dark:border-slate-800 sm:grid-cols-4">
        <div><dt className="text-slate-500 dark:text-slate-400">Date</dt><dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{date}</dd></div>
        <div><dt className="text-slate-500 dark:text-slate-400">Starts</dt><dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{start}</dd></div>
        <div><dt className="text-slate-500 dark:text-slate-400">Duration</dt><dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{Number(duration) < 1 ? `${Math.round(Number(duration) * 60)} min` : `${duration} ${Number(duration) === 1 ? "hour" : "hours"}`}</dd></div>
        <div><dt className="text-slate-500 dark:text-slate-400">Breaks</dt><dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{cycle.cycle.label}</dd></div>
      </dl>
    </section>
  );

  const renderFocus = () => (
    <section aria-label="Focus" className="mx-auto w-full max-w-2xl">
      {activeTool === "pomodoro" && (
        <>
          <label className="mx-auto mb-4 block max-w-md text-center text-sm font-semibold text-slate-700 dark:text-slate-200">
            What do you want to finish?
            <input
              value={focus.goal}
              onChange={(event) => focus.setGoal(event.target.value)}
              maxLength={120}
              placeholder="E.g. Learn the stages of mitosis"
              className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-center text-base font-normal text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
            />
          </label>
          {renderClock()}
        </>
      )}
      {renderNotices()}
    </section>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#18211f] dark:text-slate-100">
      {isFocus && (
        <FocusBar
          topic={topic}
          goal={focus.goal.trim()}
          clock={clock}
          isBreak={isBreak}
          showClock={isBreak || activeTool !== "pomodoro"}
          percent={progressPercent}
          isStudying={isStudying}
          mainLabel={mainLabel}
          onMain={handleMain}
          isFullscreen={focus.isFullscreen}
          onToggleFullscreen={focus.toggleFullscreen}
          onExit={focus.exit}
        />
      )}
      {/* The tools keep their place in both views, so switching never loses unsaved work. */}
      <main className={`min-w-0 px-3 py-4 sm:px-6 md:px-6 xl:px-8 ${isFocus ? "pb-24" : ""} ${isFocus && !["closed", "fullpage"].includes(tutorMode) ? "md:mr-[420px]" : ""}`}>
        <div className={`mx-auto flex w-full flex-col gap-4 ${isFocus ? "max-w-5xl" : "max-w-7xl"}`}>
          {isFocus ? renderFocus() : renderTimer()}

          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 sm:p-6" aria-labelledby="study-tools-title">
            <h2 id="study-tools-title" className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">Study tools</h2>
            <div role="tablist" aria-label="Study tools" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {toolItems.map((item, index) => {
                const isActive = activeTool === item.id;
                const handleTabKeyDown = (event) => {
                  let nextIndex = index;
                  if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % toolItems.length;
                  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + toolItems.length) % toolItems.length;
                  else if (event.key === "Home") nextIndex = 0;
                  else if (event.key === "End") nextIndex = toolItems.length - 1;
                  else return;
                  event.preventDefault();
                  setActiveTool(toolItems[nextIndex].id);
                  document.getElementById(`study-tool-tab-${toolItems[nextIndex].id}`)?.focus();
                };
                return (
                  <button
                    key={item.id}
                    id={`study-tool-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="study-tool-panel"
                    tabIndex={isActive ? 0 : -1}
                    onKeyDown={handleTabKeyDown}
                    onClick={() => setActiveTool(item.id)}
                    className={`inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none ${
                      isActive
                        ? "bg-emerald-600 text-white dark:bg-emerald-500"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div id="study-tool-panel" role="tabpanel" aria-labelledby={`study-tool-tab-${activeTool}`} className="mt-4 min-w-0">
              {renderTool()}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

export default StudyEnvironment;
