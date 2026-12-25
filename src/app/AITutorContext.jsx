import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "react-router-dom";
import invokeAiTutor, { normalizeActions } from "../lib/aiTutor";
import { confirmChange, saveProposalStates, withProposals } from "../lib/scheduleProposals.js";
import { createLiveAnswer } from "../lib/liveAnswer";
import supabase from "../lib/supabase";
import { DEFAULT_TUTOR_MODE, getTutorMode } from "../lib/tutorModes";
import { useMediaQuery } from "../hooks/useMediaQuery.js";

const AITutorContext = createContext(null);
const PAGE_SIZE = 50;
const LAST_CHAT_PREFIX = "hyper-tutor:last-ai-conversation";

// The last chat is remembered separately for each course, so reopening Lumo picks up where you left off.
const lastChatKey = (userId, scope) => `${LAST_CHAT_PREFIX}:${userId}:${scope}`;
const newId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

function toChatMessage(row) {
  return {
    id: row.id,
    sender: row.role === "user" ? "user" : "ai",
    text: row.content,
    actions: normalizeActions(row.actions),
    isEvent: row.is_event,
    createdAt: row.created_at,
  };
}

function mapPathToScreen(pathname) {
  if (!pathname || pathname === "/" || pathname.startsWith("/Dashboard")) return "dashboard";
  if (pathname.startsWith("/courses")) return "study_session";
  if (pathname.startsWith("/Planner")) return "calendar";
  if (pathname.startsWith("/Library")) return "library";
  if (pathname.startsWith("/Progress")) return "progress";
  if (pathname.startsWith("/Community")) return "community";
  if (pathname.startsWith("/FAQ")) return "faq";
  if (pathname.startsWith("/Settings")) return "settings";
  if (pathname.startsWith("/onboarding")) return "onboarding";
  return "dashboard";
}

