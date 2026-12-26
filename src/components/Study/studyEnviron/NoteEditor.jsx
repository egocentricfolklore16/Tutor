import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, FileText, Loader2, Mic, Sparkles, Trash2, X } from "lucide-react";
import { confirmAction } from "../../common/dialogs.js";
import supabase from "../../../lib/supabase";
import { OFFLINE_CHANGED } from "../../../lib/offline.js";
import { deleteNote, readLocalNotes, readWaitingNotes, saveNote, withWaitingNotes } from "../../../lib/offlineNotes.js";
import { NOTE_FORMATS, findNoteFormat, noteRequest } from "../../../lib/noteFormats.js";
import { notePreview, readingMinutes } from "../../../lib/noteText.js";
import invokeAiTutor from "../../../lib/aiTutor";
import { syncAndCheckAchievements } from "../../../lib/achievementSync.js";
import { useDictation } from "../../../hooks/useDictation.js";
import Modal from "../../common/ResponsiveSheet";
import { useRealtimeTables } from "../../../lib/realtime/index.js";

const NoteEditor = ({ studyId, userId, topic, onTimelineEvent }) => {
  const navigate = useNavigate();
  const [notes, setNotes] = useState([]);
  const [resources, setResources] = useState([]);
  const [selectedResourceIds, setSelectedResourceIds] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResources, setIsLoadingResources] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showResourceOptions, setShowResourceOptions] = useState(false);
  const [useResources, setUseResources] = useState(true);
  const [formatId, setFormatId] = useState(NOTE_FORMATS[0].id);
  const [error, setError] = useState("");

  const knownResourceIdsRef = useRef(null);

  const fetchNotes = useCallback(async () => {
    if (!studyId) {
      setNotes([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const { data, error: fetchError } = await supabase
      .from("session_notes")
      .select("id,session_id,user_id,title,content,source,created_at")
      .eq("session_id", studyId)
      .order("created_at", { ascending: false });
    const inThisCourse = (note) => String(note.session_id) === String(studyId);
    if (!fetchError) setNotes(withWaitingNotes(data || [], (await readWaitingNotes(userId)).filter(inThisCourse)));
    else {
      const local = await readLocalNotes(userId);
      if (local) setNotes(local.filter(inThisCourse));
      else setError("Your notes couldn't be loaded. Check your connection and try again.");
    }
    setIsLoading(false);
  }, [studyId, userId]);

  useEffect(() => {
    void fetchNotes();
  }, [fetchNotes]);

  // A note that was waiting has been sent.
  useEffect(() => {
    const update = async () => {
      const waiting = new Set((await readWaitingNotes(userId)).map((note) => note.id));
      setNotes((current) => (current.some((note) => note.waiting && !waiting.has(note.id)) ? current.map((note) => ({ ...note, waiting: waiting.has(note.id) })) : current));
    };
    window.addEventListener(OFFLINE_CHANGED, update);
    return () => window.removeEventListener(OFFLINE_CHANGED, update);
  }, [userId]);

  const fetchResources = useCallback(async () => {
    if (!studyId) {
      setResources([]);
      setSelectedResourceIds([]);
      setIsLoadingResources(false);
      return;
    }

    setIsLoadingResources(true);
    let query = supabase
      .from("session_resources")
      .select("id,session_id,user_id,title,kind,mime_type,file_path,url,created_at")
      .eq("session_id", studyId)
      .order("created_at", { ascending: false });
    if (userId) query = query.eq("user_id", userId);

    const { data, error: resourceError } = await query;
    if (resourceError) {
      setError(resourceError.message);
      setIsLoadingResources(false);
      return;
    }

    const loadedResources = data || [];
    const loadedIds = new Set(loadedResources.map((resource) => String(resource.id)));
    const previouslyKnownIds = knownResourceIdsRef.current;
    setSelectedResourceIds((currentIds) => [
      ...currentIds.filter((id) => loadedIds.has(id)),
      ...[...loadedIds].filter((id) => !previouslyKnownIds?.has(id)),
    ]);
    knownResourceIdsRef.current = loadedIds;
    setResources(loadedResources);
    setIsLoadingResources(false);
  }, [studyId, userId]);

  useEffect(() => {
    let isCurrent = true;
    const refreshResources = () => {
      if (isCurrent) void fetchResources();
    };

    refreshResources();
    if (!studyId) return () => { isCurrent = false; };

    window.addEventListener("focus", refreshResources);

    return () => {
      isCurrent = false;
      window.removeEventListener("focus", refreshResources);
    };
  }, [fetchResources, studyId, userId]);

  const refreshLearningDataSoon = useCallback(() => {
    void fetchNotes();
    void fetchResources();
  }, [fetchNotes, fetchResources]);

  useRealtimeTables({
    subscriptions: studyId
      ? [
          { table: "session_notes", filter: `session_id=eq.${studyId}` },
          { table: "session_resources", filter: `session_id=eq.${studyId}` },
        ]
      : [],
    enabled: Boolean(studyId),
    onChange: refreshLearningDataSoon,
    onReconnect: refreshLearningDataSoon,
    onRecover: refreshLearningDataSoon,
  });

  const persistNote = async ({ title, content, source }) => {
    if (!userId) throw new Error("Please sign in again to save notes.");

    const data = await saveNote(userId, { title, content, sessionId: studyId, source });
    setNotes((current) => [data, ...current.filter((note) => note.id !== data.id)]);
    if (onTimelineEvent) {
      onTimelineEvent({
        id: crypto.randomUUID(),
        type: "note",
        refId: String(data.id),
        title: data.title || "Note created",
        timestamp: new Date().toISOString(),
      });
    }

    // Trigger achievement sync after note creation
    syncAndCheckAchievements({ quiet: false });

    return data;
  };

  const generateAiNote = async () => {
    if (!studyId || isGenerating) return;
    setShowResourceOptions(false);
    setIsGenerating(true);
    setError("");

    try {
      const selectedTitles = resources
        .filter((resource) => selectedResourceIds.includes(String(resource.id)))
        .map((resource) => resource.title || "Untitled resource");
      const result = await invokeAiTutor({
        studentMessage: noteRequest({ formatId, useResources, resourceTitles: selectedTitles }),
        sessionId: studyId,
        saveToChat: false,
        clientState: {
          use_resources: useResources,
          resource_ids: useResources ? selectedResourceIds : [],
        },
      });

      if (result.error) throw new Error(result.error.message || "Unable to generate AI notes.");
      if (result.actions.some((action) => action.type === "note")) {
        // Lumo saved the note itself.
        await fetchNotes();
        syncAndCheckAchievements({ quiet: false });
      } else if (result.reply.length >= 400) {
        // Lumo wrote the note in its reply instead of saving it.
        await persistNote({ title: `${topic || "Course"}: ${findNoteFormat(formatId).label.toLowerCase()}`, content: result.reply, source: "ai" });
      } else {
        throw new Error("Lumo couldn't write notes this time. Please try again.");
      }
    } catch (generationError) {
      setError(generationError.message || "Unable to generate AI notes.");
    } finally {
      setIsGenerating(false);
    }
  };

  const removeNote = async (id) => {
    if (!(await confirmAction({ title: "Delete this note?", message: "This can't be undone." }))) return;
    try {
      await deleteNote(userId, id);
      setNotes((current) => current.filter((note) => note.id !== id));
    } catch (deleteError) {
      console.error("Unable to delete the note:", deleteError);
      setError("That note wasn't deleted. Check your connection and try again.");
    }
  };

  const downloadAllNotes = () => {
    if (notes.length === 0) return;
    const compiledText = notes
      .map((note) => `=== ${note.title} ===\nDate: ${new Date(note.created_at).toLocaleString()}\n\n${note.content}\n\n`)
      .join("\n");
    const blob = new Blob([compiledText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(topic || "session").replace(/[^a-z0-9]/gi, "_").toLowerCase()}_notes.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const dictation = useDictation({
    onError: setError,
    onFinish: async (text) => {
      try {
        await persistNote({
          title: `Voice note (${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})`,
          content: text,
          source: "user",
        });
      } catch (saveError) {
        console.error("Unable to save voice note:", saveError);
        setError("Your voice note couldn't be saved. Please try again.");
      }
    },
  });

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X className="h-4 w-4" /></button>
        </div>
      )}

      {dictation.isListening && (
        <p role="status" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
          {dictation.transcript || "Listening… speak your note, then press the microphone again to save it."}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">Keep key ideas close while you study.</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadAllNotes}
            disabled={notes.length === 0}
            aria-label="Download notes as text file"
            title="Download notes as text file"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
          </button>
          {dictation.isSupported && (
            <button
              type="button"
              onClick={() => {
                setError("");
                if (dictation.isListening) dictation.stop();
                else dictation.start();
              }}
              aria-label={dictation.isListening ? "Stop voice dictation" : "Start voice dictation"}
              title={dictation.isListening ? "Stop voice dictation" : "Start voice dictation"}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm transition ${
                dictation.isListening
                  ? "border-rose-500 bg-rose-500 text-white motion-safe:animate-pulse"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              <Mic className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowResourceOptions(true);
              void fetchResources();
            }}
            disabled={!studyId || isGenerating}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Sparkles className={`h-4 w-4 ${isGenerating ? "animate-pulse" : ""}`} />
            {isGenerating ? "Creating notes..." : "Create AI notes"}
          </button>
        </div>
      </div>

      <Modal
        isOpen={showResourceOptions}
        onClose={() => setShowResourceOptions(false)}
        title="Create AI notes"
        maxWidth="max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowResourceOptions(false)}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={generateAiNote}
              disabled={isGenerating || isLoadingResources || (useResources && resources.length > 0 && selectedResourceIds.length === 0)}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" /> Create notes
            </button>
          </div>
        }
      >
        <div>
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-slate-900 dark:text-slate-100">What kind of notes?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {NOTE_FORMATS.map((format, index) => (
                <label
                  key={format.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-violet-500 ${formatId === format.id ? "border-violet-600 bg-violet-50 dark:border-violet-400 dark:bg-violet-950/40" : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"} ${index === 0 ? "sm:col-span-2" : ""}`}
                >
                  <input type="radio" name="note-format" value={format.id} checked={formatId === format.id} onChange={() => setFormatId(format.id)} className="mt-1 accent-violet-700" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{format.label}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-600 dark:text-slate-400">{format.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-5 space-y-2">
            <legend className="mb-2 text-sm font-bold text-slate-900 dark:text-slate-100">What should Lumo use?</legend>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <input
                type="radio"
                name="note-resource-mode"
                checked={useResources}
                onChange={() => setUseResources(true)}
                className="mt-1 accent-violet-700"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">Use uploaded resources</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">Choose specific files or include all readable files.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <input
                type="radio"
                name="note-resource-mode"
                checked={!useResources}
                onChange={() => setUseResources(false)}
                className="mt-1 accent-violet-700"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">Do not use uploaded resources</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">Create notes from the session topic and existing notes only.</span>
              </span>
            </label>
          </fieldset>

          {useResources && (
            <div className="mt-4 max-h-52 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              {isLoadingResources ? (
                <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Checking uploaded resources...
                </p>
              ) : resources.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">No uploaded resources in this session.</p>
              ) : resources.map((resource) => (
                <label key={resource.id} className="flex cursor-pointer items-center gap-3 py-1 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={selectedResourceIds.includes(String(resource.id))}
                    onChange={(event) => setSelectedResourceIds((current) => (
                      event.target.checked
                        ? [...current, String(resource.id)]
                        : current.filter((id) => id !== String(resource.id))
                    ))}
                    className="h-4 w-4 accent-violet-700"
                  />
                  <span className="min-w-0 truncate">{resource.title || "Untitled resource"}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {isLoading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading notes...</p>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-800/40">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 shadow-sm dark:bg-slate-800 dark:text-slate-500">
            <FileText className="h-5 w-5" />
          </div>
          <p className="font-semibold text-slate-700 dark:text-slate-200">Your notes will live here</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{dictation.isSupported ? "Create notes with AI, or dictate them with the microphone." : "Create a clear, organized set of notes with AI."}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start gap-1 rounded-2xl border border-slate-200 bg-white p-2 transition-colors hover:border-violet-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-violet-700 motion-reduce:transition-none">
              <button
                type="button"
                onClick={() => navigate(`/courses/${studyId}/notes/${note.id}`)}
                className="group min-w-0 flex-1 rounded-xl p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <span className="block break-words text-base font-bold leading-6 text-slate-900 group-hover:text-violet-700 dark:text-slate-100 dark:group-hover:text-violet-300">{note.title}</span>
                <span className="mt-1 line-clamp-2 break-words text-sm leading-6 text-slate-600 dark:text-slate-400">{notePreview(note)}</span>
                <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {note.source === "ai" && (
                    <>
                      <span className="inline-flex items-center gap-1 font-semibold text-violet-700 dark:text-violet-300"><Sparkles className="h-3 w-3" aria-hidden="true" /> By Lumo</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{new Date(note.created_at).toLocaleDateString()}</span>
                  <span aria-hidden="true">·</span>
                  <span>{readingMinutes(note.content)} min read</span>
                  {note.waiting && <span className="font-semibold text-slate-700 dark:text-slate-200">· Waiting to be sent</span>}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${note.title}`}
                onClick={() => removeNote(note.id)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-slate-400 dark:hover:bg-red-950/40 motion-reduce:transition-none"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default NoteEditor;
