import React, { memo, useEffect, useId, useMemo, useState } from "react";
import {
  AlertCircle,
  Ban,
  BookOpen,
  Calendar,
  Check,
  Copy,
  FileText,
  Flag,
  HelpCircle,
  Layers,
  ListTodo,
  RefreshCw,
  Target,
} from "lucide-react";
import Avatar from "../../common/Avatar";
import LumoAvatar from "../../common/LumoAvatar";
import InlineTutorFeedback from "../../Feedback/InlineTutorFeedback";
import TypewriterText from "./TypewriterText";
import SourceList from "./SourceList";
import ProposalCards from "./ProposalCards";
import { sanitizeUrl } from "../../../lib/communityChat";
import { messageProposals } from "../../../lib/scheduleProposals.js";
import { citedNumber, copyableAnswer, messageSources, sourceName } from "../../../lib/aiTutor.js";

// Answers already typed out once. Reopening the panel must not type them again.
const typedMessageIds = new Set();

const ACTIONS = {
  quiz: { icon: HelpCircle, button: "Start quiz" },
  flashcards: { icon: Layers, button: "Open flashcards" },
  note: { icon: FileText, button: "Open notes" },
  resource: { icon: BookOpen, button: "Open resources" },
  scheduled_session: { icon: Calendar, button: "Open planner" },
  deadline: { icon: Flag, button: "Open planner" },
  time_block: { icon: Ban, button: "Open planner" },
  study_plan: { icon: ListTodo },
  knowledge_gap: { icon: Target },
};

const ICON_BUTTON =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white motion-reduce:transition-none";

const ANSWER_TEXT =
  "min-w-0 break-words text-sm leading-6 text-slate-700 dark:text-slate-200 [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1";

function CopyButton({ text, label, className, showText = false }) {
  const [status, setStatus] = useState("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch (error) {
      console.error("Copy failed:", error);
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 1500);
  };
  const caption = status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : "Copy";
  return (
    <button type="button" onClick={copy} aria-label={status === "idle" ? label : caption} title={caption} className={className}>
      {status === "copied" ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
      {showText && caption}
    </button>
  );
}