export function AITutorProvider({ children, session }) {
  const location = useLocation();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [mode, setModeState] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("lumo") === "full"
      ? "fullpage"
      : "closed"
  );
  const previousDesktopModeRef = useRef("popout");
  const [hasUnread, setHasUnread] = useState(false);
  const isOpen = mode !== "closed";
  const [messages, setMessages] = useState([]);
  const [currentMessage, setCurrentMessage] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [conversationTitle, setConversationTitle] = useState("New chat");
  const [conversationSessionId, setConversationSessionId] = useState(null);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const [hasEarlierMessages, setHasEarlierMessages] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);
  const [historyRefreshVersion, setHistoryRefreshVersion] = useState(0);

  const [strictness, setStrictness] = useState(DEFAULT_TUTOR_MODE);
  const [strictnessSaveStatus, setStrictnessSaveStatus] = useState("idle");
  const [strictnessError, setStrictnessError] = useState("");
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [focusMode, setFocusMode] = useState("Deep work");
  const [pomodoroState, setPomodoroState] = useState("idle");
  const [minutesRemaining, setMinutesRemaining] = useState(0);
  const [panel, setPanel] = useState("none");
  const [quizInProgress, setQuizInProgress] = useState(null);
  const [requestedQuizId, setRequestedQuizId] = useState(null);

  const user = session?.user || null;
  const userId = user?.id || null;
  const scope = activeSessionId ? String(activeSessionId) : "all";

  const lastEventTimeRef = useRef(0);
  const eventCountRef = useRef(0);
  const conversationIdRef = useRef(null);
  const messagesRef = useRef(messages);
  // Proposals being saved, so that a double tap saves nothing twice.
  const savingProposalsRef = useRef(new Set());
  const proposalQueueRef = useRef(Promise.resolve());
  const [liveAnswer] = useState(createLiveAnswer);
  // Goes up whenever the visible chat changes, so a late reply never lands in the wrong chat.
  const chatVersionRef = useRef(0);
  const isSendingRef = useRef(false);
  const chatScopeRef = useRef(null);
  const previousUserIdRef = useRef(null);
  const latestRef = useRef({});
  messagesRef.current = messages;

  const setMode = useCallback((newModeOrFn) => {
    setModeState((previous) => {
      const next = typeof newModeOrFn === "function" ? newModeOrFn(previous) : newModeOrFn;
      if (next !== "closed" && isDesktop) previousDesktopModeRef.current = next;
      return next;
    });
  }, [isDesktop]);

  const setIsOpen = useCallback((valueOrFn) => {
    setMode((previous) => {
      const nextOpen = typeof valueOrFn === "function" ? valueOrFn(previous !== "closed") : valueOrFn;
      if (!nextOpen) return "closed";
      if (previous !== "closed") return previous;
      return isDesktop ? (previousDesktopModeRef.current || "popout") : "fullpage";
    });
  }, [isDesktop, setMode]);

  const handleToggle = useCallback(() => setIsOpen((open) => !open), [setIsOpen]);

  useEffect(() => {
    if (isOpen) setHasUnread(false);
  }, [isOpen]);

  useEffect(() => {
    const updateOnline = () => setOffline(!navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    eventCountRef.current = 0;
  }, [activeSessionId]);

  const showConversation = useCallback((id, title = "New chat", sessionId = null) => {
    conversationIdRef.current = id;
    setConversationId(id);
    setConversationTitle(title || "New chat");
    setConversationSessionId(sessionId);
  }, []);

  const resetChat = useCallback(() => {
    chatVersionRef.current += 1;
    isSendingRef.current = false;
    setIsTyping(false);
    liveAnswer.clear();
    showConversation(null);
    setMessages([]);
    setHasEarlierMessages(false);
    setIsLoadingConversation(false);
    setConversationError("");
  }, [showConversation, liveAnswer]);

  useEffect(() => {
    // Signed out, or a different account signed in: nothing from the last student may stay behind.
    if (previousUserIdRef.current && previousUserIdRef.current !== userId) {
      localStorage.removeItem("hyper-tutor:chat-history-collapsed");
      Object.keys(localStorage)
        .filter((key) => key.startsWith(LAST_CHAT_PREFIX) || key.startsWith("hyper-tutor:onboarding:"))
        .forEach((key) => localStorage.removeItem(key));
      chatScopeRef.current = null;
      resetChat();
      setCurrentMessage("");
      setHasUnread(false);
      setStrictness(DEFAULT_TUTOR_MODE);
    }
    previousUserIdRef.current = userId;
    if (!userId) return undefined;

    let isMounted = true;
    supabase.from("user_preferences").select("socratic_strictness").eq("user_id", userId).maybeSingle()
      .then(({ data }) => {
        if (isMounted && data?.socratic_strictness) setStrictness(data.socratic_strictness);
      });
    return () => { isMounted = false; };
  }, [userId, resetChat]);

  const updateStrictness = useCallback(async (newValue) => {
    if (!newValue || newValue === strictness || !userId) return;
    const previous = strictness;
    setStrictness(newValue);
    setStrictnessSaveStatus("saving");
    setStrictnessError("");
    const [{ error }] = await Promise.all([
      supabase.rpc("set_socratic_strictness", { p_strictness: newValue }),
      // Tutor servers from before December 2026 read the mode from the profile instead.
      supabase.from("profiles").update({ socratic_strictness: getTutorMode(newValue).label }).eq("user_id", userId),
    ]);
    if (error) {
      setStrictness(previous);
      setStrictnessSaveStatus("error");
      setStrictnessError("Couldn't save your tutor mode. Please try again.");
    } else {
      setStrictnessSaveStatus("saved");
      setTimeout(() => setStrictnessSaveStatus("idle"), 2000);
    }
  }, [strictness, userId]);

  const getTutorClientState = useCallback(() => {
    const state = { screen: mapPathToScreen(location.pathname), panel: panel || "none", can_confirm: true };
    // Timer details only mean something inside a course. Sending "0 minutes left" from the
    // dashboard made Lumo wrap up conversations that had only just started.
    if (activeSessionId) {
      state.focus_mode = focusMode || "Deep work";
      state.pomodoro_state = pomodoroState || "idle";
      if (typeof minutesRemaining === "number") state.minutes_remaining = Math.max(0, Math.floor(minutesRemaining));
    }
    if (quizInProgress?.quiz_id) {
      state.quiz_in_progress = {
        quiz_id: String(quizInProgress.quiz_id),
        title: quizInProgress.title || "Quiz",
        question_number: Number(quizInProgress.question_number || 1),
        total: Number(quizInProgress.total || 1),
      };
    }
    return state;
  }, [location.pathname, activeSessionId, focusMode, pomodoroState, minutesRemaining, panel, quizInProgress]);

  // Lets the callbacks below stay stable while always reading current values.
  latestRef.current = { userId, offline, isOpen, activeSessionId, focusMode, scope, currentMessage, getTutorClientState };

  const fetchPage = useCallback((id, before = null) => {
    let query = supabase.from("ai_messages").select("*").eq("conversation_id", id);
    if (before) query = query.lt("created_at", before);
    return query.order("created_at", { ascending: false }).limit(PAGE_SIZE);
  }, []);

  const loadConversation = useCallback(async (id) => {
    const { userId: uid, scope: currentScope } = latestRef.current;
    if (!id || !uid) return;
    resetChat();
    const version = chatVersionRef.current;
    showConversation(id, "Loading chat");
    setIsLoadingConversation(true);

    const [conversation, page] = await Promise.all([
      supabase.from("ai_conversations").select("id, title, session_id").eq("id", id).maybeSingle(),
      fetchPage(id),
    ]);
    if (version !== chatVersionRef.current) return;
    setIsLoadingConversation(false);

    if (conversation.error || page.error) {
      setConversationTitle("New chat");
      setConversationError("Couldn't load this chat. Tap to try again.");
      return;
    }
    if (!conversation.data) {
      localStorage.removeItem(lastChatKey(uid, currentScope));
      resetChat();
      return;
    }
    showConversation(id, conversation.data.title, conversation.data.session_id);
    setMessages((page.data || []).map(toChatMessage).reverse());
    setHasEarlierMessages(page.data?.length === PAGE_SIZE);
    chatScopeRef.current = currentScope;
    localStorage.setItem(lastChatKey(uid, currentScope), id);
  }, [fetchPage, resetChat, showConversation]);

  const loadEarlierMessages = useCallback(async () => {
    const id = conversationIdRef.current;
    const oldest = messagesRef.current.find((message) => message.createdAt);
    if (!id || !oldest) return;
    const version = chatVersionRef.current;
    const { data, error } = await fetchPage(id, oldest.createdAt);
    if (version !== chatVersionRef.current) return;
    if (error) {
      setConversationError("Couldn't load earlier messages. Tap to reload this chat.");
      return;
    }
    setHasEarlierMessages(data.length === PAGE_SIZE);
    setMessages((previous) => [...data.map(toChatMessage).reverse(), ...previous]);
  }, [fetchPage]);

  /** Asks Lumo and adds the reply, or an error the student can retry, to the visible chat. */
  const askLumo = useCallback(async (text, { event = null, sessionId = null } = {}) => {
    const { getTutorClientState: getState, activeSessionId: currentSession, scope: currentScope, userId: uid } = latestRef.current;
    const version = chatVersionRef.current;
    isSendingRef.current = true;
    setIsTyping(true);

    const state = getState();
    if (event) state.event = event;
    let result;
    let wasShownLive = false;
    liveAnswer.clear();
    try {
      result = await invokeAiTutor({
        studentMessage: text,
        conversationId: conversationIdRef.current,
        sessionId: currentSession || sessionId,
        clientState: state,
        onProgress: (change) => {
          if (version !== chatVersionRef.current) return;
          if (change.text !== undefined) wasShownLive = Boolean(change.text);
          liveAnswer.update(change);
        },
      });
    } catch (error) {
      console.error("Lumo request failed:", error);
      result = { error: { status: null, message: "Couldn't reach Lumo. Check your connection and try again." } };
    }
    setHistoryRefreshVersion((value) => value + 1);

    // The student moved to another chat while waiting. The server saved the reply in its own chat.
    if (version !== chatVersionRef.current) return;
    isSendingRef.current = false;
    setIsTyping(false);
    liveAnswer.clear();

    if (result.error) {
      if (event) return;
      if (result.error.status === 404) showConversation(null);
      setMessages((previous) => [...previous, {
        id: newId("error"), sender: "ai", text: result.error.message, actions: [], isError: true, retryText: text,
      }]);
      return;
    }

    if (result.conversationId) {
      if (conversationIdRef.current !== result.conversationId) {
        showConversation(result.conversationId, result.title, currentSession || null);
      } else if (result.title) {
        setConversationTitle(result.title);
      }
      localStorage.setItem(lastChatKey(uid, currentScope), result.conversationId);
    }
    chatScopeRef.current = currentScope;
    setMessages((previous) => [...previous, {
      id: newId("ai"),
      sender: "ai",
      text: result.reply,
      actions: result.actions,
      isEvent: Boolean(event),
      eventType: event?.type,
      isNew: true,
      wasShownLive,
    }]);
    if (!latestRef.current.isOpen) setHasUnread(true);
  }, [showConversation, liveAnswer]);

  const sendMessage = useCallback(async (customText = null) => {
    const { userId: uid, offline: isOffline, currentMessage: draft } = latestRef.current;
    const text = (customText ?? draft).trim();
    if (!text || isSendingRef.current || !uid || isOffline) return;
    if (customText === null) setCurrentMessage("");
    setMessages((previous) => [
      ...previous.filter((message) => !message.isError),
      { id: newId("user"), sender: "user", text },
    ]);
    await askLumo(text);
  }, [askLumo]);

  const retryFailed = useCallback(async (message) => {
    if (!message?.retryText || isSendingRef.current || latestRef.current.offline) return;
    setMessages((previous) => previous.filter((item) => item.id !== message.id));
    await askLumo(message.retryText);
  }, [askLumo]);

  /** Confirms, declines or reopens schedule changes that Lumo proposed. Only confirming changes the schedule. */
  const answerProposals = useCallback(async (changes, state) => {
    const { userId: uid } = latestRef.current;
    const id = conversationIdRef.current;
    const saving = savingProposalsRef.current;
    const picked = changes.filter((change) => !saving.has(change.id));
    if (!uid || !picked.length) return;
    const show = (updates) => setMessages((previous) => withProposals(previous, updates));
    const answered = {};

    if (state === "confirmed") {
      picked.forEach((change) => saving.add(change.id));
      show(Object.fromEntries(picked.map((change) => [change.id, { isSaving: true, problem: null }])));
      for (const change of picked) {
        const problem = await confirmChange(change, uid);
        if (!problem) answered[change.id] = state;
        show({ [change.id]: { isSaving: false, problem, state: problem ? "waiting" : state } });
        saving.delete(change.id);
      }
    } else {
      picked.forEach((change) => { answered[change.id] = state; });
      show(Object.fromEntries(picked.map((change) => [change.id, { state, problem: null }])));
    }
    // One at a time: each save rewrites the message's whole list of actions.
    proposalQueueRef.current = proposalQueueRef.current
      .then(() => saveProposalStates(id, answered))
      .catch((error) => console.error("Could not save the answer in the chat:", error));
    await proposalQueueRef.current;
  }, []);

  /** Replaces the latest answer: removes the last question and answer, then asks again. */
  const regenerateLast = useCallback(async () => {
    const id = conversationIdRef.current;
    if (!id || isSendingRef.current || latestRef.current.offline) return;
    const current = messagesRef.current;
    const answer = current[current.length - 1];
    const question = current[current.length - 2];
    if (answer?.sender !== "ai" || question?.sender !== "user") return;

    const version = chatVersionRef.current;
    isSendingRef.current = true;
    setIsTyping(true);
    const { data: rows, error } = await supabase
      .from("ai_messages").select("id, role").eq("conversation_id", id)
      .order("created_at", { ascending: false }).limit(2);
    const isLastTurn = rows?.length === 2 && rows[0].role === "assistant" && rows[1].role === "user";
    const { error: deleteError } = !error && isLastTurn
      ? await supabase.from("ai_messages").delete().in("id", rows.map((row) => row.id))
      : { error: error || new Error("The last turn is not saved yet.") };
    if (version !== chatVersionRef.current) return;
    if (deleteError) {
      console.error("Could not replace the last answer:", deleteError);
      isSendingRef.current = false;
      setIsTyping(false);
      setConversationError("Couldn't replace that answer. Tap to reload this chat.");
      return;
    }
    setMessages((previous) => previous.filter((message) => message.id !== answer.id));
    await askLumo(question.text);
  }, [askLumo]);

  const newChat = useCallback(() => {
    const { userId: uid, scope: currentScope } = latestRef.current;
    resetChat();
    chatScopeRef.current = currentScope;
    if (uid) localStorage.removeItem(lastChatKey(uid, currentScope));
  }, [resetChat]);

  // On open, keep the current chat, or pick up the last one from this course.
  useEffect(() => {
    if (!isOpen || !userId) return;
    const { scope: currentScope } = latestRef.current;
    if (chatScopeRef.current === currentScope || isSendingRef.current) return;
    chatScopeRef.current = currentScope;
    const lastId = localStorage.getItem(lastChatKey(userId, currentScope));
    if (lastId) loadConversation(lastId);
    else resetChat();
  }, [isOpen, userId, loadConversation, resetChat]);

  /** Opens the panel and sends a prompt, for "Ask Lumo" buttons elsewhere in the app. */
  const askInPanel = useCallback((text) => {
    newChat();
    setIsOpen(true);
    sendMessage(text);
  }, [newChat, setIsOpen, sendMessage]);

  const clearAllChats = useCallback(async () => {
    if (!userId) return { error: "auth" };
    const { error } = await supabase.from("ai_conversations").delete().eq("user_id", userId);
    if (error) return { error };
    Object.keys(localStorage)
      .filter((key) => key.startsWith(LAST_CHAT_PREFIX))
      .forEach((key) => localStorage.removeItem(key));
    newChat();
    setHistoryRefreshVersion((version) => version + 1);
    return { success: true };
  }, [userId, newChat]);

  /** Tells Lumo about something that happened in the app, such as a finished quiz. */
  const sendTutorEvent = useCallback(async (type, extra = {}) => {
    const { userId: uid, offline: isOffline, isOpen: open, focusMode: focus, scope: currentScope } = latestRef.current;
    if (!uid || isOffline || isSendingRef.current) return;
    if (focus === "Deep work" && ["break_started", "break_ended", "quiz_started"].includes(type)) return;
    const now = Date.now();
    if (now - lastEventTimeRef.current < 20000 || eventCountRef.current >= 10) return;
    lastEventTimeRef.current = now;
    eventCountRef.current += 1;
    // The chat in memory belongs to another course: start clean instead of replying there.
    if (!open && chatScopeRef.current !== currentScope) {
      resetChat();
      chatScopeRef.current = currentScope;
    }
    await askLumo("(app event)", {
      sessionId: extra.session_id,
      event: {
        type,
        ...(extra.quiz_id ? { quiz_id: String(extra.quiz_id) } : {}),
        ...(extra.score !== undefined ? { score: Number(extra.score) } : {}),
        ...(extra.total !== undefined ? { total: Number(extra.total) } : {}),
        ...(extra.minutes !== undefined ? { minutes: Number(extra.minutes) } : {}),
      },
    });
  }, [askLumo, resetChat]);

  const retryConversationLoad = useCallback(() => {
    const id = conversationIdRef.current;
    if (id) return loadConversation(id);
    setConversationError("");
    return Promise.resolve();
  }, [loadConversation]);

  useEffect(() => {
    document.body.setAttribute("data-lumo-mode", mode);
    if (mode === "fullpage") {
      const previous = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.body.classList.add("lumo-chat-expanded");
      return () => {
        document.body.style.overflow = previous || "";
        document.body.classList.remove("lumo-chat-expanded");
      };
    }
    document.body.classList.remove("lumo-chat-expanded");
    if (mode === "closed") {
      document.body.removeAttribute("data-lumo-mode");
    } else {
      document.body.setAttribute("data-lumo-mode", mode);
    }
  }, [mode]);

  useEffect(() => {
    if (mode === "closed") return;
    if (!isDesktop && mode !== "fullpage") setModeState("fullpage");
  }, [isDesktop, mode]);

  return (
    <AITutorContext.Provider value={{
      mode, setMode, isOpen, setIsOpen, hasUnread, handleToggle,
      messages, currentMessage, setCurrentMessage, sendMessage, retryFailed, answerProposals, regenerateLast, sendTutorEvent,
      askInPanel, newChat, clearAllChats, isTyping, liveAnswer,
      setActiveSessionId, setFocusMode, setPomodoroState, setMinutesRemaining, setPanel,
      setQuizInProgress, setRequestedQuizId, activeSessionId, panel, requestedQuizId,
      strictness, strictnessSaveStatus, strictnessError, updateStrictness,
      conversationId, conversationTitle, setConversationTitle, conversationSessionId, userId,
      selectConversation: loadConversation, loadEarlierMessages, hasEarlierMessages, isLoadingConversation,
      conversationError, retryConversationLoad, offline, historyRefreshVersion,
    }}>
      {children}
    </AITutorContext.Provider>
  );
}

