import { useContext } from 'react'
import { ThemeContext } from '../context/themeContextInstance'

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}

export function useChartTheme() {
  const { isDark } = useTheme()
  return isDark
    ? {
        grid: '#1e293b',
        axis: '#94a3b8',
        tooltipBg: '#1e293b',
        tooltipBorder: '#334155',
        tooltipText: '#f1f5f9',
      }
    : {
        grid: '#e2e8f0',
        axis: '#64748b',
        tooltipBg: '#ffffff',
        tooltipBorder: '#e2e8f0',
        tooltipText: '#0f172a',
      }
}
