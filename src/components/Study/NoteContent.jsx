import React, { memo, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, ChevronDown, GraduationCap, HelpCircle, Lightbulb, List, PencilLine } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { rehypeNoteBlocks } from "../../lib/noteBlocks.js";

const MIN_SECTIONS_FOR_CONTENTS = 3;

const PANELS = {
  idea: { icon: Lightbulb, box: "bg-emerald-50 dark:bg-emerald-950/40", label: "text-emerald-800 dark:text-emerald-300" },
  definition: { icon: BookOpen, box: "bg-sky-50 dark:bg-sky-950/40", label: "text-sky-800 dark:text-sky-300" },
  example: { icon: PencilLine, box: "bg-violet-50 dark:bg-violet-950/40", label: "text-violet-800 dark:text-violet-300" },
  mistake: { icon: AlertTriangle, box: "bg-rose-50 dark:bg-rose-950/40", label: "text-rose-800 dark:text-rose-300" },
  tip: { icon: GraduationCap, box: "bg-amber-50 dark:bg-amber-950/40", label: "text-amber-900 dark:text-amber-300" },
  question: { icon: HelpCircle, box: "border border-slate-200 dark:border-slate-700", label: "text-slate-700 dark:text-slate-300" },
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

const Section = ({ node, children }) => (
  <h2
    id={node.properties.id}
    data-section={node.properties.dataSection}
    tabIndex={-1}
    className="mb-3 mt-10 scroll-mt-24 text-balance text-xl font-extrabold leading-snug text-slate-900 outline-none first:mt-0 dark:text-slate-100 md:text-2xl"
  >
    {children}
  </h2>
);

function Quote({ node, children }) {
  const panel = PANELS[node.properties?.dataPanel];
  if (!panel) return <blockquote className="my-5 border-l-2 border-slate-300 pl-4 text-slate-600 dark:border-slate-600 dark:text-slate-400">{children}</blockquote>;
  const Icon = panel.icon;
  return (
    <blockquote className={`my-5 rounded-2xl px-4 py-3.5 text-slate-800 dark:text-slate-200 md:px-5 md:py-4 ${panel.box}`}>
      <p className={`mb-1.5 flex items-center gap-2 text-sm font-bold ${panel.label}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {node.properties.dataLabel}
      </p>
      {children}
    </blockquote>
  );
}

const components = {
  h1: Section,
  h2: Section,
  h3: ({ children }) => <h3 className="mb-2 mt-7 text-lg font-bold text-slate-900 dark:text-slate-100">{children}</h3>,
  h4: ({ children }) => <h4 className="mb-2 mt-5 text-base font-bold text-slate-900 dark:text-slate-100">{children}</h4>,
  p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
  ul: ({ children, className }) => <ul className={`mb-4 space-y-1.5 last:mb-0 ${className?.includes("task-list") ? "list-none" : "list-disc pl-6 marker:text-emerald-600 dark:marker:text-emerald-400"}`}>{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="mb-4 list-decimal space-y-1.5 pl-6 marker:font-bold marker:text-emerald-700 last:mb-0 dark:marker:text-emerald-400">{children}</ol>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  strong: ({ children }) => <strong className="font-bold text-slate-900 dark:text-slate-100">{children}</strong>,
  hr: () => <hr className="my-8 border-slate-200 dark:border-slate-700" />,
  blockquote: Quote,
  details: ({ children }) => <details className="group mt-2 print:before:block print:before:text-sm print:before:font-bold print:before:content-['Answer']">{children}</details>,
  summary: () => (
    <summary className={`-ml-2 flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-emerald-700 hover:underline dark:text-emerald-300 print:hidden [&::-webkit-details-marker]:hidden ${FOCUS}`}>
      <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      <span className="group-open:hidden">Show answer</span>
      <span className="hidden group-open:inline">Hide answer</span>
    </summary>
  ),
  a: ({ href, children }) =>
    // Numbered links from a chat answer have nothing to open here.
    href?.startsWith("#source-") ? null : (
      <a href={href} target="_blank" rel="noopener noreferrer" className={`rounded font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-300 ${FOCUS}`}>{children}</a>
    ),
  pre: ({ children }) => (
    <pre className="my-5 overflow-x-auto rounded-xl bg-[#0d1211] p-4 text-sm leading-6 text-slate-100 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit">{children}</pre>
  ),
  code: ({ children }) => <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[0.875em] text-slate-900 dark:bg-slate-800 dark:text-slate-100">{children}</code>,
  // Focusable so that a wide table can be scrolled with the keyboard.
  table: ({ children }) => (
    <div role="region" aria-label="Table" tabIndex={0} className={`my-5 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 ${FOCUS}`}>
      <table className="w-full border-collapse text-left text-[0.9375rem] leading-6">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="bg-slate-100 px-4 py-2.5 align-bottom font-bold text-slate-900 dark:bg-slate-800 dark:text-slate-100">{children}</th>,
  td: ({ children }) => <td className="min-w-32 border-t border-slate-200 px-4 py-2.5 align-top dark:border-slate-700">{children}</td>,
};

function Contents({ sections }) {
  const open = (id) => {
    const heading = document.getElementById(id);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
    heading?.focus({ preventScroll: true });
  };
  return (
    <details className="group mb-7 rounded-2xl bg-slate-50 dark:bg-slate-800/50 print:hidden">
      <summary className={`flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 text-sm font-bold text-slate-800 dark:text-slate-200 [&::-webkit-details-marker]:hidden ${FOCUS}`}>
        <List className="h-4 w-4" aria-hidden="true" /> In this note
        <span className="font-medium text-slate-600 dark:text-slate-400">{sections.length} sections</span>
        <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <ol className="px-2 pb-2">
        {sections.map(({ id, title }) => (
          <li key={id}>
            <button type="button" onClick={() => open(id)} className={`min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-white hover:text-emerald-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-emerald-300 ${FOCUS}`}>{title}</button>
          </li>
        ))}
      </ol>
    </details>
  );
}

function NoteContent({ markdown }) {
  const contentRef = useRef(null);
  const [sections, setSections] = useState([]);

  useLayoutEffect(() => {
    setSections([...contentRef.current.querySelectorAll("[data-section]")].map((heading) => ({ id: heading.id, title: heading.dataset.section })));
  }, [markdown]);

  return (
    <>
      {sections.length >= MIN_SECTIONS_FOR_CONTENTS && <Contents sections={sections} />}
      <div
        ref={contentRef}
        data-note-content
        className="break-words text-base leading-7 text-slate-700 dark:text-slate-300 md:text-[1.0625rem] md:leading-8 [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1"
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[rehypeNoteBlocks, [rehypeKatex, { throwOnError: false, strict: false }]]}
          components={components}
        >
          {markdown}
        </ReactMarkdown>
      </div>
    </>
  );
}

export default memo(NoteContent);
