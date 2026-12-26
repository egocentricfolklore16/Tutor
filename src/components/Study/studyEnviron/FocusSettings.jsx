import { FOCUS_CYCLES } from "../../../lib/focusCycle.js";
import { NOISES } from "../../../lib/focusSound.js";

const choice = (selected) => `inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-4 text-sm font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500 ${selected ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-700 hover:border-emerald-600 dark:border-slate-700 dark:text-slate-200"}`;

function Choices({ name, legend, hint, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-slate-900 dark:text-slate-100">{legend}</legend>
      {hint && <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.id} className={choice(option.id === value)}>
            <input type="radio" name={name} value={option.id} checked={option.id === value} onChange={() => onChange(option.id)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Breaks and sounds for this study session. */
function FocusSettings({ cycleId, onCycleChange, sound, onSoundChange }) {
  return (
    <div className="space-y-6">
      <Choices name="focus-cycle" legend="Breaks" hint="The study clock stops during a break, so only real study time counts." options={FOCUS_CYCLES} value={cycleId} onChange={onCycleChange} />
      <Choices name="focus-noise" legend="Background sound" hint="Stops when you pause or take a break." options={NOISES} value={sound.noise} onChange={(noise) => onSoundChange({ noise })} />
      {sound.noise !== "off" && (
        <label className="flex max-w-sm items-center gap-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Volume
          <input type="range" min="5" max="100" step="5" value={sound.volume} onChange={(event) => onSoundChange({ volume: Number(event.target.value) })} className="h-11 min-w-0 flex-1 accent-emerald-700 dark:accent-emerald-400" />
        </label>
      )}
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <input type="checkbox" checked={sound.chime} onChange={(event) => onSoundChange({ chime: event.target.checked })} className="h-5 w-5 accent-emerald-700 dark:accent-emerald-400" />
        Play a chime when a round or break ends
      </label>
    </div>
  );
}

export default FocusSettings;
