import { useMemo, useState } from 'react'
import { getInterviewStatusStyle } from '../../constants/interviews'
import {
  addDaysToDateKey,
  formatInterviewTime,
  getDateKeyInTimeZone,
  getZonedParts,
} from '../../utils/timezone'

const HOUR_HEIGHT = 48
const START_HOUR = 6
const END_HOUR = 22

function assignLanes(events) {
  const sorted = [...events].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
  const clusters = []

  for (const ev of sorted) {
    let placed = false
    for (const cluster of clusters) {
      if (ev.startMin < cluster.end) {
        cluster.events.push(ev)
        cluster.end = Math.max(cluster.end, ev.endMin)
        placed = true
        break
      }
    }
    if (!placed) {
      clusters.push({ events: [ev], end: ev.endMin })
    }
  }

  const out = []
  for (const cluster of clusters) {
    const laneEnds = []
    for (const ev of cluster.events) {
      let lane = laneEnds.findIndex((endMin) => endMin <= ev.startMin)
      if (lane === -1) {
        lane = laneEnds.length
        laneEnds.push(ev.endMin)
      } else {
        laneEnds[lane] = ev.endMin
      }
      out.push({ ...ev, lane, laneCount: 1 })
    }
    const maxLanes = Math.max(1, laneEnds.length)
    for (const item of out.slice(out.length - cluster.events.length)) {
      item.laneCount = maxLanes
    }
  }
  return out
}

export function CalendarWeekView({
  weekStartKey,
  interviews,
  displayTimeZone,
  onSelectDate,
  onSelectInterview,
}) {
  const [nowMs] = useState(() => Date.now())
  const todayKey = getDateKeyInTimeZone(nowMs, displayTimeZone)

  const days = useMemo(
    () =>
      Array.from({ length: 7 }).map((_, i) => {
        const key = addDaysToDateKey(weekStartKey, i)
        const [y, m, d] = key.split('-').map(Number)
        const dt = new Date(Date.UTC(y, m - 1, d))
        const label = new Intl.DateTimeFormat('en-US', {
          weekday: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(dt)
        return { key, label }
      }),
    [weekStartKey],
  )

  const byDay = useMemo(() => {
    const map = new Map()
    for (const day of days) map.set(day.key, [])

    for (const item of interviews) {
      const key = getDateKeyInTimeZone(item.startAt, displayTimeZone)
      if (!map.has(key)) continue
      const sp = getZonedParts(item.startAt, displayTimeZone)
      const ep = getZonedParts(item.endAt, displayTimeZone)
      if (!sp || !ep) continue
      const startMin = sp.hour * 60 + sp.minute
      const endMin = Math.max(startMin + 25, ep.hour * 60 + ep.minute)
      map.get(key).push({ item, startMin, endMin })
    }

    const laidOut = new Map()
    for (const [k, list] of map.entries()) laidOut.set(k, assignLanes(list))
    return laidOut
  }, [days, interviews, displayTimeZone])

  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => START_HOUR + i)

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
      <div className="min-w-[780px]">
        <div className="grid grid-cols-[56px_repeat(7,1fr)] border-b border-slate-100 bg-slate-50/75">
          <div className="py-2.5" />
          {days.map((day) => {
            const isToday = day.key === todayKey
            return (
              <button
                key={day.key}
                type="button"
                onClick={() => onSelectDate(day.key)}
                className={`border-l border-slate-100 py-2.5 text-center text-xs font-semibold transition-colors hover:bg-indigo-50 ${
                  isToday ? 'text-indigo-700' : 'text-slate-700'
                }`}
              >
                {day.label}
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-[56px_repeat(7,1fr)]">
          {/* Time axis */}
          <div className="relative" style={{ height: hours.length * HOUR_HEIGHT }}>
            {hours.map((hour, i) => (
              <div
                key={hour}
                className="absolute right-2 -translate-y-2 text-[10px] font-medium text-slate-400 tabular-nums"
                style={{ top: i * HOUR_HEIGHT }}
              >
                {`${String(hour).padStart(2, '0')}:00`}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((day) => {
            const placed = byDay.get(day.key) || []
            return (
              <div
                key={day.key}
                className="relative border-l border-slate-100"
                style={{ height: hours.length * HOUR_HEIGHT }}
              >
                {hours.map((hour, i) => (
                  <div
                    key={hour}
                    className="absolute inset-x-0 border-t border-slate-100/80"
                    style={{ top: i * HOUR_HEIGHT }}
                  />
                ))}

                {placed.map(({ item, startMin, endMin, lane, laneCount }) => {
                  const clampedStart = Math.max(START_HOUR * 60, startMin)
                  const clampedEnd = Math.min((END_HOUR + 1) * 60, endMin)
                  if (clampedEnd <= clampedStart) return null
                  const top = ((clampedStart - START_HOUR * 60) / 60) * HOUR_HEIGHT
                  const height = Math.max(24, ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT)
                  const widthPct = 100 / laneCount
                  const leftPct = lane * widthPct
                  const style = getInterviewStatusStyle(item.status)

                  return (
                    <button
                      key={item._id}
                      type="button"
                      onClick={() => onSelectInterview(item)}
                      style={{
                        top,
                        height,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                      className={`absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${style.event}`}
                    >
                      <p className="truncate font-semibold">{item.application?.company || item.title}</p>
                      <p className="truncate opacity-80 tabular-nums">
                        {formatInterviewTime(item.startAt, displayTimeZone)}
                      </p>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
