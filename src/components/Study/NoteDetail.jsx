import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, FileText, Pause, Play, Volume2, Square } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import supabase from "../../lib/supabase";
import { useProfile } from "../../app/ProfileContext";
import { hasConnection } from "../../lib/connection.js";
import { readLocalNotes } from "../../lib/offlineNotes.js";
import { noteBody, plainNote, readingMinutes, spokenNote } from "../../lib/noteText.js";
import { usePrintNote } from "../../hooks/usePrintNote.js";
import LoadingCompanion from "../common/LoadingCompanion";
import LumoAvatar from "../common/LumoAvatar";
import NoteContent from "./NoteContent";

const TOOL_BUTTON =
  "flex h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 motion-reduce:transition-none";
const MENU_ITEM =
  "min-h-11 w-full rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-200 dark:hover:bg-slate-800";

function splitSpeechText(text, maxLength = 220) {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
  const chunks = [];
  let current = "";

  sentences.forEach((sentence) => {
    let remaining = sentence.trim();
    while (remaining.length > maxLength) {
      const splitAt = remaining.lastIndexOf(" ", maxLength);
      const boundary = splitAt > 0 ? splitAt : maxLength;
      const part = remaining.slice(0, boundary).trim();
      if (part) chunks.push(part);
      remaining = remaining.slice(boundary).trim();
    }
    if (!remaining) return;
    if (current && `${current} ${remaining}`.length > maxLength) {
      chunks.push(current);
      current = remaining;
    } else {
      current = current ? `${current} ${remaining}` : remaining;
    }
  });
  if (current) chunks.push(current);
  return chunks;
}

