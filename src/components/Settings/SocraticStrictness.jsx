import { AlertCircle, Check } from "lucide-react";
import { useAITutor } from "../../app/AITutorContext";
import { TUTOR_MODES } from "../../lib/tutorModes";

export default function SocraticStrictness() {
  const { strictness, updateStrictness, strictnessSaveStatus, strictnessError } = useAITutor();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">How Lumo helps you</h3>
        {strictnessSaveStatus === "saved" && (
          <span role="status" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Saved
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        {TUTOR_MODES.map((option) => {
          const isSelected = strictness === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => updateStrictness(option.value)}
              className={`rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none ${
                isSelected
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
                  : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              }`}
            >
              <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{option.label}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-400">{option.description}</span>
            </button>
          );
        })}
      </div>

      {strictnessSaveStatus === "error" && (
        <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-400">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          {strictnessError}
        </p>
      )}
    </div>
  );
}
