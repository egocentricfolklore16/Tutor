import React, { lazy, Suspense, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import LumoAvatar from "./LumoAvatar";
import ErrorBoundary from "./ErrorBoundary";
import { useProfile } from "../../app/ProfileContext";
import { useAITutor } from "../../app/AITutorContext";
import supabase from "../../lib/supabase";

const AITutorChat = lazy(() => import("../Study/studyEnviron/AITutorChat"));

const COURSE_TOOLS = { flashcards: "flashcards", note: "notes", resource: "resources" };
const PLANNER_ACTIONS = ["scheduled_session", "deadline", "time_block"];

const GlobalAITutorFab = ({ isStudyRoomOpen = false }) => {
  const {
    mode,
    setMode,
    isOpen,
    setIsOpen,
    handleToggle,
    hasUnread,
    isTyping,
    activeSessionId,
    conversationSessionId,
    setPanel,
    setRequestedQuizId,
  } = useAITutor();
  const location = useLocation();
  const navigate = useNavigate();
  const openButton = useRef(null);
  const wasOpen = useRef(false);

  // The button is hidden while the chat is open. When the chat closes, keyboard focus returns to it instead of the top of the page.
  useEffect(() => {
    if (wasOpen.current && !isOpen && document.activeElement === document.body) openButton.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);
  const { profile } = useProfile();

  const pathLower = location.pathname.toLowerCase();
  const isThreadPage = pathLower.includes("/chat/") && pathLower.split("/chat/")[1]?.trim().length > 0;
  if (isThreadPage) return null;

  const chatLayer = isStudyRoomOpen ? "z-[1100]" : "z-[60]";
  const close = () => setIsOpen(false);

  const handleActionExecute = async (action) => {
    // On phones the chat covers the page, so close it to show what was opened.
    if (mode === "fullpage") close();
    if (PLANNER_ACTIONS.includes(action.type)) {
      navigate("/Planner");
      return;
    }

    const quizId = action.type === "quiz" ? action.data?.quiz_id : null;
    let courseId = action.data?.session_id ?? null;
    if (quizId && courseId == null) {
      const { data } = await supabase.from("session_quizzes").select("session_id").eq("id", quizId).maybeSingle();
      courseId = data?.session_id ?? null;
    }
    courseId ??= conversationSessionId ?? activeSessionId;
    if (courseId == null) {
      navigate("/Library");
      return;
    }

    const isCurrentCourse = String(courseId) === String(activeSessionId);
    if (quizId) {
      if (isCurrentCourse) {
        setRequestedQuizId(quizId);
        setPanel("quizzes");
      } else {
        navigate(`/courses/${courseId}?quizId=${quizId}`);
      }
      return;
    }
    const tool = COURSE_TOOLS[action.type];
    if (isCurrentCourse) setPanel(tool);
    else navigate(`/courses/${courseId}?tool=${tool}`);
  };

  return (
    <>
      <div className={`${isOpen ? "hidden" : "flex"} w-full justify-end`}>
        <button
          type="button"
          onClick={handleToggle}
          ref={openButton}
          data-guide="lumo-ai-fab"
          aria-label={hasUnread ? "Open Lumo, new message" : "Open Lumo"}
          title="Open Lumo"
          className="pointer-events-auto group relative inline-flex h-12 w-12 items-center justify-center gap-2.5 rounded-full bg-slate-900 text-white shadow-lg md:h-11 md:w-auto md:rounded-xl md:px-4 transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-slate-800 dark:hover:bg-slate-700 dark:focus-visible:ring-offset-slate-900 motion-reduce:transition-none"
        >
          <div className="relative flex items-center justify-center">
            <LumoAvatar size="sm" state={isTyping ? "thinking" : "replied"} className="motion-safe:transition-transform motion-safe:duration-300 group-hover:rotate-6" />
            {hasUnread && (
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full motion-safe:animate-ping rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              </span>
            )}
          </div>
          <span className="hidden text-sm font-semibold tracking-wide md:inline">Lumo</span>
        </button>
      </div>

      {isOpen && createPortal(
        <div
          role="dialog"
          // The side panel sits next to the page, which stays usable; only full page is modal.
          aria-modal={mode === "fullpage" ? "true" : undefined}
          aria-label="Lumo AI tutor"
          className={`fixed isolate inset-0 max-w-full ${chatLayer} animate-in fade-in duration-200 motion-reduce:animate-none ${
            mode === "fullpage" ? "h-[100dvh] w-full" : "w-full min-w-0 md:left-auto md:right-0 md:top-16 md:w-[420px] md:shadow-2xl"
          }`}
        >
          <ErrorBoundary inline>
            <Suspense fallback={<div role="status" className="flex h-full items-center justify-center bg-white text-sm text-slate-500 dark:bg-[#18211f] dark:text-slate-400">Loading Lumo...</div>}>
              <AITutorChat
                mode={mode}
                setMode={setMode}
                onClose={close}
                user={{ name: profile?.full_name, avatar: profile?.user_img }}
                profile={profile}
                reducedMotion={Boolean(profile?.reduced_motion)}
                onActionExecute={handleActionExecute}
              />
            </Suspense>
          </ErrorBoundary>
        </div>,
        document.body
      )}
    </>
  );
};

export default GlobalAITutorFab;
