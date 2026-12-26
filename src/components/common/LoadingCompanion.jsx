import { Lightbulb, Loader2 } from "lucide-react";
import { useState } from "react";

const riddles = [
  "I have keys but no locks, and space but no room. What am I?",
  "What has many pages but cannot tell a story on its own?",
  "I get smaller every time I help you learn. What am I?",
  "What can travel around the world while staying in one corner?",
  "I am full of holes, but I can still hold water. What am I?",
  "What has a head and a tail but no body?",
  "What gets wetter the more it dries?",
];

function LoadingCompanion({ message = "Getting your study space ready..." }) {
  const [riddle] = useState(() => riddles[Math.floor(Math.random() * riddles.length)]);

  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl bg-white px-6 py-10 text-center shadow-surface dark:bg-[#14171c]">
      <img src="/owl/lumo-pointing-small.webp" alt="" className="h-20 w-20 object-contain" />
      <div className="flex items-center gap-2" role="status">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600 motion-reduce:animate-none dark:text-emerald-400" aria-hidden="true" />
        <p className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
      </div>
      <div className="w-64 max-w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-xs font-semibold leading-5 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
        <span className="mb-1 flex items-center gap-1 text-amber-700 dark:text-amber-400">
          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" /> Riddle while you wait
        </span>
        {riddle}
      </div>
    </div>
  );
}

export default LoadingCompanion;
