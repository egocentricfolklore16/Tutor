import { Bell, BookOpen, Command, FileText, Layers3, Lock, LogOut, Menu, Moon, Search, Settings, Sun, Trophy, UserRound, X, Zap } from "lucide-react";
import useModalFocus from "../../hooks/useModalFocus.js";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { useProfileImage } from "../../hooks/useProfileImage";
import { useGamification, useCelebrations, CelebrationLayer } from "../../features/gamification";
import XpToast from "../../features/gamification/components/XpToast";
import { useAppNotifications } from "../../app/NotificationsContext";
import NotificationCenter from "../Notifications/NotificationCenter";
import AISuggestions from "./AISuggestions";
import supabase from "../../lib/supabase";
import { buildSearchPattern } from "../../lib/searchPattern.js";
import { signOutUser } from "../../lib/signOut.js";

function GemIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M6.5 3h11L21 9l-9 12L3 9l3.5-6Z" fill="currentColor" />
      <path d="M6.5 3 12 9l5.5-6M3 9h18M9.5 9 12 21l2.5-12" stroke="white" strokeOpacity="0.45" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  );
}

function DashboardHeader({ toggleSidebar }) {
  const { userId, profile, darkMode, toggleDarkMode } = useProfile();
  const profileImage = useProfileImage(profile?.user_img);
  const { xp, gems, toast } = useGamification();
  const { activeCelebration, dismissCelebration } = useCelebrations(xp.level, profile?.user_id);
  const { unreadCount: totalUnreadCount } = useAppNotifications();

  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchPanel = useRef(null);
  useModalFocus(searchOpen, searchPanel);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchedFor, setSearchedFor] = useState("");
  const [aiSuggestionsOpen, setAiSuggestionsOpen] = useState(false);

  const [xpDropdownOpen, setXpDropdownOpen] = useState(false);
  const xpCloseTimer = useRef(null);

  const [gemsDropdownOpen, setGemsDropdownOpen] = useState(false);
  const gemsCloseTimer = useRef(null);

  const navigate = useNavigate();
  const name = profile?.full_name || profile?.username || "Learner";
  const hour = new Date().getHours();
  const timeOfDay = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";

  // Without a profile the balance is unknown, not 0.
  const xpPoints = profile ? xp.total : "–";
  const xpLevel = xp.level;
  const xpToNextLevel = xp.xpToNextLevel;
  const xpProgressPercent = xp.xpProgressPercent;

  const gemsCount = profile ? gems.balance : "–";

  useEffect(() => {
    const handleKeyboardShortcuts = (event) => {
      const target = event.target;
      const isTyping = target instanceof HTMLElement && (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable
      );

      if (event.key === "Escape") {
        setXpDropdownOpen(false);
        setGemsDropdownOpen(false);
        setMenuOpen(false);
        setAiSuggestionsOpen(false);
        setSearchOpen(false);
        return;
      }

      const isShortcut = event.metaKey || event.ctrlKey ? !event.altKey && !event.shiftKey : !isTyping && !event.altKey;
      if (isShortcut && event.key?.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };

    document.addEventListener("keydown", handleKeyboardShortcuts);
    return () => document.removeEventListener("keydown", handleKeyboardShortcuts);
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(xpCloseTimer.current);
      clearTimeout(gemsCloseTimer.current);
    };
  }, []);

  const logout = async () => {
    await signOutUser(userId);
    navigate("/login");
  };

  const handleNotificationsClick = () => {
    if (window.innerWidth < 768) {
      navigate("/notifications");
    } else {
      setNotificationsOpen(true);
    }
  };

  const openXpDropdown = () => {
    clearTimeout(xpCloseTimer.current);
    setGemsDropdownOpen(false);
    setXpDropdownOpen(true);
  };

  const closeXpDropdown = () => {
    xpCloseTimer.current = setTimeout(() => setXpDropdownOpen(false), 150);
  };

  const openGemsDropdown = () => {
    clearTimeout(gemsCloseTimer.current);
    setXpDropdownOpen(false);
    setGemsDropdownOpen(true);
  };

  const closeGemsDropdown = () => {
    gemsCloseTimer.current = setTimeout(() => setGemsDropdownOpen(false), 150);
  };

  const runSearch = async (event) => {
    event?.preventDefault?.();
    const query = searchTerm.trim();
    if (!query) return;
    setSearching(true);
    setSearchError("");
    const pattern = buildSearchPattern(query);
    const results = await Promise.all([
      supabase.from("session_notes").select("id,session_id,title,content").or(`title.ilike.${pattern},content.ilike.${pattern}`).limit(8),
      supabase.from("session_flashcards").select("id,session_id,question,answer").or(`question.ilike.${pattern},answer.ilike.${pattern}`).limit(8),
      supabase.from("session_resources").select("id,session_id,title,mime_type").or(`title.ilike.${pattern},mime_type.ilike.${pattern}`).limit(8),
    ]);
    const failed = results.filter((result) => result.error);
    failed.forEach((result) => console.error("Search failed:", result.error));
    if (failed.length) setSearchError("Some of your content couldn't be searched. Please try again.");
    const [notes, flashcards, resources] = results;
    setSearchResults([
      ...(notes.data || []).map((item) => ({ ...item, kind: "Note", label: item.title || "Untitled note", detail: item.content })),
      ...(flashcards.data || []).map((item) => ({ ...item, kind: "Flashcard", label: item.question, detail: item.answer })),
      ...(resources.data || []).map((item) => ({ ...item, kind: "Resource", label: item.title || "Untitled resource", detail: item.mime_type })),
    ]);
    setSearchedFor(query);
    setSearching(false);
  };

  const openSearchResult = (result) => {
    setSearchOpen(false);
    if (result.kind === "Resource") navigate("/Library");
    else if (result.session_id) navigate(`/courses/${result.session_id}${result.kind === "Note" ? `/notes/${result.id}` : ""}`);
  };

  return <>
    <header className="sticky top-0 z-[20] flex min-h-16 flex-nowrap items-center justify-between gap-2 bg-white px-3 py-3 text-slate-700 sm:px-4 md:px-6 dark:bg-[#14171c] dark:text-slate-200 shadow-surface">
      <div data-guide="topbar-greeting" className="flex min-w-0 shrink items-center gap-2">
        <span className="flex shrink-0 items-center gap-1.5 sm:hidden">
          {typeof toggleSidebar === "function" && (
            <button type="button" title="Open sidebar" aria-label="Open sidebar" onClick={toggleSidebar} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-700 transition hover:bg-emerald-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-300 dark:hover:bg-emerald-950/40">
              <Menu className="h-4 w-4" />
            </button>
          )}
          <img src="/owl/lumo-pointing-small.webp" alt="Hyper Tutor" className="h-7 w-7 object-contain" />
        </span>

        <p className="hidden truncate text-base text-slate-950 sm:block dark:text-slate-100">{timeOfDay}, {name}!</p>
      </div>

      <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-900 sm:gap-2 dark:text-slate-100">
        <div className="relative">
          <button type="button" title="Open study suggestions" aria-label="Toggle study suggestions" aria-expanded={aiSuggestionsOpen} onClick={() => setAiSuggestionsOpen((open) => !open)} className="hidden h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition hover:bg-emerald-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 sm:inline-flex dark:text-slate-300 dark:hover:bg-emerald-950/40">
            <Menu className="h-4 w-4" />
          </button>
          {aiSuggestionsOpen && <div className="motion-dialog absolute right-0 top-12 z-[210] w-[min(88vw,22rem)]"><div className="mb-2 flex justify-end"><button type="button" title="Close study suggestions" aria-label="Close study suggestions" onClick={() => setAiSuggestionsOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-500 shadow-sm hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-slate-800 dark:text-slate-300"><X className="h-4 w-4" /></button></div><AISuggestions /></div>}
        </div>

        <button type="button" data-guide="topbar-search" title="Search the app" onClick={() => setSearchOpen(true)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 text-slate-700 transition hover:bg-sky-100 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 sm:gap-3 sm:bg-sky-100 sm:px-3 sm:py-2 sm:text-sky-900 shadow-surface dark:text-sky-300 dark:sm:bg-sky-950/40 dark:sm:text-sky-200">
          <Search className="h-4 w-4 text-sky-700 dark:text-sky-400" />
          <span className="hidden text-xs font-semibold sm:inline">Search</span>
          <span className="hidden items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold text-sky-800 sm:flex dark:bg-slate-800/80 dark:text-sky-300">
            <Command className="h-3 w-3" />K
          </span>
        </button>

        {/* XP Button & Dropdown */}
        <div
          className="relative hidden sm:block"
          onMouseEnter={openXpDropdown}
          onMouseLeave={closeXpDropdown}
        >
          <button
            type="button"
            data-guide="topbar-xp"
            onClick={() => setXpDropdownOpen((prev) => !prev)}
            aria-label={`Level ${xpLevel}, ${xpPoints} XP`}
            aria-expanded={xpDropdownOpen}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-amber-200 px-3 py-1.5 font-bold text-amber-950 shadow-sm transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          >
            <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />{xpPoints} XP
          </button>
          {xpDropdownOpen && profile && (
            <div className="motion-dialog absolute right-0 top-11 z-[210] w-80 overflow-hidden rounded-2xl bg-white shadow-overlay dark:bg-[#18211f]">
              <div className="relative overflow-hidden bg-amber-100 p-5 dark:bg-amber-500/10">
                <Zap className="absolute -right-3 -top-2 h-24 w-24 text-amber-300/60 dark:text-amber-500/15" />
                <p className="relative text-2xl font-extrabold text-amber-500 dark:text-amber-300">{xpPoints} XP</p>
                <p className="relative mt-1 max-w-[75%] text-sm text-slate-700 dark:text-slate-300">Level {xpLevel} · {xpToNextLevel} XP to next level</p>
                <div className="relative mt-4 rounded-xl bg-white px-3 py-3 shadow-surface dark:bg-white/5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <span>Level {xpLevel}</span>
                    <span>Level {xpLevel + 1}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div className="h-full rounded-full bg-amber-400 dark:bg-amber-500/70" style={{ width: `${xpProgressPercent}%` }} />
                  </div>
                </div>
              </div>

              <div className="m-3 flex items-center gap-3 rounded-2xl bg-amber-500 p-4 shadow-surface dark:bg-amber-600/80">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Trophy className="h-5 w-5 text-white" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white">Leaderboard</p>
                  <p className="text-xs text-amber-50">See how you rank this week</p>
                </div>
                <button type="button" onClick={() => navigate("/Community")} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-amber-600 shadow-surface transition hover:bg-amber-50">VIEW</button>
              </div>

              <div className="mx-3 mb-3 flex items-start gap-3 rounded-2xl p-4 shadow-surface dark:bg-slate-800/40">
                <span className="mt-0.5 rounded-full bg-slate-100 p-2 text-slate-400 dark:bg-white/10"><Lock className="h-4 w-4" /></span>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Level {xpLevel + 1}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Earn {xpToNextLevel} more XP to unlock Level {xpLevel + 1} and new practice sets.</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Gems Button & Dropdown */}
        <div
          className="relative hidden md:block"
          onMouseEnter={openGemsDropdown}
          onMouseLeave={closeGemsDropdown}
        >
          <button
            type="button"
            data-guide="topbar-gems"
            onClick={() => setGemsDropdownOpen((prev) => !prev)}
            aria-label={`Gems balance: ${gemsCount}`}
            aria-expanded={gemsDropdownOpen}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-cyan-200 px-3 py-1.5 font-bold text-cyan-950 shadow-sm transition hover:bg-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
          >
            <GemIcon className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />{gemsCount}
          </button>
          {gemsDropdownOpen && profile && (
            <div className="motion-dialog absolute right-0 top-11 z-[210] w-80 overflow-hidden rounded-2xl bg-white shadow-overlay dark:bg-[#18211f]">
              <div className="relative overflow-hidden bg-cyan-100 p-5 dark:bg-cyan-500/10">
                <GemIcon className="absolute -right-3 -top-2 h-24 w-24 text-cyan-300/60 dark:text-cyan-500/15" />
                <p className="relative text-2xl font-extrabold text-cyan-500 dark:text-cyan-300">{gemsCount} Gems</p>
                <p className="relative mt-1 max-w-[75%] text-sm text-slate-700 dark:text-slate-300">Earn gems by finishing lessons and challenges!</p>
              </div>

              <div className="m-3 flex items-center gap-3 rounded-2xl bg-cyan-500 p-4 shadow-surface dark:bg-cyan-600/80">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <GemIcon className="h-5 w-5 text-white" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white">Gem Shop</p>
                  <p className="text-xs text-cyan-50">Redeem gems for rewards</p>
                </div>
                <button type="button" onClick={() => navigate("/Shop")} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-cyan-600 shadow-surface transition hover:bg-cyan-50">VISIT SHOP</button>
              </div>

              <div className="mx-3 mb-3 flex items-start gap-3 rounded-2xl p-4 shadow-surface dark:bg-slate-800/40">
                <span className="mt-0.5 rounded-full bg-slate-100 p-2 text-slate-400 dark:bg-white/10"><Lock className="h-4 w-4" /></span>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Gem Multiplier</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Reach a 30 day streak to unlock 2x Gem rewards.</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dark Mode & Notifications */}
        <button
          type="button"
          title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          data-guide="topbar-theme"
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          onClick={() => toggleDarkMode(!darkMode)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition hover:bg-violet-100 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-300 dark:hover:bg-violet-950/40"
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button type="button" data-guide="topbar-notifications" title="Notifications" aria-label={`Notifications${totalUnreadCount > 0 ? `, ${totalUnreadCount} unread` : ""}`} onClick={handleNotificationsClick} className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition hover:bg-rose-100 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-300 dark:hover:bg-rose-950/40">
          <Bell className="h-4 w-4" />
          {totalUnreadCount > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{Math.min(totalUnreadCount, 9)}</span>}
        </button>

        {/* Profile Avatar */}
        <div className="relative">
          <button type="button" data-guide="topbar-profile" title="Profile menu" aria-label="Open profile menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-emerald-200 text-emerald-900 shadow-sm transition hover:bg-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-800 dark:text-emerald-100">
            {profileImage.url ? <img src={profileImage.url} onError={profileImage.onError} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5" />}
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-13 w-56 rounded-2xl bg-white p-2 text-sm shadow-overlay dark:bg-[#18211f] dark:text-white z-[220]">
              <div className="px-3 py-2">
                <p className="truncate font-bold text-slate-900 dark:text-white">{name}</p>
                <div className="mt-1 flex items-center gap-2 text-xs font-semibold text-slate-500 sm:hidden">
                  <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400"><Zap className="h-3 w-3" />{xpPoints} XP</span>
                  <span>·</span>
                  <span className="flex items-center gap-1 text-cyan-600 dark:text-cyan-400"><GemIcon className="h-3 w-3" />{gemsCount} Gems</span>
                </div>
              </div>
              <button type="button" onClick={() => { toggleDarkMode(!darkMode); setMenuOpen(false); }} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/10">
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {darkMode ? "Light Theme" : "Dark Theme"}
              </button>
              <button type="button" onClick={() => { navigate("/Settings"); setMenuOpen(false); }} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/10">
                <Settings className="h-4 w-4" /> Settings
              </button>
              <button type="button" onClick={logout} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                <LogOut className="h-4 w-4" /> Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>

    {notificationsOpen && (
      <NotificationCenter
        onClose={() => setNotificationsOpen(false)}
      />
    )}

    <CelebrationLayer celebration={activeCelebration} onClose={dismissCelebration} />
    <XpToast toast={toast} />

    {searchOpen && (
      <div className="fixed inset-0 z-[200] flex items-start justify-center bg-slate-950/35 px-4 pt-20 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && setSearchOpen(false)}>
        <section ref={searchPanel} role="dialog" aria-modal="true" aria-label="Search" className="motion-dialog w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-overlay dark:bg-slate-900">
          <form onSubmit={runSearch} className="flex items-center gap-3 px-5 py-4 bg-slate-50/50 dark:bg-slate-800/30">
            <Search className="h-5 w-5 text-slate-400" />
            <input data-autofocus value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} aria-label="Search notes, flashcards, and resources" placeholder="Search notes, flashcards, and resources" className="min-w-0 flex-1 text-base outline-none dark:bg-slate-900 dark:text-slate-100" />
            <button type="button" onClick={() => setSearchOpen(false)} title="Close search" aria-label="Close search" className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:hover:bg-slate-800 dark:hover:text-slate-200">
              <X className="h-4 w-4" />
            </button>
          </form>
          <div className="max-h-[60vh] overflow-y-auto p-3" aria-live="polite">
            {!searching && searchError && <p role="alert" className="mx-3 my-2 text-sm font-medium text-rose-700 dark:text-rose-300">{searchError}</p>}
            {searching ? (
              <p className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">Searching...</p>
            ) : searchResults.length ? (
              searchResults.map((result) => (
                <button key={`${result.kind}-${result.id}`} type="button" onClick={() => openSearchResult(result)} className="flex w-full items-start gap-3 rounded-xl p-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <span className="mt-0.5 rounded-lg bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {result.kind === "Note" ? <FileText className="h-4 w-4" /> : result.kind === "Flashcard" ? <Layers3 className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0">
                    <strong className="block truncate text-sm text-slate-900 dark:text-slate-100">{result.label}</strong>
                    <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">{result.kind} · {result.detail || ""}</span>
                  </span>
                </button>
              ))
            ) : (
              <p className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">{searchedFor ? (searchError ? "" : `No results for "${searchedFor}".`) : "Search your saved study content."}</p>
            )}
          </div>
        </section>
      </div>
    )}
  < />
}

export default DashboardHeader;
