/** The heading at the top of a page: its name, one line about it, and an optional action beside it. */
function PageHeader({ title, description, children, className = "mb-6" }) {
  return (
    <header className={`flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">{description}</p>}
      </div>
      {children}
    </header>
  );
}

export default PageHeader;
