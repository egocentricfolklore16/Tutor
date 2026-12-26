import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, RotateCcw } from "lucide-react";
import { SAMPLE_LESSONS, rememberSampleSubject } from "../../lib/sampleLessons.js";
import LegalLinks from "../Legal/LegalLinks";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2";
const PRIMARY = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-base font-bold text-white transition hover:bg-emerald-800 motion-reduce:transition-none ${FOCUS}`;
const SECONDARY = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800 transition hover:bg-slate-50 motion-reduce:transition-none ${FOCUS}`;

function Question({ question, number, total, onDone }) {
  const [tried, setTried] = useState([]);
  const headingRef = useRef(null);
  const nextRef = useRef(null);
  const last = question.options[tried.at(-1)];
  const solved = Boolean(last?.correct);

  useEffect(() => headingRef.current?.focus(), []);
  useEffect(() => {
    if (solved) nextRef.current?.focus();
  }, [solved]);

  return (
    <div>
      <p className="text-sm font-semibold text-slate-600">Question {number} of {total}</p>
      <h2 ref={headingRef} tabIndex={-1} className="mt-1 text-xl font-bold leading-snug text-slate-900 outline-none sm:text-2xl">{question.prompt}</h2>
      <div className="mt-5 grid gap-3" role="group" aria-label="Answers">
        {question.options.map((option, index) => {
          const wrong = tried.includes(index) && !option.correct;
          const right = solved && option.correct;
          return (
            <button
              key={option.text}
              type="button"
              disabled={solved || wrong}
              onClick={() => setTried((current) => [...current, index])}
              className={`flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left text-base font-semibold transition motion-reduce:transition-none ${FOCUS} ${
                right ? "border-emerald-600 bg-emerald-50 text-emerald-900" : wrong ? "border-slate-200 bg-slate-100 text-slate-600 line-through" : "border-slate-200 bg-white text-slate-900 enabled:hover:border-emerald-600"
              }`}
            >
              {option.text}
              {right && <Check className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />}
              {wrong && <span className="sr-only">(not this one)</span>}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className="mt-4 min-h-20">
        {last && (
          <p className={`rounded-xl p-4 text-base leading-7 ${solved ? "bg-emerald-50 text-emerald-950" : "bg-amber-50 text-amber-950"}`}>
            <strong>{solved ? "That's right. " : "Not quite. "}</strong>
            {solved ? question.explanation : last.feedback}
          </p>
        )}
      </div>
      {solved && (
        <button ref={nextRef} type="button" onClick={() => onDone(tried.length === 1)} className={`mt-4 w-full sm:w-auto ${PRIMARY}`}>
          {number === total ? "Finish" : "Next question"} <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** The first page a visitor sees: a real lesson, before any request for an account. */
export default function TryLesson() {
  const [lesson, setLesson] = useState(null);
  const [step, setStep] = useState(0);
  const [firstTry, setFirstTry] = useState(0);
  const doneRef = useRef(null);
  const finished = Boolean(lesson) && step === lesson.questions.length;

  useEffect(() => {
    if (finished) doneRef.current?.focus();
  }, [finished]);

  const start = (next) => {
    setLesson(next);
    setStep(0);
    setFirstTry(0);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-white text-slate-900">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-5 py-4">
        <span className="flex items-center gap-2 text-lg font-bold">
          <img src="/owl/lumo-pointing-small.webp" alt="" className="h-9 w-9 object-contain" /> Hyper Tutor
        </span>
        <Link to="/login" className={`inline-flex min-h-11 items-center rounded-xl px-3 font-semibold text-emerald-800 hover:underline ${FOCUS}`}>Log in</Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-10 pt-4 sm:pt-10">
        {!lesson && (
          <>
            <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">Learn one thing right now</h1>
            <p className="mt-3 max-w-xl text-lg leading-8 text-slate-700">Pick a short lesson with three questions. You don&apos;t need an account.</p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-3">
              {SAMPLE_LESSONS.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => start(item)} className={`flex min-h-24 w-full items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left transition hover:border-emerald-600 motion-reduce:transition-none ${FOCUS}`}>
                    <span>
                      <span className="block text-sm font-semibold text-emerald-800">{item.label}</span>
                      <span className="mt-1 block text-lg font-bold">{item.title}</span>
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-base text-slate-700">
              Ready to start? <Link to="/signup" className={`rounded font-bold text-emerald-800 underline ${FOCUS}`}>Create an account</Link>
            </p>
          </>
        )}

        {lesson && !finished && (
          <>
            <h1 className="text-sm font-bold text-emerald-800">{lesson.label}: {lesson.title}</h1>
            <p className="mb-7 mt-2 rounded-xl border-l-4 border-emerald-600 bg-slate-50 p-4 text-base leading-7 text-slate-800">{lesson.idea}</p>
            <Question
              key={`${lesson.id}-${step}`}
              question={lesson.questions[step]}
              number={step + 1}
              total={lesson.questions.length}
              onDone={(wasFirstTry) => {
                setFirstTry((count) => count + (wasFirstTry ? 1 : 0));
                setStep(step + 1);
                if (step + 1 === lesson.questions.length) rememberSampleSubject(lesson.subject);
              }}
            />
          </>
        )}

        {finished && (
          <>
            <h1 ref={doneRef} tabIndex={-1} className="text-3xl font-black tracking-tight outline-none sm:text-4xl">Lesson finished</h1>
            <p className="mt-3 text-lg leading-8 text-slate-700">You got {firstTry} of {lesson.questions.length} right on the first try.</p>
            <p className="mt-4 rounded-xl border-l-4 border-emerald-600 bg-slate-50 p-4 text-base leading-7"><strong>Remember:</strong> {lesson.takeaway}</p>
            <h2 className="mt-8 text-xl font-bold">Want to learn your own topics?</h2>
            <p className="mt-2 max-w-xl text-base leading-7 text-slate-700">With an account you can ask an AI tutor about any topic, make quizzes and flashcards, and see what you know. This sample was written by hand, and its result isn&apos;t saved.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/signup" className={PRIMARY}>Create a free account</Link>
              <button type="button" onClick={() => setLesson(null)} className={SECONDARY}><RotateCcw className="h-5 w-5" aria-hidden="true" /> Try another lesson</button>
            </div>
          </>
        )}
      </main>
      <LegalLinks className="mx-auto w-full max-w-3xl justify-center border-t border-slate-200 px-5 py-4 text-sm" />
    </div>
  );
}
