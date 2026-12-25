/** The standard white panel. Pass `as="section"` with a label when it is a landmark. */
function Card({ as: Tag = "div", className = "", ...props }) {
  return <Tag className={`rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5 ${className}`} {...props} />;
}

export default Card;
