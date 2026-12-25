import React, { Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  History,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Sparkles,
  WifiOff,
  X,
} from "lucide-react";
import LumoAvatar from "../../common/LumoAvatar";
import ResponsiveSheet from "../../common/ResponsiveSheet";
import { useAITutor } from "../../../app/AITutorContext";
import { MAX_MESSAGE_LENGTH } from "../../../lib/aiTutor";
import { TUTOR_MODES, getTutorMode } from "../../../lib/tutorModes";
import {
  FEATURED_PROMPTS,
  FOLLOW_UP_PROMPTS,
  LUMO_CATEGORIES,
  SESSION_PROMPTS,
  formatPromptForProfile,
  getLumoGreeting,
  getPromptsByCategory,
  hasPlaceholder,
} from "../../../lib/lumoPrompts";
import ChatMessage, { LiveAnswer } from "./ChatMessage";
import { messageProposals } from "../../../lib/scheduleProposals.js";
import "katex/dist/katex.min.css";

const ChatHistoryDrawer = lazy(() => import("./ChatHistoryDrawer"));

const SIDEBAR_KEY = "hyper-tutor:chat-history-collapsed";
const SLOW_REPLY_MS = 8000;
const HEADER_BUTTON =
  "inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 motion-reduce:transition-none";
const CHIP =
  "min-h-10 shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:text-emerald-300 motion-reduce:transition-none";

function readSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "true";
  } catch {
    return false;
  }
}

function useIsWide() {
  const [isWide, setIsWide] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = (event) => setIsWide(event.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return isWide;
}

const STEPS = {
  get_session_context: "Reading your materials",
  search_my_materials: "Searching your materials",
  get_app_overview: "Checking your schedule and progress",
  get_quiz_review: "Looking at your quiz answers",
  calculate: "Checking the maths",
  create_note: "Saving your note",
  create_flashcards: "Saving your flashcards",
  create_quiz: "Saving your quiz",
};

/** What Lumo is doing until the first words arrive, then the words themselves. */
function LiveReply({ liveAnswer, onTick }) {
  const { text, step } = useSyncExternalStore(liveAnswer.subscribe, liveAnswer.get);
  return text ? <LiveAnswer text={text} onTick={onTick} /> : <ThinkingIndicator label={STEPS[step]} />;
}

function ThinkingIndicator({ label = "Lumo is thinking" }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_REPLY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
      <LumoAvatar size="xs" state="thinking" />
      <span>{isSlow ? "Still working on it. Bigger requests can take up to a minute" : label}</span>
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span key={delay} style={{ animationDelay: `${delay}ms` }} className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
        ))}
      </span>
    </div>
  );
}

function PromptCard({ prompt, text, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(prompt.text)}
      className="flex min-h-11 flex-col rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-emerald-300 hover:bg-emerald-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/20 motion-reduce:transition-none"
    >
      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{prompt.label}</span>
      <span className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">{text.replace(/\[.*?\]/g, "___")}</span>
    </button>
  );
}

