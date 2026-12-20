/* CareerTrack CSP-compatible theme initializer (external same-origin script, no unsafe-inline).
 * Stores ONLY non-sensitive appearance preference ("light" | "dark" | "system"). */
(function () {
  try {
    var raw = window.localStorage.getItem('ct-appearance')
    var mode = raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system'
    var prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    var resolved = mode === 'dark' || (mode === 'system' && prefersDark) ? 'dark' : 'light'
    var root = document.documentElement
    root.classList.toggle('dark', resolved === 'dark')
    root.setAttribute('data-theme', resolved)
    root.style.colorScheme = resolved
  } catch {
    // Gracefully fall back to system/light if storage is unavailable
  }
})()
