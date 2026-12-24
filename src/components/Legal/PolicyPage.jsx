import ReactMarkdown from "react-markdown";
import { Link } from "react-router-dom";
import LegalLinks from "./LegalLinks";

function PolicyPage({ title, markdown }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm sm:p-6">
          <p className="text-sm font-black uppercase tracking-wide text-amber-900">
            Draft - not yet approved
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-amber-950">
            This policy is a draft and has not been approved. Bracketed placeholders are intentionally
            left visible; do not rely on this draft as a final policy.
          </p>
          <LegalLinks className="mt-3" />
        </header>

        <article className="rounded-2xl border border-slate-200 bg-white px-5 py-7 shadow-sm sm:px-10 sm:py-10">
          <ReactMarkdown
            components={{
              h1: ({ children }) => (
                <h2 className="mb-5 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
                  {children}
                </h2>
              ),
              h2: ({ children }) => (
                <h2 className="mb-4 mt-9 border-b border-slate-200 pb-2 text-xl font-bold text-slate-900 first:mt-0">
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="mb-3 mt-6 text-lg font-bold text-slate-900">{children}</h3>
              ),
              p: ({ children }) => (
                <p className="mb-4 text-sm leading-7 text-slate-700 sm:text-base">{children}</p>
              ),
              ul: ({ children }) => (
                <ul className="mb-5 list-disc space-y-2 pl-6 text-sm leading-7 text-slate-700 sm:text-base">
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol className="mb-5 list-decimal space-y-2 pl-6 text-sm leading-7 text-slate-700 sm:text-base">
                  {children}
                </ol>
              ),
              li: ({ children }) => <li className="pl-1">{children}</li>,
              strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
              hr: () => <hr className="my-8 border-slate-200" />,
            }}
          >
            {markdown}
          </ReactMarkdown>
        </article>

        <footer className="mt-6 flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <Link
            to="/signup"
            className="min-h-11 inline-flex w-fit items-center font-semibold text-emerald-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            Back to Hyper Tutor
          </Link>
          <LegalLinks />
        </footer>
      </div>
    </main>
  );
}

export default PolicyPage;
