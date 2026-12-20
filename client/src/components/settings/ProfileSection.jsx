import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { AVATAR_COLOR_OPTIONS, EXPERIENCE_LEVELS } from '../../constants/settings'
import { isSafeHttpUrl } from '../../utils/format'
import { UserAvatar } from '../UserAvatar'

const inputCls = (hasError) =>
  `w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 ${
    hasError
      ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus-visible:ring-rose-500/20'
      : 'border-slate-200 bg-white focus:border-indigo-500 focus-visible:ring-indigo-500/20'
  }`

export function ProfileSection({ user, onSave }) {
  const [values, setValues] = useState(() => ({
    name: user?.name || '',
    headline: user?.headline || '',
    bio: user?.bio || '',
    location: user?.location || '',
    targetJobTitle: user?.targetJobTitle || '',
    experienceLevel: user?.experienceLevel || '',
    linkedinUrl: user?.linkedinUrl || '',
    githubUrl: user?.githubUrl || '',
    portfolioUrl: user?.portfolioUrl || '',
    avatarColor: user?.avatarColor || 'indigo',
  }))
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState({ type: '', message: '' })
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  const handleChange = (field) => (event) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }))
    setDirty(true)
    setStatus({ type: '', message: '' })
    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev }
        delete copy[field]
        return copy
      })
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return

    const nextErrors = {}
    if (values.name.trim().length < 2) nextErrors.name = 'Name must be at least 2 characters.'
    for (const urlKey of ['linkedinUrl', 'githubUrl', 'portfolioUrl']) {
      if (values[urlKey].trim() && !isSafeHttpUrl(values[urlKey].trim())) {
        nextErrors[urlKey] = 'URL must start with http:// or https://.'
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      setStatus({ type: 'error', message: 'Please fix the highlighted fields.' })
      return
    }

    setSaving(true)
    setStatus({ type: '', message: '' })
    try {
      await onSave({
        name: values.name.trim(),
        headline: values.headline.trim(),
        bio: values.bio.trim(),
        location: values.location.trim(),
        targetJobTitle: values.targetJobTitle.trim(),
        experienceLevel: values.experienceLevel,
        linkedinUrl: values.linkedinUrl.trim(),
        githubUrl: values.githubUrl.trim(),
        portfolioUrl: values.portfolioUrl.trim(),
        avatarColor: values.avatarColor,
      })
      setDirty(false)
      setStatus({ type: 'success', message: 'Profile saved successfully.' })
    } catch (err) {
      setStatus({ type: 'error', message: err?.message || 'Unable to save profile.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Profile</h2>
          <p className="text-xs text-slate-500">
            Update your personal details and customizable initials avatar.
          </p>
        </div>
        {dirty && (
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
            Unsaved changes
          </span>
        )}
      </div>

      {status.message && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            status.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {status.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {status.message}
        </div>
      )}

      {/* Avatar preview & color picker */}
      <div className="flex flex-col gap-4 rounded-xl bg-slate-50/70 p-4 sm:flex-row sm:items-center">
        <UserAvatar name={values.name} color={values.avatarColor} size="lg" />
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">Avatar color</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Avatar color">
            {AVATAR_COLOR_OPTIONS.map((c) => {
              const active = values.avatarColor === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={c.label}
                  onClick={() => {
                    setValues((prev) => ({ ...prev, avatarColor: c.id }))
                    setDirty(true)
                  }}
                  className={`h-7 w-7 rounded-full ${c.bg} transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    active ? 'scale-110 ring-2 ring-offset-2 ' + c.ring : 'hover:scale-105'
                  }`}
                />
              )
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="prof-name" className="mb-1 block text-xs font-medium text-slate-700">
            Full Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="prof-name"
            type="text"
            maxLength={80}
            value={values.name}
            onChange={handleChange('name')}
            className={inputCls(Boolean(errors.name))}
          />
          {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name}</p>}
        </div>

        <div>
          <label htmlFor="prof-email" className="mb-1 block text-xs font-medium text-slate-700">
            Email Address (read-only)
          </label>
          <input
            id="prof-email"
            type="email"
            readOnly
            value={user?.email || ''}
            className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Email changes require verified email ownership and are not enabled yet.
          </p>
        </div>

        <div>
          <label htmlFor="prof-headline" className="mb-1 block text-xs font-medium text-slate-700">
            Professional Headline
          </label>
          <input
            id="prof-headline"
            type="text"
            maxLength={120}
            value={values.headline}
            onChange={handleChange('headline')}
            placeholder="e.g., Full-Stack Engineer specializing in React & Node.js"
            className={inputCls(false)}
          />
        </div>

        <div>
          <label htmlFor="prof-location" className="mb-1 block text-xs font-medium text-slate-700">
            Location
          </label>
          <input
            id="prof-location"
            type="text"
            maxLength={120}
            value={values.location}
            onChange={handleChange('location')}
            placeholder="e.g., Bengaluru, India"
            className={inputCls(false)}
          />
        </div>

        <div>
          <label htmlFor="prof-target-title" className="mb-1 block text-xs font-medium text-slate-700">
            Target Job Title
          </label>
          <input
            id="prof-target-title"
            type="text"
            maxLength={120}
            value={values.targetJobTitle}
            onChange={handleChange('targetJobTitle')}
            placeholder="e.g., Senior Software Engineer"
            className={inputCls(false)}
          />
        </div>

        <div>
          <label htmlFor="prof-exp" className="mb-1 block text-xs font-medium text-slate-700">
            Experience Level
          </label>
          <select
            id="prof-exp"
            value={values.experienceLevel}
            onChange={handleChange('experienceLevel')}
            className={inputCls(false)}
          >
            {EXPERIENCE_LEVELS.map((lvl) => (
              <option key={lvl.value || 'none'} value={lvl.value}>
                {lvl.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="prof-bio" className="text-xs font-medium text-slate-700">
            Bio
          </label>
          <span className="text-[11px] text-slate-400 tabular-nums">{values.bio.length}/1000</span>
        </div>
        <textarea
          id="prof-bio"
          rows={3}
          maxLength={1000}
          value={values.bio}
          onChange={handleChange('bio')}
          placeholder="Brief summary of your background and goals…"
          className={`${inputCls(false)} resize-y`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ['linkedinUrl', 'LinkedIn URL', 'https://linkedin.com/in/...'],
          ['githubUrl', 'GitHub URL', 'https://github.com/...'],
          ['portfolioUrl', 'Portfolio URL', 'https://yoursite.com'],
        ].map(([key, label, placeholder]) => (
          <div key={key}>
            <label htmlFor={`prof-${key}`} className="mb-1 block text-xs font-medium text-slate-700">
              {label}
            </label>
            <input
              id={`prof-${key}`}
              type="url"
              maxLength={2048}
              value={values[key]}
              onChange={handleChange(key)}
              placeholder={placeholder}
              className={inputCls(Boolean(errors[key]))}
            />
            {errors[key] && <p className="mt-1 text-xs text-rose-600">{errors[key]}</p>}
          </div>
        ))}
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-w-[130px] items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save Profile'}
        </button>
      </div>
    </form>
  )
}