const noop = () => {};
const noAnswer = createLiveAnswer();

export function useAITutor() {
  return useContext(AITutorContext) || {
    mode: "closed", setMode: noop, isOpen: false, setIsOpen: noop, hasUnread: false, handleToggle: noop,
    messages: [], currentMessage: "", setCurrentMessage: noop, sendMessage: noop,
    retryFailed: noop, answerProposals: noop, regenerateLast: noop, sendTutorEvent: noop, askInPanel: noop, newChat: noop,
    clearAllChats: async () => ({ error: "unavailable" }), isTyping: false, liveAnswer: noAnswer,
    setActiveSessionId: noop, setFocusMode: noop, setPomodoroState: noop, setMinutesRemaining: noop,
    setPanel: noop, setQuizInProgress: noop, setRequestedQuizId: noop,
    activeSessionId: null, panel: "none", requestedQuizId: null,
    strictness: DEFAULT_TUTOR_MODE, strictnessSaveStatus: "idle", strictnessError: "", updateStrictness: noop,
    conversationId: null, conversationTitle: "New chat", setConversationTitle: noop,
    conversationSessionId: null, userId: null,
    selectConversation: async () => {}, loadEarlierMessages: async () => {}, hasEarlierMessages: false,
    isLoadingConversation: false, conversationError: "", retryConversationLoad: noop,
    offline: false, historyRefreshVersion: 0,
  };
}
