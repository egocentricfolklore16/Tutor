import { Link } from "react-router-dom";

function LegalLinks({ className = "" }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`}>
      <Link
        to="/terms"
        className="min-h-11 inline-flex items-center text-emerald-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300"
      >
        Terms of Service
      </Link>
      <Link
        to="/privacy"
        className="min-h-11 inline-flex items-center text-emerald-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300"
      >
        Privacy Policy
      </Link>
    </nav>
  );
}

export default LegalLinks;