const AITutorChat = ({ mode = "popout", setMode, onClose, onActionExecute, user, profile, reducedMotion = false }) => {
  const {
    messages,
    currentMessage,
    setCurrentMessage,
    sendMessage,
    isTyping,
    liveAnswer,
    strictness,
    updateStrictness,
    activeSessionId,
    conversationId,
    conversationTitle,
    selectConversation,
    newChat,
    retryFailed,
    answerProposals,
    regenerateLast,
    loadEarlierMessages,
    hasEarlierMessages,
    isLoadingConversation,
    conversationError,
    retryConversationLoad,
    offline,
    historyRefreshVersion,
    userId,
  } = useAITutor();

  const isWide = useIsWide();
  const isFullPage = mode === "fullpage";
  const hasSidebar = isFullPage && isWide;

  const [isPromptsOpen, setIsPromptsOpen] = useState(false);
  const [isModeOpen, setIsModeOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);

  const panelRef = useRef(null);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);
  const isPinnedRef = useRef(true);

  const isHistoryVisible = hasSidebar ? !sidebarCollapsed : isHistoryOpen;
  const lastMessage = messages[messages.length - 1];
  const canRegenerate = !isTyping && !offline && lastMessage?.sender === "ai" && !lastMessage.isError && !lastMessage.isEvent
    && messages[messages.length - 2]?.sender === "user"
    // A new answer would propose the same change again, although it is already on the schedule.
    && !messageProposals(lastMessage).some((change) => change.isSaving || change.state === "confirmed");
  const isEmpty = messages.length === 0 && !isTyping && !isLoadingConversation;
  const canSend = Boolean(currentMessage.trim()) && !isTyping && !offline && !isLoadingConversation;

  const toggleHistory = () => {
    if (!hasSidebar) {
      setIsHistoryOpen((open) => !open);
      return;
    }
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, String(next));
    } catch (error) {
      console.warn("Unable to save chat history panel state:", error);
    }
  };

  // Follow new text, unless the student has scrolled up to read something.
  const followScroll = useCallback(() => {
    const element = scrollRef.current;
    if (element && isPinnedRef.current) element.scrollTop = element.scrollHeight;
  }, []);

  const handleScroll = () => {
    const element = scrollRef.current;
    if (element) isPinnedRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  };

  useEffect(() => {
    isPinnedRef.current = true;
  }, [conversationId]);

  useEffect(() => {
    if (!lastMessage && !isTyping) return;
    if (lastMessage?.sender === "user") isPinnedRef.current = true;
    followScroll();
  }, [lastMessage, isTyping, followScroll]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [currentMessage]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    // On phones, focusing the box would open the keyboard over the chat.
    const timer = setTimeout(() => {
      if (window.matchMedia("(min-width: 768px)").matches) textareaRef.current?.focus();
      else panelRef.current?.focus();
    }, 40);
    return () => {
      clearTimeout(timer);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (isPromptsOpen || isModeOpen) return; // The open sheet handles its own keys.
      if (event.key === "Escape" && !event.defaultPrevented) {
        // In the side panel the rest of the page is still in use, so only react when focus is in the chat.
        if (!isFullPage && !panelRef.current?.contains(document.activeElement)) return;
        event.preventDefault();
        if (!hasSidebar && isHistoryOpen) setIsHistoryOpen(false);
        else if (hasSidebar) setMode("popout");
        else onClose();
        return;
      }
      if (event.key !== "Tab" || !isFullPage) return;
      const focusable = panelRef.current?.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullPage, hasSidebar, isHistoryOpen, isPromptsOpen, isModeOpen, setMode, onClose]);

  const selectPrompt = useCallback((promptText) => {
    setIsPromptsOpen(false);
    const text = formatPromptForProfile(promptText, profile);
    if (!hasPlaceholder(text)) {
      sendMessage(text);
      return;
    }
    // Something needs filling in: put it in the box with the blank selected.
    setCurrentMessage(text);
    setTimeout(() => {
      const blank = /\[.*?\]/.exec(text);
      textareaRef.current?.focus();
      if (blank) textareaRef.current?.setSelectionRange(blank.index, blank.index + blank[0].length);
    }, 80);
  }, [profile, sendMessage, setCurrentMessage]);

  const showEarlier = async () => {
    setIsLoadingEarlier(true);
    const heightBefore = scrollRef.current?.scrollHeight || 0;
    isPinnedRef.current = false;
    await loadEarlierMessages();
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop += scrollRef.current.scrollHeight - heightBefore;
    });
    setIsLoadingEarlier(false);
  };

  const startNewChat = () => {
    newChat();
    setIsHistoryOpen(false);
    if (isWide) textareaRef.current?.focus();
  };

  const starterPrompts = activeSessionId ? SESSION_PROMPTS : FEATURED_PROMPTS;

  return (
    <>
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative flex h-full min-h-0 w-full max-w-full overflow-hidden border-slate-200 bg-white outline-none dark:border-slate-800 dark:bg-[#18211f] md:border-l"
      >
        <Suspense fallback={null}>
          {isHistoryVisible && (
            <ChatHistoryDrawer
              isOpen
              isInline
              isOverlay={!hasSidebar}
              onClose={toggleHistory}
              userId={userId}
              activeConversationId={conversationId}
              refreshVersion={historyRefreshVersion}
              onNewChat={startNewChat}
              onSelect={(id) => {
                setIsHistoryOpen(false);
                selectConversation(id);
              }}
            />
          )}
        </Suspense>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] dark:border-slate-800">
            <div className="flex min-w-0 items-center gap-2.5">
              <LumoAvatar size="sm" state={isTyping ? "thinking" : "replied"} className="shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base font-bold leading-5 text-slate-900 dark:text-slate-100">Lumo</h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {conversationId ? conversationTitle : "Your AI study partner"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center">
              <button type="button" title="Chat history" aria-label="Chat history" aria-expanded={isHistoryVisible} onClick={toggleHistory} className={HEADER_BUTTON}>
                <History className="h-4 w-4" />
              </button>
              <button type="button" title="New chat" aria-label="New chat" onClick={startNewChat} className={HEADER_BUTTON}>
                <MessageSquarePlus className="h-4 w-4" />
              </button>
              {isWide && (
                <button
                  type="button"
                  title={isFullPage ? "Shrink to side panel" : "Expand to full page"}
                  aria-label={isFullPage ? "Shrink to side panel" : "Expand to full page"}
                  onClick={() => setMode(isFullPage ? "popout" : "fullpage")}
                  className={HEADER_BUTTON}
                >
                  {isFullPage ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              )}
              <button type="button" title="Close Lumo" aria-label="Close Lumo" onClick={onClose} className={HEADER_BUTTON}>
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-5">
            <div className={`mx-auto w-full space-y-6 ${isFullPage ? "max-w-3xl" : ""}`}>
              {conversationError && (
                <button type="button" onClick={retryConversationLoad} className="min-h-11 w-full rounded-xl bg-rose-50 px-3 py-2 text-left text-sm text-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 dark:bg-rose-950/40 dark:text-rose-200">
                  {conversationError}
                </button>
              )}

              {isLoadingConversation && (
                <div role="status" aria-label="Loading messages" className="space-y-5">
                  <div className="ml-auto h-10 w-1/2 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
                  <div className="h-24 w-5/6 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
                  <div className="ml-auto h-10 w-2/5 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
                </div>
              )}

              {hasEarlierMessages && (
                <button
                  type="button"
                  disabled={isLoadingEarlier}
                  onClick={showEarlier}
                  className="mx-auto block min-h-10 rounded-xl px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                >
                  {isLoadingEarlier ? "Loading..." : "Show earlier messages"}
                </button>
              )}

              {isEmpty && !conversationError && (
                <div className={`mx-auto w-full max-w-xl ${isFullPage ? "pt-[8vh]" : "pt-2"}`}>
                  <LumoAvatar size="lg" state="replied" className="mx-auto" />
                  <h3 className="mt-4 text-balance text-center text-xl font-bold text-slate-900 dark:text-white">{getLumoGreeting(profile)}</h3>
                  <p className="mt-1.5 text-center text-sm text-slate-600 dark:text-slate-400">
                    {activeSessionId ? "I can read this course's notes, flashcards and files." : "Ask a question, or start with one of these."}
                  </p>
                  <div className={`mt-6 grid gap-2.5 ${isFullPage ? "sm:grid-cols-2" : ""}`}>
                    {starterPrompts.map((prompt) => (
                      <PromptCard key={prompt.id} prompt={prompt} text={formatPromptForProfile(prompt.text, profile)} onSelect={selectPrompt} />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPromptsOpen(true)}
                    className="mx-auto mt-3 block min-h-11 rounded-xl px-3 text-sm font-semibold text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-emerald-300"
                  >
                    More ideas
                  </button>
                </div>
              )}

              {messages.map((message, index) => {
                const isLast = index === messages.length - 1;
                return (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    isLast={isLast}
                    canRegenerate={isLast && canRegenerate}
                    onRetry={retryFailed}
                    onRegenerate={regenerateLast}
                    onActionExecute={onActionExecute}
                    onAnswerProposals={answerProposals}
                    onPrompt={selectPrompt}
                    onTick={followScroll}
                    user={user}
                    userId={userId}
                    conversationId={conversationId}
                    reducedMotion={reducedMotion}
                  />
                );
              })}

              {isTyping && <LiveReply liveAnswer={liveAnswer} onTick={followScroll} />}
            </div>
          </div>

          {/* Read each new answer once. The visible text types out, which would repeat it to screen readers. */}
          <div className="sr-only" aria-live="polite">
            {lastMessage?.isNew ? `Lumo: ${lastMessage.text}` : ""}
          </div>

          <div className="shrink-0 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-1">
            <div className={`mx-auto w-full ${isFullPage ? "max-w-3xl" : ""}`}>
              {offline && (
                <p role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  You&apos;re offline. You can keep writing and send it when you reconnect.
                </p>
              )}

              {lastMessage?.sender === "ai" && !lastMessage.isError && !isTyping && !offline && (
                <div className="-mx-3 mb-2 flex gap-2 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {FOLLOW_UP_PROMPTS.map((prompt) => (
                    <button key={prompt.id} type="button" onClick={() => sendMessage(prompt.text)} className={CHIP}>{prompt.label}</button>
                  ))}
                </div>
              )}

              <div className="rounded-2xl border border-slate-300 bg-white shadow-sm transition focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-900 motion-reduce:transition-none">
                <label htmlFor="lumo-input" className="sr-only">Message Lumo</label>
                <textarea
                  id="lumo-input"
                  ref={textareaRef}
                  rows={1}
                  value={currentMessage}
                  maxLength={MAX_MESSAGE_LENGTH}
                  onChange={(event) => setCurrentMessage(event.target.value)}
                  onKeyDown={(event) => {
                    // isComposing: Enter is choosing a character in a Chinese, Japanese or Korean keyboard.
                    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    if (canSend) sendMessage();
                  }}
                  placeholder={activeSessionId ? "Ask about this course" : "Ask Lumo anything"}
                  className="block max-h-40 min-h-11 w-full resize-none !border-0 !bg-transparent px-4 pb-1 pt-3 text-base leading-6 text-slate-900 outline-none placeholder:text-slate-500 dark:text-slate-100 dark:placeholder:text-slate-400 md:text-sm md:leading-6"
                />
                <div className="flex items-center gap-1 px-2 pb-2">
                  <button
                    type="button"
                    onClick={() => setIsModeOpen(true)}
                    aria-label={`Tutor mode: ${getTutorMode(strictness).shortLabel}. Change`}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-300 dark:hover:bg-slate-800 motion-reduce:transition-none"
                  >
                    {getTutorMode(strictness).shortLabel}
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPromptsOpen(true)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-300 dark:hover:bg-slate-800 motion-reduce:transition-none"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Prompts
                  </button>
                  {currentMessage.length > MAX_MESSAGE_LENGTH - 500 && (
                    <span className="ml-auto text-xs tabular-nums text-slate-500 dark:text-slate-400">{currentMessage.length} / {MAX_MESSAGE_LENGTH}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => sendMessage()}
                    disabled={!canSend}
                    aria-label="Send message"
                    title="Send message"
                    className="ml-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:focus-visible:ring-offset-slate-900 dark:disabled:bg-white/10 dark:disabled:text-slate-400 motion-reduce:transition-none"
                  >
                    <ArrowUp className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">Lumo can make mistakes. Check important info.</p>
            </div>
          </div>
        </div>
      </div>

      <ResponsiveSheet isOpen={isModeOpen} onClose={() => setIsModeOpen(false)} title="How should Lumo help?">
        <div className="space-y-2">
          {TUTOR_MODES.map((option) => {
            const isSelected = strictness === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  updateStrictness(option.value);
                  setIsModeOpen(false);
                }}
                className={`w-full rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none ${
                  isSelected
                    ? "border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-100"
                    : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/60"
                }`}
              >
                <span className="flex items-center justify-between text-sm font-bold">
                  {option.label}
                  {isSelected && <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                </span>
                <span className="mt-1 block text-sm text-slate-600 dark:text-slate-400">{option.description}</span>
              </button>
            );
          })}
        </div>
      </ResponsiveSheet>

      <ResponsiveSheet isOpen={isPromptsOpen} onClose={() => setIsPromptsOpen(false)} title="Prompt ideas" maxWidth="max-w-2xl">
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[{ id: "all", label: "All" }, ...LUMO_CATEGORIES].map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={selectedCategory === category.id}
                onClick={() => setSelectedCategory(category.id)}
                className={`min-h-10 shrink-0 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none ${
                  selectedCategory === category.id
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {getPromptsByCategory(selectedCategory).map((prompt) => (
              <PromptCard key={prompt.id} prompt={prompt} text={formatPromptForProfile(prompt.text, profile)} onSelect={selectPrompt} />
            ))}
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
};

export default AITutorChat;
