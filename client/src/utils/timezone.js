import { COMMON_TIMEZONES } from '../constants/interviews.js'

export const getBrowserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export const getAvailableTimeZones = (extraTz) => {
  const detected = getBrowserTimeZone()
  const list = [detected, ...COMMON_TIMEZONES]
  if (extraTz) list.unshift(extraTz)
  return [...new Set(list.filter(Boolean))]
}

export const getZonedParts = (value, timeZone) => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null

  const parts = {}
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number.parseInt(part.value, 10)
    }
  }
  if (parts.hour === 24) parts.hour = 0
  return parts
}

const pad2 = (n) => String(n).padStart(2, '0')

export const getDateKeyInTimeZone = (value, timeZone) => {
  const p = getZonedParts(value, timeZone)
  if (!p) return ''
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}

export const getTimeInputInTimeZone = (value, timeZone) => {
  const p = getZonedParts(value, timeZone)
  if (!p) return ''
  return `${pad2(p.hour)}:${pad2(p.minute)}`
}

export const formatInterviewDate = (value, timeZone, dateFormat = 'MMM d, yyyy') => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  if (dateFormat === 'yyyy-MM-dd') {
    const p = getZonedParts(date, timeZone)
    return p ? `${p.year}-${pad2(p.month)}-${pad2(p.day)}` : '—'
  }
  if (dateFormat === 'dd/MM/yyyy') {
    const p = getZonedParts(date, timeZone)
    return p ? `${pad2(p.day)}/${pad2(p.month)}/${p.year}` : '—'
  }
  if (dateFormat === 'MM/dd/yyyy') {
    const p = getZonedParts(date, timeZone)
    return p ? `${pad2(p.month)}/${pad2(p.day)}/${p.year}` : '—'
  }
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(date)
}

export const formatInterviewTime = (value, timeZone, timeFormat = '12h') => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(timeFormat === '24h' ? 'en-GB' : 'en-US', {
    hour: timeFormat === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hour12: timeFormat !== '24h',
    timeZone,
  }).format(date)
}

export const formatDurationMinutes = (startAt, endAt) => {
  const start = new Date(startAt).getTime()
  const end = new Date(endAt).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return '—'
  const totalMin = Math.round((end - start) / 60000)
  if (totalMin < 60) return `${totalMin} min`
  const hrs = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`
}

export const formatCountdown = (startAt, nowMs) => {
  const diffMs = new Date(startAt).getTime() - nowMs
  if (Number.isNaN(diffMs)) return ''
  if (diffMs <= 0) return 'Started / past'

  const totalMin = Math.floor(diffMs / 60000)
  if (totalMin < 60) return `In ${Math.max(1, totalMin)}m`
  const totalHours = Math.floor(totalMin / 60)
  if (totalHours < 24) {
    const remMin = totalMin % 60
    return remMin > 0 ? `In ${totalHours}h ${remMin}m` : `In ${totalHours}h`
  }
  const days = Math.floor(totalHours / 24)
  const remHours = totalHours % 24
  return remHours > 0 ? `In ${days}d ${remHours}h` : `In ${days}d`
}

export const getStartOfCalendarWeek = (dateKey) => {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const day = dt.getUTCDay() // 0 Sun .. 6 Sat
  dt.setUTCDate(dt.getUTCDate() - day)
  return dt.toISOString().slice(0, 10)
}

export const addDaysToDateKey = (dateKey, days) => {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}
