export function BrandLogo({ size = 'md', showWordmark = true, className = '' }) {
  const iconClass =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8'

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        fill="none"
        className={`${iconClass} shrink-0`}
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" className="fill-indigo-600 dark:fill-indigo-500" />
        <path
          d="M8 21L13.5 15.5L17.5 19.5L24 11"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.5 11H24V15.5"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Career<span className="text-indigo-600 dark:text-indigo-400">Track</span>
        </span>
      )}
    </span>
  )
}