function ActionCard({ action, onActionExecute }) {
  const config = ACTIONS[action.type];
  if (!config) return null;
  const Icon = config.icon;
  const failed = action.status === "error";
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3 text-sm ${
        failed
          ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          : "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
      }`}
    >
      <Icon className="h-5 w-5 shrink-0 opacity-80" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-40 break-words font-medium">{action.summary}</span>
      {!failed && config.button && onActionExecute && (
        <button
          type="button"
          onClick={() => onActionExecute(action)}
          className="inline-flex min-h-10 items-center rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none"
        >
          {config.button}
        </button>
      )}
    </div>
  );
}

const markdownComponents = {
  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  h1: ({ children }) => <h3 className="mb-2 mt-4 text-base font-bold text-slate-950 first:mt-0 dark:text-white">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-2 mt-4 text-base font-bold text-slate-950 first:mt-0 dark:text-white">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-2 mt-3 text-sm font-bold text-slate-950 first:mt-0 dark:text-white">{children}</h4>,
  strong: ({ children }) => <strong className="font-semibold text-slate-950 dark:text-white">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="mb-3 border-l-2 border-emerald-500 pl-3 text-slate-600 last:mb-0 dark:text-slate-300">{children}</blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={sanitizeUrl(href)}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-emerald-700 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-emerald-300"
    >
      {children}
    </a>
  ),
  // Fenced blocks arrive as <pre><code>. Bare <code> is always inline.
  pre: ({ node }) => {
    const code = node?.children?.[0];
    const value = (code?.children || []).map((child) => child.value || "").join("").replace(/\n$/, "");
    const language = (code?.properties?.className || []).map(String).find((name) => name.startsWith("language-"));
    return (
      <div className="my-3 overflow-hidden rounded-xl bg-[#0d1211] text-slate-100">
        <div className="flex items-center justify-between bg-white/5 pl-3 pr-1 text-xs text-slate-300">
          <span>{language?.replace("language-", "") || "code"}</span>
          <CopyButton
            text={value}
            label="Copy code"
            showText
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
          />
        </div>
        <pre className="overflow-x-auto !border-0 !bg-transparent p-3 text-[13px] leading-5"><code>{value}</code></pre>
      </div>
    );
  },
  code: ({ children }) => (
    <code className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-900 dark:bg-slate-800 dark:text-slate-100">{children}</code>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="bg-slate-100 px-3 py-2 font-semibold dark:bg-slate-800">{children}</th>,
  td: ({ children }) => <td className="border-t border-slate-200 px-3 py-2 align-top dark:border-slate-700">{children}</td>,
};

/** Links such as [1](#source-1) become small numbers that open the matching passage under the answer. */
function withCitations(sources, onOpen) {
  const Link = markdownComponents.a;
  return {
    ...markdownComponents,
    a: ({ href, children }) => {
      const number = citedNumber(href);
      if (!number) return <Link href={href}>{children}</Link>;
      const source = sources.find((item) => item.n === number);
      if (!source) return null;
      return (
        <button
          type="button"
          onClick={() => onOpen(number)}
          aria-label={`Source ${number}: ${sourceName(source)}`}
          title={sourceName(source)}
          className="mx-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-emerald-100 px-1 align-baseline text-xs font-semibold text-emerald-900 hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {number}
        </button>
      );
    },
  };
}

// Sources arrive with the finished answer, so their numbers stay hidden until then.
const liveComponents = withCitations([], () => {});

/** The answer so far, while Lumo is still writing it. */
export function LiveAnswer({ text, onTick }) {
  useEffect(() => { onTick(); }, [text, onTick]);
  return (
    <div className="flex gap-3">
      <LumoAvatar size="xs" state="thinking" className="mt-1" />
      <div className={`flex-1 ${ANSWER_TEXT}`}>
        <TypewriterText text={text} shouldAnimate={false} isPartial components={liveComponents} />
      </div>
    </div>
  );
}

function ChatMessage({
  message,
  isLast,
  canRegenerate,
  onRetry,
  onRegenerate,
  onActionExecute,
  onAnswerProposals,
  onPrompt,
  onTick,
  user,
  userId,
  conversationId,
  reducedMotion,
}) {
  const [shouldType] = useState(() => Boolean(message.isNew) && !message.wasShownLive && !typedMessageIds.has(message.id));

  const [openSource, setOpenSource] = useState(null);
  const sourceIds = useId();
  const sources = useMemo(() => messageSources(message), [message]);
  const components = useMemo(() => withCitations(sources, (number) => {
    setOpenSource(number);
    document.getElementById(`${sourceIds}-${number}`)?.focus();
  }), [sources, sourceIds]);

  if (message.sender === "user") {
    return (
      <div className="flex justify-end gap-3">
        <div className="min-w-0 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-emerald-600 px-4 py-2.5 text-sm leading-6 text-white">
          <span className="sr-only">You said: </span>
          {message.text}
        </div>
        <span aria-hidden="true"><Avatar src={user?.avatar} name={user?.name} size="sm" /></span>
      </div>
    );
  }

  if (message.isError) {
    return (
      <div role="alert" className="flex gap-3">
        <AlertCircle className="mt-2.5 h-6 w-6 shrink-0 text-rose-500" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <span className="min-w-0 flex-1 basis-40">{message.text}</span>
          <button
            type="button"
            onClick={() => onRetry(message)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 motion-reduce:transition-none"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    );
  }

  const actions = (message.actions || []).filter((action) => !["sources", "proposal"].includes(action.type));
  const proposals = messageProposals(message);
  return (
    <div className="group flex gap-3">
      <LumoAvatar size="xs" state="replied" className="mt-1" />
      <div className="min-w-0 flex-1">
        <div className={ANSWER_TEXT}>
          <span className="sr-only">Lumo said: </span>
          <TypewriterText
            text={message.text}
            shouldAnimate={shouldType}
            onComplete={() => typedMessageIds.add(message.id)}
            onTick={onTick}
            reducedMotion={reducedMotion}
            components={components}
          />
        </div>

        {sources.length > 0 && <SourceList sources={sources} openSource={openSource} onToggle={setOpenSource} idPrefix={sourceIds} />}

        {actions.length > 0 && (
          <div className="mt-3 space-y-2">
            {actions.map((action, index) => <ActionCard key={index} action={action} onActionExecute={onActionExecute} />)}
          </div>
        )}

        {proposals.length > 0 && (
          <ProposalCards changes={proposals} onAnswer={onAnswerProposals} onOpenPlanner={() => onActionExecute({ type: "scheduled_session" })} />
        )}

        {message.eventType === "quiz_finished" && isLast && (
          <button
            type="button"
            onClick={() => onPrompt("Let's go through the questions I missed.")}
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 motion-reduce:transition-none"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            Review my mistakes
          </button>
        )}

        {/* Hover-only controls would be unreachable on touch screens, so they always show there and on the latest reply. */}
        <div className={`-ml-2 mt-1 flex flex-wrap items-center transition-opacity motion-reduce:transition-none ${isLast ? "" : "md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"}`}>
          <CopyButton text={copyableAnswer(message)} label="Copy answer" className={ICON_BUTTON} />
          {canRegenerate && (
            <button type="button" aria-label="Try a different answer" title="Try a different answer" onClick={onRegenerate} className={ICON_BUTTON}>
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
          {userId && !message.isEvent && (
            <InlineTutorFeedback messageId={message.id} userId={userId} context={{ conversation_id: conversationId }} buttonClassName={ICON_BUTTON} />
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(ChatMessage);
