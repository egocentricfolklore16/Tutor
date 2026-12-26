import { Maximize2, Minimize2, Pause, Play, X } from "lucide-react";

const iconButton = "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-200 dark:hover:bg-slate-800";

/** The only bar left in focus mode: what you are studying, the time left, and the way out. */
function FocusBar({ topic, goal, clock, isBreak, showClock, percent, isStudying, mainLabel, onMain, isFullscreen, onToggleFullscreen, onExit }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-1 px-3 sm:gap-2 sm:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold text-slate-900 dark:text-white">{topic}</h1>
          {goal && <p className="truncate text-xs text-slate-600 dark:text-slate-300">Goal: {goal}</p>}
        </div>
        {showClock && (
          <>
            <p role="timer" aria-live="off" className="text-lg font-black tabular-nums text-slate-900 dark:text-white">
              {isBreak && <span className="mr-1 text-xs font-semibold">Break</span>}{clock}
            </p>
            <button type="button" onClick={onMain} aria-label={mainLabel} title={mainLabel} className={iconButton}>
              {isStudying ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}
              {isBreak && <span className="hidden sm:inline">{mainLabel}</span>}
            </button>
          </>
        )}
        {onToggleFullscreen && (
          <button type="button" onClick={onToggleFullscreen} aria-label={isFullscreen ? "Leave full screen" : "Full screen"} title={isFullscreen ? "Leave full screen" : "Full screen"} className={iconButton}>
            {isFullscreen ? <Minimize2 className="h-5 w-5" aria-hidden="true" /> : <Maximize2 className="h-5 w-5" aria-hidden="true" />}
          </button>
        )}
        <button type="button" onClick={onExit} aria-label="Exit focus mode" className={iconButton}>
          <X className="h-5 w-5" aria-hidden="true" /><span className="hidden sm:inline">Exit focus</span>
        </button>
      </div>
      <div aria-hidden="true" className="h-1 bg-slate-100 dark:bg-slate-800">
        <div className={`h-full ${isBreak ? "bg-amber-500" : "bg-emerald-600 dark:bg-emerald-400"}`} style={{ width: `${percent}%` }} />
      </div>
    </header>
  );
}

export default FocusBar;
