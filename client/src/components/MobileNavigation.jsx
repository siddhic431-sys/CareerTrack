import { useEffect } from 'react'
import { Sidebar } from './Sidebar'

export function MobileNavigation({ open, onClose, user, onLogout }) {
  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-40 flex lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <button
        type="button"
        aria-label="Close navigation backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
      />
      <div className="relative z-10 w-64 max-w-[82vw] border-r border-slate-200 bg-white shadow-xl">
        <Sidebar isMobile onCloseMobile={onClose} user={user} onLogout={onLogout} />
      </div>
    </div>
  )
}
