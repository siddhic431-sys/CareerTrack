import { BrandLogo } from './BrandLogo'
import { LockIcon } from './Icons'
import { ThemeSwitcher } from './ThemeSwitcher'

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="relative flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="absolute top-4 right-4">
        <ThemeSwitcher />
      </div>

      <div className="mx-auto w-full max-w-md">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
        </div>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          {children}
        </section>

        {footer && <div className="mt-5 text-center text-sm text-slate-600">{footer}</div>}

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
          <LockIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Protected by HttpOnly cookie sessions and CSRF verification.</span>
        </p>
      </div>
    </div>
  )
}