function NoteDetail() {
  const { Studyid, noteId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { userId } = useProfile();
  const [note, setNote] = useState(null);
  const [course, setCourse] = useState(null);
  const [status, setStatus] = useState("loading");
  const [voiceState, setVoiceState] = useState("idle");
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const speechChunksRef = useRef([]);
  const speechIndexRef = useRef(0);
  const playbackIdRef = useRef(0);
  const downloadMenuRef = useRef(null);
  const downloadTimeoutsRef = useRef(new Map());
  const body = useMemo(() => noteBody(note?.content, note?.title), [note]);
  const printNote = usePrintNote(note?.title);
  const speechSupported = typeof window !== "undefined"
    && "speechSynthesis" in window
    && "SpeechSynthesisUtterance" in window;

  const stopReading = () => {
    playbackIdRef.current += 1;
    if (speechSupported) window.speechSynthesis.cancel();
    speechChunksRef.current = [];
    speechIndexRef.current = 0;
    setVoiceState("idle");
  };

  const speakChunk = (index, playbackId) => {
    if (playbackId !== playbackIdRef.current) return;
    if (index >= speechChunksRef.current.length) {
      setVoiceState("idle");
      speechChunksRef.current = [];
      return;
    }

    speechIndexRef.current = index;
    const utterance = new window.SpeechSynthesisUtterance(speechChunksRef.current[index]);
    utterance.onend = () => {
      if (playbackId === playbackIdRef.current) speakChunk(index + 1, playbackId);
    };
    utterance.onerror = () => {
      if (playbackId === playbackIdRef.current) setVoiceState("idle");
    };
    window.speechSynthesis.speak(utterance);
  };

  const toggleReading = () => {
    if (!speechSupported) return;
    if (voiceState === "paused") {
      window.speechSynthesis.resume();
      setVoiceState("reading");
      return;
    }
    if (voiceState === "reading") {
      window.speechSynthesis.pause();
      setVoiceState("paused");
      return;
    }

    const chunks = splitSpeechText(spokenNote(body));
    if (!chunks.length) return;
    window.speechSynthesis.cancel();
    speechChunksRef.current = chunks;
    const playbackId = playbackIdRef.current + 1;
    playbackIdRef.current = playbackId;
    setVoiceState("reading");
    speakChunk(0, playbackId);
  };

  const downloadNote = (format) => {
    if (!note) return;
    const isMarkdown = format === "md";
    const contents = isMarkdown ? note.content || "" : plainNote(note.content);
    const safeTitle = String(note.title || "note").replace(/[\\/:*?"<>|\r\n]+/g, "-").trim() || "note";
    const blob = new Blob([contents], { type: `${isMarkdown ? "text/markdown" : "text/plain"};charset=utf-8` });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${safeTitle}.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    const timeout = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      downloadTimeoutsRef.current.delete(timeout);
    }, 1000);
    downloadTimeoutsRef.current.set(timeout, objectUrl);
    setIsDownloadMenuOpen(false);
  };

  useEffect(() => {
    const loadNote = async () => {
      const local = (await readLocalNotes(userId))?.find((saved) => saved.id === noteId);
      if (local && (local.waiting || !hasConnection())) {
        setNote(local);
        setStatus("ready");
        return;
      }
      const [{ data, error }, { data: study }] = await Promise.all([
        supabase
          .from("session_notes")
          .select("id, session_id, title, content, source, created_at")
          .eq("id", noteId)
          .maybeSingle(),
        // Notes kept from a finished course, or written in the Library, have no course to look up.
        Studyid === "library" ? { data: null } : supabase.from("Study").select("Subject, Topic").eq("id", Studyid).maybeSingle(),
      ]);

      if (error && local) {
        setNote(local);
        setStatus("ready");
      } else if (error) setStatus("error");
      else {
        if (!data) {
          setStatus("missing");
          return;
        }
        setNote(data);
        setCourse(study);
        setStatus("ready");
      }
    };

    loadNote();
  }, [Studyid, noteId, userId]);

  useEffect(() => {
    const downloadTimeouts = downloadTimeoutsRef.current;
    setVoiceState("idle");
    return () => {
      playbackIdRef.current += 1;
      if (speechSupported) window.speechSynthesis.cancel();
      downloadTimeouts.forEach((objectUrl, timeout) => {
        window.clearTimeout(timeout);
        URL.revokeObjectURL(objectUrl);
      });
      downloadTimeouts.clear();
    };
  }, [noteId, speechSupported]);

  useEffect(() => {
    if (!isDownloadMenuOpen) return undefined;
    const closeMenuOutside = (event) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(event.target)) {
        setIsDownloadMenuOpen(false);
      }
    };
    const closeMenuOnEscape = (event) => {
      if (event.key === "Escape") setIsDownloadMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeMenuOutside);
    document.addEventListener("keydown", closeMenuOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenuOutside);
      document.removeEventListener("keydown", closeMenuOnEscape);
    };
  }, [isDownloadMenuOpen]);

  const historyReturnPath = location.state?.returnTo;
  const backPath = typeof historyReturnPath === "string" && /^\/(?:Library|courses\/history\/[^/]+)$/.test(historyReturnPath)
    ? historyReturnPath
    : Studyid === "library" ? "/Library" : `/courses/${Studyid}`;

  if (status === "loading") return <LoadingCompanion message="Loading note..." />;
  if (status === "missing") return (
    <div className="mx-auto max-w-md px-6 py-16 text-center">
      <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">This note isn&apos;t here any more</h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">It may have been deleted. Your other notes are in your Library.</p>
      <button type="button" onClick={() => navigate("/Library")} className="mt-5 min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2">Open Library</button>
    </div>
  );
  if (status === "error") return <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-8"><div className="mx-auto max-w-3xl rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-6 text-red-700 dark:text-red-300">Unable to load this note. Check your connection and try again.</div></main>;

  const courseName = [course?.Subject, course?.Topic].filter(Boolean).join(" · ");
  const voiceLabel = !speechSupported
    ? "Reading aloud is not supported in this browser"
    : { reading: "Pause reading", paused: "Resume reading", idle: "Read note aloud" }[voiceState];
  const VoiceIcon = { reading: Pause, paused: Play, idle: Volume2 }[voiceState];

  return (
    <div data-note-page className="px-4 py-6 sm:px-5 md:px-10 md:py-8">
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={() => navigate(backPath)}
          className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl pr-3 text-sm font-semibold text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300 print:hidden"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backPath === "/Library" ? "Back to Library" : "Back to notes"}
        </button>
        <article className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 print:border-0 print:shadow-none">
          <header className="border-b border-slate-200 px-5 pb-4 pt-6 dark:border-slate-800 md:px-10 md:pt-9">
            {courseName && <p className="mb-2 break-words text-sm font-semibold text-emerald-700 dark:text-emerald-300">{courseName}</p>}
            <h1 className="text-balance break-words text-2xl font-extrabold leading-tight text-slate-900 dark:text-slate-100 md:text-[2rem]">{note.title}</h1>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                {note.source === "ai" ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <span aria-hidden="true" className="print:hidden"><LumoAvatar size="xs" state="replied" /></span> Written by Lumo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200"><FileText className="h-4 w-4" aria-hidden="true" /> Your note</span>
                )}
                <span aria-hidden="true">·</span>
                <time dateTime={note.created_at}>{new Date(note.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</time>
                <span aria-hidden="true">·</span>
                <span>{readingMinutes(body)} min read</span>
              </div>
              <div className="-ml-2.5 flex items-center gap-1 print:hidden sm:ml-0">
                <button type="button" onClick={toggleReading} disabled={!speechSupported} title={voiceLabel} aria-label={voiceLabel} className={TOOL_BUTTON}>
                  <VoiceIcon className="h-5 w-5" aria-hidden="true" />
                  <span aria-hidden="true">{{ reading: "Pause", paused: "Resume", idle: "Listen" }[voiceState]}</span>
                </button>
                {voiceState !== "idle" && (
                  <button type="button" onClick={stopReading} title="Stop reading" aria-label="Stop reading" className={TOOL_BUTTON}>
                    <Square className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <details ref={downloadMenuRef} open={isDownloadMenuOpen} onToggle={(event) => setIsDownloadMenuOpen(event.currentTarget.open)} className="relative">
                  <summary aria-label="Download or print note" className={`${TOOL_BUTTON} [&::-webkit-details-marker]:hidden`}>
                    <Download className="h-5 w-5" aria-hidden="true" />
                    <span aria-hidden="true">Download</span>
                  </summary>
                  <div className="absolute left-0 z-20 mt-2 w-52 sm:left-auto sm:right-0 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#18211f]">
                    <button type="button" onClick={() => { setIsDownloadMenuOpen(false); printNote(); }} className={MENU_ITEM}>Print or save as PDF</button>
                    <button type="button" onClick={() => downloadNote("txt")} className={MENU_ITEM}>Plain text (.txt)</button>
                    <button type="button" onClick={() => downloadNote("md")} className={MENU_ITEM}>Markdown (.md)</button>
                  </div>
                </details>
              </div>
            </div>
            <p role="status" className="sr-only">{voiceState === "reading" ? "Reading aloud" : voiceState === "paused" ? "Paused" : ""}</p>
          </header>
          <div className="px-5 py-6 md:px-10 md:py-8">
            <NoteContent markdown={body} />
          </div>
        </article>
      </div>
    </div>
  );
}

export default NoteDetail;
