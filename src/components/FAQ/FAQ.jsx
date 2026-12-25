import { useMemo, useState } from "react";
import { ChevronDown, HelpCircle, Search } from "lucide-react";
import PageContainer from "../common/PageContainer";
import { useGuide } from "../../features/guide/useGuide";

const faqs = [
  ["Getting started", "What is Hyper Tutor?", "Hyper Tutor is a learning companion that combines planning, AI tutoring, active recall, progress tracking, and study resources in one workspace."],
  ["Getting started", "How do I complete onboarding?", "Answer each onboarding step, then select Start learning. Your answers are saved to your private learning profile and used to personalize the app."],
  ["Getting started", "Can I change my onboarding answers?", "Yes. Open Settings to update your profile preferences. Your planner and recommendations will use the updated information."],
  ["Getting started", "What happens after I confirm my email?", "You are sent to the onboarding flow. Once it is complete, Hyper Tutor takes you to your dashboard."],
  ["Getting started", "Can I use Hyper Tutor as a working professional?", "Yes. Choose Lifelong learner or Working professional during onboarding so your goals and flexible routine can guide recommendations."],
  ["Account", "How do I change my profile picture?", "Open Settings, choose an image, and select Save picture. Your new picture then appears everywhere your profile is shown."],
  ["Account", "What image types are supported?", "Most browser-supported image formats are accepted. Images must be smaller than 5 MB."],
  ["Account", "Who can see my profile picture?", "Signed-in Hyper Tutor learners can see it next to your name in places like Community, chats and leaderboards. It is not visible to people who are signed out."],
  ["Account", "How do I sign out?", "Select Log out beneath New Course in the sidebar."],
  ["Account", "What if I forget my password?", "Select Forgot password on the login page, enter your email, and follow the reset link."],
  ["Study planning", "What is the Planner for?", "Planner helps you schedule study sessions, assignments, reviews, deadlines, recurring work, and time blocks."],
  ["Study planning", "How does Hyper Tutor choose my planner subjects?", "The planner uses the subjects selected during onboarding. You can still choose from the available subject list when creating a session."],
  ["Study planning", "Does my preferred study time affect sessions?", "Yes. Your preferred time supplies a useful starting time for new planner sessions."],
  ["Study planning", "How should I choose weekly study hours?", "Choose the time you can consistently protect. A realistic routine is more useful than an ambitious plan you cannot maintain."],
  ["Study planning", "Can I study on multiple days?", "Yes. Select every day that works for you during onboarding, then use recurring sessions or time blocks in Planner."],
  ["Courses", "How do I create a course?", "Select New Course in the sidebar or open Courses and choose the create-course action."],
  ["Courses", "What can I track in a course?", "You can track the subject, topic, status, date, start time, duration, notes, flashcards, resources, and course activity."],
  ["Courses", "What is the Pomodoro timer?", "It breaks focused work into timed intervals with short breaks, helping you sustain attention without losing track of time."],
  ["Courses", "What are active-recall tools?", "Notes, flashcards, and practice questions help you retrieve knowledge instead of only rereading it."],
  ["Courses", "Can I attach resources to a course?", "Yes. Upload resources from the study environment. They are associated with that course and stored in your private resource library."],
  ["AI tutor", "What can the AI tutor help with?", "Ask for explanations, step-by-step guidance, study plans, examples, summaries, or practice questions for your current topic."],
  ["AI tutor", "Will the AI tutor do my work for me?", "It is designed to guide understanding. Ask for hints or a walkthrough first, and use its answers to check your own reasoning."],
  ["AI tutor", "How does my learning style affect AI help?", "Your selected learning style helps shape suggested study activities, such as visual review, practice, step-by-step explanations, or conversation."],
  ["AI tutor", "Can I ask follow-up questions?", "Yes. Continue the conversation with clarifying questions, examples, or a request to explain the idea in a different way."],
  ["Progress", "What does the Progress page show?", "It summarizes completed time, sessions, plan completion, resources, study days, and subject activity."],
  ["Progress", "How is plan completion calculated?", "Hyper Tutor compares recorded study time with the total duration of your planned sessions."],
  ["Progress", "Why is my dashboard empty?", "Create a course or resource first. New accounts start with an empty activity history so your progress reflects your own work."],
  ["Privacy and access", "Who can access my study data?", "Your account is scoped to your own profile, sessions, notes, flashcards, and resources through Supabase access policies."],
  ["Privacy and access", "What accessibility preferences can I select?", "You can select screen reader support, text-to-speech, high contrast, larger text, or None during onboarding."],
  ["Privacy and access", "Can I use Hyper Tutor with a screen reader?", "The app includes accessibility preferences and semantic controls. Select Screen reader in onboarding and report any issue through support."],
];

function FAQ() {
  const guide = useGuide();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [openQuestion, setOpenQuestion] = useState(0);
  const categories = ["All", ...new Set(faqs.map(([itemCategory]) => itemCategory))];
  const filteredFaqs = useMemo(() => faqs.filter(([itemCategory, question, answer]) => {
    const matchesCategory = category === "All" || itemCategory === category;
    const text = `${question} ${answer}`.toLowerCase();
    return matchesCategory && text.includes(query.toLowerCase().trim());
  }), [category, query]);

  return (
    <PageContainer maxWidth="max-w-4xl">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-100 dark:bg-emerald-950/60 p-3 text-emerald-700 dark:text-emerald-400">
            <HelpCircle size={25} />
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">Support center</p>
            <h1 className="text-3xl font-bold">Frequently Asked Questions</h1>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-slate-600 dark:text-slate-400">Find clear answers about your account, study routine, AI tutor, progress, and privacy.</p>
        <button type="button" onClick={() => guide.setOpenMenu(true)} className="mt-4 min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white">Tour and tips</button>

        <label className="relative mt-8 block">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" size={19} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search questions"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 py-3 pl-12 pr-4 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 dark:focus:ring-emerald-900/50"
          />
        </label>

        <nav
          className="mt-4 mb-6 flex w-full gap-2 overflow-x-auto rounded-2xl bg-slate-100 p-2 dark:bg-slate-900"
          aria-label="FAQ question groups"
        >
          {categories.map((itemCategory) => (
            <button
              key={itemCategory}
              type="button"
              onClick={() => setCategory(itemCategory)}
              className={`flex min-h-11 shrink-0 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none ${
                category === itemCategory
                  ? "bg-emerald-600 text-white dark:bg-emerald-500"
                  : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              }`}
            >
              {itemCategory}
            </button>
          ))}
        </nav>

        <div className="mt-6 space-y-3">
          {filteredFaqs.length ? (
            filteredFaqs.map(([itemCategory, question, answer]) => {
              const isOpen = openQuestion === question;
              return (
                <article key={question} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenQuestion(isOpen ? null : question)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
                  >
                    <span className="text-slate-900 dark:text-slate-100">
                      <span className="mr-3 text-xs font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">{itemCategory}</span>
                      {question}
                    </span>
                    <ChevronDown size={19} className={`shrink-0 transition-transform duration-300 ${isOpen ? "rotate-180 text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`} />
                  </button>
                  <div className={`faq-answer ${isOpen ? "faq-answer-open" : ""}`}>
                    <p className="border-t border-slate-100 dark:border-slate-800 px-5 pb-5 pt-4 leading-7 text-slate-600 dark:text-slate-300">{answer}</p>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-slate-500 dark:text-slate-400">
              No questions matched your search.
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Showing {filteredFaqs.length} of {faqs.length} questions
        </p>
    </PageContainer>
  );
}

export default FAQ;
