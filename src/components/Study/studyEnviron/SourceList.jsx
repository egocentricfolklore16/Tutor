import { useState } from "react";
import { ChevronDown } from "lucide-react";
import supabase from "../../../lib/supabase";
import ResourcePreviewModal from "../../common/ResourcePreviewModal";
import { sourceName } from "../../../lib/aiTutor.js";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70";

/** The passages an answer is based on, so a student can check the tutor against their own material. */
function SourceList({ sources, openSource, onToggle, idPrefix }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);

  const openFile = async (source) => {
    setError(null);
    const { data, error: loadError } = await supabase.from("session_resources").select("*").eq("id", source.resource_id).maybeSingle();
    if (loadError) setError({ n: source.n, text: "This file couldn't be opened. Please try again." });
    else if (!data) setError({ n: source.n, text: "This file has been deleted." });
    else setPreview({ ...data, page: source.page });
  };

  return (
    <section aria-label="Sources" className="mt-3">
      <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">From your materials</h4>
      <ol className="mt-1 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
        {sources.map((source) => {
          const isOpen = openSource === source.n;
          return (
            <li key={source.n}>
              <button
                type="button"
                id={`${idPrefix}-${source.n}`}
                aria-expanded={isOpen}
                onClick={() => onToggle(isOpen ? null : source.n)}
                className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm text-slate-800 dark:text-slate-100 ${FOCUS}`}
              >
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">{source.n}</span>
                <span className="min-w-0 flex-1 break-words">{sourceName(source)}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="px-3 pb-3">
                  {source.kind === "image" && <p className="mb-1 text-xs text-slate-600 dark:text-slate-300">Lumo read this from your picture, so check it against the original.</p>}
                  <blockquote className="max-h-52 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-emerald-500 pl-3 text-sm leading-6 text-slate-700 dark:text-slate-200" tabIndex={0} aria-label={`Passage from ${sourceName(source)}`}>
                    {source.excerpt}
                  </blockquote>
                  {source.resource_id && (
                    <button type="button" onClick={() => openFile(source)} className={`mt-1 min-h-11 rounded-lg text-sm font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300 ${FOCUS}`}>
                      Open file{source.page ? ` at page ${source.page}` : ""}
                    </button>
                  )}
                  {error?.n === source.n && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error.text}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {preview && <ResourcePreviewModal resource={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

export default SourceList;
