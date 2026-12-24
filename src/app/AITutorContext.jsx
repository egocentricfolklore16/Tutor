import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "react-router-dom";
import invokeAiTutor, { refreshSessionMaterials } from "../lib/aiTutor";
import supabase from "../lib/supabase";
import { buildConversationTitle } from "../lib/aiConversationTitle";

const AITutorContext = createContext(null);
const conversationCache = new Map();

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

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(query);
    const listener = (event) => setMatches(event.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [query]);
  return matches;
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
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const [offline, setOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);
  const [historyRefreshVersion, setHistoryRefreshVersion] = useState(0);

  const [strictness, setStrictness] = useState("hints_then_answer");
  const [strictnessSaveStatus, setStrictnessSaveStatus] = useState("idle");
  const [strictnessError, setStrictnessError] = useState("");
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [focusMode, setFocusMode] = useState("Deep work");
  const [pomodoroState, setPomodoroState] = useState("idle");
  const [minutesRemaining, setMinutesRemaining] = useState(0);
  const [panel, setPanel] = useState("none");
  const [quizInProgress, setQuizInProgress] = useState(null);
  const [requestedQuizId, setRequestedQuizId] = useState(null);
  const lastEventTimeRef = useRef(0);
  const eventCountRef = useRef(0);
  const conversationIdRef = useRef(null);
  const conversationRequestRef = useRef(0);
  const conversationAbortRef = useRef(null);
  const openingKeyRef = useRef("");
  const kickoffKeyRef = useRef("");
  const user = session?.user || null;
  const previousUserIdRef = useRef(null);
  conversationIdRef.current = conversationId;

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

  const handleToggle = () => {
    setMode((previous) => {
      if (previous !== "closed") return "closed";
      setHasUnread(false);
      return isDesktop ? (previousDesktopModeRef.current || "popout") : "fullpage";
    });
  };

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

  useEffect(() => {
    if (!user?.id) {
      if (previousUserIdRef.current) {
        localStorage.removeItem(lastOpenKey(previousUserIdRef.current));
      }
      conversationCache.clear();
      openingKeyRef.current = "";
      kickoffKeyRef.current = "";
      conversationRequestRef.current += 1;
      conversationAbortRef.current?.abort();
      localStorage.removeItem("hyper-tutor:chat-history-collapsed");
      localStorage.removeItem("hyper-tutor:last-ai-conversation");
      Object.keys(localStorage).filter((key) => key.startsWith("hyper-tutor:last-ai-conversation:") || key.startsWith("hyper-tutor:onboarding:")).forEach((key) => localStorage.removeItem(key));
      setConversationId(null);
      setConversationTitle("New chat");
      setMessages([]);
      setCurrentMessage("");
      return;
    }
    previousUserIdRef.current = user.id;
    let isMounted = true;
    supabase.from("user_preferences").select("socratic_strictness").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => {
        if (isMounted && data?.socratic_strictness) setStrictness(data.socratic_strictness);
      });
    return () => { isMounted = false; };
  }, [user?.id]);

  const updateStrictness = async (newValue) => {
    if (!newValue || newValue === strictness) return;
    const previous = strictness;
    setStrictness(newValue);
    setStrictnessSaveStatus("saving");
    setStrictnessError("");
    const { error: rpcError } = await supabase.rpc("set_socratic_strictness", { p_strictness: newValue });
    let saveError = rpcError;
    if (saveError) {
      const { data } = await supabase.auth.getUser();
      const uid = data?.user?.id || user?.id;
      if (uid) {
        const { error } = await supabase.from("user_preferences").upsert(
          { user_id: uid, socratic_strictness: newValue, updated_at: new Date().toISOString() },
          { onConflict: "user_id" }
        );
        saveError = error;
      }
    }
    if (saveError) {
      setStrictness(previous);
      setStrictnessSaveStatus("error");
      setStrictnessError("Couldn't save your tutor mode.");
    } else {
      setStrictnessSaveStatus("saved");
      setTimeout(() => setStrictnessSaveStatus("idle"), 2000);
    }
  };

  const getTutorClientState = useCallback((customPath = location.pathname) => {
    const state = {
      screen: mapPathToScreen(customPath),
      focus_mode: focusMode || "Deep work",
      pomodoro_state: pomodoroState || "idle",
      minutes_remaining: typeof minutesRemaining === "number" ? Math.max(0, Math.floor(minutesRemaining)) : 0,
      panel: panel || "none",
    };
    if (quizInProgress?.quiz_id) {
      state.quiz_in_progress = {
        quiz_id: String(quizInProgress.quiz_id),
        title: quizInProgress.title || "Quiz",
        question_number: Number(quizInProgress.question_number || 1),
        total: Number(quizInProgress.total || 1),
      };
    }
    return state;
  }, [location.pathname, focusMode, pomodoroState, minutesRemaining, panel, quizInProgress]);

  const lastOpenKey = (uid) => `hyper-tutor:last-ai-conversation:${uid}`;

  const loadMessages = useCallback(async (id) => {
    if (!id || !user?.id) return;
    const requestId = ++conversationRequestRef.current;
    conversationAbortRef.current?.abort();
    const controller = new AbortController();
    conversationAbortRef.current = controller;
    setConversationError("");
    setIsLoadingConversation(true);
    setConversationId(id);
    conversationIdRef.current = id;
    const cached = conversationCache.get(id);
    if (cached) setMessages(cached);

    const { data: conversation, error: conversationErrorResult } = await supabase
      .from("ai_conversations").select("*").eq("id", id).eq("archived", false).maybeSingle()
      .abortSignal(controller.signal);
    if (conversationErrorResult || !conversation) {
      if (requestId !== conversationRequestRef.current) return;
      setIsLoadingConversation(false);
      if (conversationErrorResult?.code !== "PGRST116") {
        setConversationError("Couldn't load this chat. Please try again.");
      } else {
        setConversationId(null);
        conversationIdRef.current = null;
        setConversationTitle("New chat");
        setMessages([]);
        localStorage.removeItem(lastOpenKey(user.id));
      }
      return;
    }

    const { data, error } = await supabase
      .from("ai_messages").select("*").eq("conversation_id", id)
      .order("created_at", { ascending: false }).limit(50)
      .abortSignal(controller.signal);
    if (requestId !== conversationRequestRef.current) return;
    if (error) {
      setConversationError("Couldn't load this chat. Please try again.");
    } else {
      const loaded = (data || []).reverse().map((message) => ({
        id: message.id,
        sender: message.role === "user" ? "user" : "ai",
        text: message.content,
        actions: Array.isArray(message.actions) ? message.actions : [],
        isEvent: message.is_event,
        createdAt: message.created_at,
      }));
      conversationCache.set(id, loaded);
      setMessages(loaded);
    }
    setConversationId(id);
    conversationIdRef.current = id;
    setConversationTitle(conversation.title || "New chat");
    localStorage.setItem(lastOpenKey(user.id), id);
    setIsLoadingConversation(false);
  }, [user?.id]);

  useEffect(() => {
    const refetch = () => {
      if (document.visibilityState === "visible" && user?.id) {
        if (conversationIdRef.current) loadMessages(conversationIdRef.current);
      }
    };
    window.addEventListener("focus", refetch);
    document.addEventListener("visibilitychange", refetch);
    return () => {
      window.removeEventListener("focus", refetch);
      document.removeEventListener("visibilitychange", refetch);
    };
  }, [user?.id, loadMessages]);

  const appendToActive = useCallback((message) => {
    setMessages((previous) => [...previous, message]);
  }, []);

  const saveChatMessage = useCallback(async (id, role, content, actions = [], isEvent = false) => {
    const now = new Date().toISOString();
    const { error: messageError } = await supabase.from("ai_messages").insert({
      conversation_id: id,
      role,
      content,
      actions,
      is_event: isEvent,
      created_at: now,
    });
    if (messageError) return { messageError, conversationError: null };

    const { error: conversationErrorResult } = await supabase
      .from("ai_conversations")
      .update({ updated_at: now, last_message_at: now })
      .eq("id", id)
      .eq("user_id", user.id);
    return { messageError: null, conversationError: conversationErrorResult };
  }, [user?.id]);

  const performSend = useCallback(async ({
    studentMessage,
    sourceConversationId,
    asEvent = false,
    saveUserMessage = false,
    conversationGeneration = conversationRequestRef.current,
  }) => {
    if (offline) return { error: "offline" };
    if (!user) return { error: "auth" };
    let targetConversationId = sourceConversationId;
    if (saveUserMessage) {
      if (!targetConversationId) {
        const title = buildConversationTitle(studentMessage);
        const now = new Date().toISOString();
        const { data: createdConversation, error: createError } = await supabase
          .from("ai_conversations")
          .insert({
            user_id: user.id,
            session_id: activeSessionId || null,
            title,
            archived: false,
            created_at: now,
            updated_at: now,
            last_message_at: now,
          })
          .select("id")
          .single();
        if (createError || !createdConversation?.id) {
          setConversationError("Couldn't save this chat. Please try again.");
          return {
            error: { status: 500, message: "Couldn't save this chat. Please try again." },
            userMessageSaved: false,
          };
        }
        targetConversationId = createdConversation.id;
        if (conversationGeneration === conversationRequestRef.current) {
          setConversationId(targetConversationId);
          conversationIdRef.current = targetConversationId;
          setConversationTitle(title);
          localStorage.setItem(lastOpenKey(user.id), targetConversationId);
        }
      }

      const saveResult = await saveChatMessage(targetConversationId, "user", studentMessage);
      if (saveResult.messageError) {
        setConversationError("Couldn't save your message. Please try again.");
        return {
          error: { status: 500, message: "Couldn't save your message. Please try again." },
          conversationId: targetConversationId,
          userMessageSaved: false,
        };
      }
      if (saveResult.conversationError) setConversationError("Your message was saved, but chat history couldn't be updated.");
      conversationCache.set(targetConversationId, [
        ...(conversationCache.get(targetConversationId) || []),
        { id: `user-${Date.now()}`, sender: "user", text: studentMessage },
      ]);
    }
    setIsTyping(true);
    const state = getTutorClientState();
    if (asEvent) state.event = state.event || {};

    const res = await invokeAiTutor({
      studentMessage,
      conversationId: targetConversationId || null,
      sessionId: activeSessionId,
      clientState: state,
      conversationHistory: messages,
    });
    setIsTyping(false);

    if (res.error) {
      if (res.error.status === 404) {
        if (conversationIdRef.current === sourceConversationId) {
          setConversationId(null);
          conversationIdRef.current = null;
          setConversationTitle("New chat");
          setMessages([]);
          localStorage.removeItem(lastOpenKey(user.id));
        }
        return { ...res, conversationId: targetConversationId, userMessageSaved: saveUserMessage };
      }
      return { ...res, conversationId: targetConversationId, userMessageSaved: saveUserMessage };
    }

    if (res.conversationId) {
      if (conversationGeneration === conversationRequestRef.current
        && (!sourceConversationId || conversationIdRef.current === sourceConversationId)) {
        setConversationId(res.conversationId);
        conversationIdRef.current = res.conversationId;
        if (res.title) setConversationTitle(res.title);
        localStorage.setItem(lastOpenKey(user.id), res.conversationId);
      }
      conversationCache.set(res.conversationId, [
        ...(conversationCache.get(res.conversationId) || []),
        {
          id: `ai-${Date.now()}`,
          sender: "ai",
          text: res.reply,
          actions: res.actions,
          isEvent: asEvent,
        },
      ]);
    }

    if (saveUserMessage && targetConversationId) {
      const saveResult = await saveChatMessage(targetConversationId, "assistant", res.reply, res.actions, asEvent);
      if (saveResult.messageError) setConversationError("Your reply arrived, but couldn't be saved to chat history.");
      else if (saveResult.conversationError) setConversationError("Your reply was saved, but chat history couldn't be updated.");
    }

    if (conversationGeneration === conversationRequestRef.current
      && conversationIdRef.current === (res.conversationId || targetConversationId || sourceConversationId)) {
      appendToActive({
        id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sender: "ai",
        text: res.reply,
        actions: res.actions,
        isEvent: asEvent,
      });
    }
    setHistoryRefreshVersion((version) => version + 1);
    if (activeSessionId && res.actions.length > 0) refreshSessionMaterials(activeSessionId);
    return res;
  }, [offline, user, getTutorClientState, activeSessionId, messages, appendToActive, saveChatMessage]);

  const sendMessage = useCallback(async (customText = null) => {
    const text = (customText !== null ? customText : currentMessage).trim();
    if (!text || isTyping || !user || offline) return;
    const sourceConversationId = conversationIdRef.current;
    const conversationGeneration = conversationRequestRef.current;
    const userMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sender: "user",
      text,
    };
    setMessages((previous) => [...previous, userMessage]);
    if (customText === null) setCurrentMessage("");

    const res = await performSend({
      studentMessage: text,
      sourceConversationId,
      saveUserMessage: true,
      conversationGeneration,
    });
    if (res?.error) {
      const friendly = res.error?.message
        || (res.error === "offline"
        ? "You're offline. Your message will send when you're back online."
        : res.error?.status === 429
          ? "You've reached the request limit. Please take a short break."
          : res.error?.status === 503
            ? "Lumo is busy. Please try again shortly."
            : "Lumo couldn't answer right now. Please try again.");
      setMessages((previous) => [...previous, {
        id: `ai-error-${Date.now()}`,
        sender: "ai",
        text: friendly,
        actions: [],
        isError: true,
        retryText: text,
        retryConversationId: res?.conversationId || sourceConversationId,
        retryNeedsSave: !res?.userMessageSaved,
      }]);
    }
  }, [currentMessage, isTyping, user, offline, performSend]);

  const retryFailed = useCallback(async (message) => {
    if (!message?.retryText || isTyping) return;
    const conversationGeneration = conversationRequestRef.current;
    setMessages((previous) => previous.filter((item) => item.id !== message.id));
    await performSend({
      studentMessage: message.retryText,
      sourceConversationId: message.retryConversationId,
      saveUserMessage: Boolean(message.retryNeedsSave),
      conversationGeneration,
    });
  }, [isTyping, performSend]);

  const sendKickoff = useCallback(async () => {
    if (!user?.id || isTyping || conversationIdRef.current || messages.length > 0) return;
    const key = `${user.id}:kickoff:${activeSessionId || "all"}`;
    if (kickoffKeyRef.current === key) return;
    kickoffKeyRef.current = `${user.id}:kickoff:${activeSessionId || "all"}`;
    await performSend({
      studentMessage: "(The student just opened the tutor panel. Greet them briefly.)",
      sourceConversationId: null,
      asEvent: true,
    });
  }, [user?.id, activeSessionId, isTyping, messages.length, performSend]);

  useEffect(() => {
    if (!isOpen) kickoffKeyRef.current = "";
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isLoadingConversation || conversationId || messages.length > 0) return;
    sendKickoff();
  }, [isOpen, isLoadingConversation, conversationId, messages.length, user?.id, activeSessionId, sendKickoff]);

  const newChat = useCallback(() => {
    conversationRequestRef.current += 1;
    conversationAbortRef.current?.abort();
    kickoffKeyRef.current = "";
    setConversationId(null);
    conversationIdRef.current = null;
    setConversationTitle("New chat");
    setMessages([]);
    setCurrentMessage("");
    setIsLoadingConversation(false);
    setConversationError("");
    if (user?.id) localStorage.removeItem(lastOpenKey(user.id));
  }, [user?.id]);

  useEffect(() => {
    if (!isOpen) {
      openingKeyRef.current = "";
      return;
    }
    if (!user?.id) return;
    const key = `${user.id}:${activeSessionId || "all"}`;
    if (openingKeyRef.current === key) return;
    openingKeyRef.current = key;
    newChat();
  }, [isOpen, user?.id, activeSessionId, newChat]);

  const clearAllChats = useCallback(async () => {
    if (!user?.id) return { error: "auth" };
    const { error } = await supabase.from("ai_conversations").delete().eq("user_id", user.id);
    if (error) return { error };
    conversationCache.clear();
    localStorage.removeItem(lastOpenKey(user.id));
    newChat();
    setHistoryRefreshVersion((version) => version + 1);
    return { success: true };
  }, [user?.id, newChat]);

  const loadEarlierMessages = useCallback(async () => {
    if (!conversationIdRef.current || !messages.length) return [];
    const oldest = messages[0];
    if (!oldest?.createdAt) return [];
    const { data, error } = await supabase
      .from("ai_messages").select("*").eq("conversation_id", conversationIdRef.current)
      .lt("created_at", oldest.createdAt).order("created_at", { ascending: false }).limit(50);
    if (error) return [];
    const earlier = (data || []).reverse().map((message) => ({
      id: message.id,
      sender: message.role === "user" ? "user" : "ai",
      text: message.content,
      actions: Array.isArray(message.actions) ? message.actions : [],
      isEvent: message.is_event,
      createdAt: message.created_at,
    }));
    if (earlier.length) setMessages((previous) => [...earlier, ...previous]);
    return earlier;
  }, [messages]);

  const sendTutorEvent = useCallback(async (type, extra = {}) => {
    if (!user) return;
    if (focusMode === "Deep work" && ["break_started", "break_ended", "quiz_started"].includes(type)) return;
    const now = Date.now();
    if (now - lastEventTimeRef.current < 20000 || eventCountRef.current >= 10) return;
    lastEventTimeRef.current = now;
    eventCountRef.current += 1;
    const eventObj = {
      type,
      ...(extra.quiz_id ? { quiz_id: String(extra.quiz_id) } : {}),
      ...(extra.score !== undefined ? { score: Number(extra.score) } : {}),
      ...(extra.total !== undefined ? { total: Number(extra.total) } : {}),
      ...(extra.minutes !== undefined ? { minutes: Number(extra.minutes) } : {}),
    };
    const state = getTutorClientState();
    state.event = eventObj;
    const source = conversationIdRef.current;
    const res = await invokeAiTutor({
      studentMessage: "(app event)",
      conversationId: source,
      sessionId: activeSessionId || extra.session_id,
      clientState: state,
      conversationHistory: messages,
    });
    if (res.error) return;
    if (res.conversationId) {
      setConversationId(res.conversationId);
      conversationIdRef.current = res.conversationId;
      if (res.title) setConversationTitle(res.title);
      localStorage.setItem(lastOpenKey(user.id), res.conversationId);
    }
    if (conversationIdRef.current === (res.conversationId || source)) {
      appendToActive({ id: `ai-event-${Date.now()}`, sender: "ai", text: res.reply, actions: res.actions, eventType: type, isEvent: true });
    }
  }, [user, focusMode, getTutorClientState, activeSessionId, messages, appendToActive]);

  const retryConversationLoad = useCallback(() => {
    const id = conversationIdRef.current;
    return id ? loadMessages(id) : Promise.resolve();
  }, [loadMessages]);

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
      mode, setMode, isOpen, setIsOpen, hasUnread, setHasUnread, handleToggle,
      messages, currentMessage, setCurrentMessage, sendMessage, retryFailed, sendTutorEvent,
      clearMessages: newChat, newChat, clearAllChats, isTyping, getTutorClientState,
      setActiveSessionId, setFocusMode, setPomodoroState, setMinutesRemaining, setPanel,
      setQuizInProgress, setRequestedQuizId, activeSessionId, focusMode, pomodoroState,
      minutesRemaining, panel, quizInProgress, requestedQuizId,
      strictness, strictnessSaveStatus, strictnessError, updateStrictness,
      conversationId, conversationTitle, setConversationTitle,
      userId: user?.id || null,
      selectConversation: loadMessages, loadEarlierMessages, isLoadingConversation,
      conversationError, retryConversationLoad, offline, historyRefreshVersion,
    }}>
      {children}
    </AITutorContext.Provider>
  );
}

export function useAITutor() {
  return useContext(AITutorContext) || {
    mode: "closed", setMode: () => {}, isOpen: false, setIsOpen: () => {},
    handleToggle: () => {}, hasUnread: false, setHasUnread: () => {},
    messages: [], currentMessage: "", setCurrentMessage: () => {}, sendMessage: () => {},
    retryFailed: () => {}, sendTutorEvent: () => {}, clearMessages: () => {}, newChat: () => {},
    clearAllChats: async () => ({ success: false }), isTyping: false,
    getTutorClientState: () => ({}), setActiveSessionId: () => {},
    setFocusMode: () => {}, setPomodoroState: () => {}, setMinutesRemaining: () => {},
    setPanel: () => {}, setQuizInProgress: () => {}, setRequestedQuizId: () => {},
    activeSessionId: null, requestedQuizId: null, panel: "none",
    strictness: "hints_then_answer", strictnessSaveStatus: "idle", strictnessError: "",
    updateStrictness: () => {}, conversationId: null, conversationTitle: "New chat",
    selectConversation: async () => {}, loadEarlierMessages: async () => [],
    isLoadingConversation: false, conversationError: "", retryConversationLoad: () => {},
    offline: false, historyRefreshVersion: 0,
  };
}
