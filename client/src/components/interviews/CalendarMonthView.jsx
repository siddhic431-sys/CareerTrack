import { useMemo, useState } from 'react'
import { getInterviewStatusStyle } from '../../constants/interviews'
import { formatInterviewTime, getDateKeyInTimeZone } from '../../utils/timezone'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function CalendarMonthView({
  monthYear,
  monthIndex,
  interviews,
  displayTimeZone,
  onSelectDate,
  onSelectInterview,
  onJumpToAgenda,
}) {
  const [nowMs] = useState(() => Date.now())
  const todayKey = getDateKeyInTimeZone(nowMs, displayTimeZone)

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(monthYear, monthIndex, 1))
    const startOffset = first.getUTCDay()
    const daysInMonth = new Date(Date.UTC(monthYear, monthIndex + 1, 0)).getUTCDate()
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7
    const out = []

    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(Date.UTC(monthYear, monthIndex, 1 - startOffset + i))
      out.push({
        key: dt.toISOString().slice(0, 10),
        day: dt.getUTCDate(),
        inCurrentMonth: dt.getUTCMonth() === monthIndex,
      })
    }
    return out
  }, [monthYear, monthIndex])

  const eventsByDay = useMemo(() => {
    const map = new Map()
    for (const item of interviews) {
      const key = getDateKeyInTimeZone(item.startAt, displayTimeZone)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(item)
    }
    return map
  }, [interviews, displayTimeZone])

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
      <div className="min-w-[680px]">
        <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/75 text-center text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2.5">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
          {cells.map((cell) => {
            const isToday = cell.key === todayKey
            const dayEvents = eventsByDay.get(cell.key) || []
            const visible = dayEvents.slice(0, 2)
            const overflow = dayEvents.length - visible.length

            return (
              <div
                key={cell.key}
                className={`group flex min-h-[108px] flex-col p-1.5 transition-colors ${
                  cell.inCurrentMonth ? 'bg-white' : 'bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => onSelectDate(cell.key)}
                    title={`Schedule interview on ${cell.key}`}
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isToday
                        ? 'bg-indigo-600 text-white'
                        : cell.inCurrentMonth
                          ? 'text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                          : 'text-slate-400 hover:bg-slate-200/70'
                    }`}
                  >
                    {cell.day}
                  </button>
                </div>

                <div className="mt-1 space-y-1">
                  {visible.map((item) => {
                    const style = getInterviewStatusStyle(item.status)
                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => onSelectInterview(item)}
                        className={`block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${style.event}`}
                      >
                        <span className="tabular-nums opacity-80">
                          {formatInterviewTime(item.startAt, displayTimeZone)}
                        </span>{' '}
                        {item.application?.company || item.title}
                      </button>
                    )
                  })}

                  {overflow > 0 && (
                    <button
                      type="button"
                      onClick={onJumpToAgenda}
                      className="px-1 text-[10px] font-semibold text-indigo-600 hover:underline"
                    >
                      +{overflow} more
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
