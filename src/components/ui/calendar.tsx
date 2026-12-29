import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { useLanguage } from "@/lib/i18n"
import { formatDate } from "@/lib/format"
import { formatDateKey, getTodayDateKey, parseDateKey } from "@/lib/tasks"

const addDays = (dateKey: string, days: number): string => {
  const date = parseDateKey(dateKey)
  date.setDate(date.getDate() + days)
  return formatDateKey(date)
}

/** Same day in another month, clamped to that month's length. */
const addMonths = (dateKey: string, months: number): string => {
  const date = parseDateKey(dateKey)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return formatDateKey(date)
}

const monthKeyOf = (dateKey: string) => dateKey.slice(0, 7)

/** Chinese calendars start on Monday; English (US) ones on Sunday. */
const weekStartFor = (locale: string) => (locale.startsWith("zh") ? 1 : 0)

export interface CalendarProps {
  /** Selected date key (YYYY-MM-DD), or "" for none. */
  value: string
  onSelect: (dateKey: string) => void
  /** Earliest and latest selectable date keys, inclusive. */
  min?: string
  max?: string
  /** Day the calendar opens on when nothing is selected. Defaults to today. */
  defaultMonth?: string
  className?: string
}

/**
 * A month grid in the app's own tokens: six weeks, the selected day filled
 * in primary, today outlined. Arrow keys move by day and week, Page Up and
 * Page Down by month, Home and End to the ends of the week.
 */
export const Calendar: React.FC<CalendarProps> = ({ value, onSelect, min, max, defaultMonth, className }) => {
  const { t, locale } = useLanguage()
  const todayKey = getTodayDateKey()
  const [focusedKey, setFocusedKey] = React.useState(() => value || defaultMonth || todayKey)
  const gridRef = React.useRef<HTMLDivElement>(null)
  const shouldFocus = React.useRef(false)

  const isDisabled = React.useCallback(
    (dateKey: string) => Boolean((min && dateKey < min) || (max && dateKey > max)),
    [min, max]
  )

  const monthStart = parseDateKey(`${monthKeyOf(focusedKey)}-01`)
  const weekStart = weekStartFor(locale)
  const lead = (monthStart.getDay() - weekStart + 7) % 7
  const firstCell = addDays(formatDateKey(monthStart), -lead)
  const cells = Array.from({ length: 42 }, (_, index) => addDays(firstCell, index))
  const weeks = Array.from({ length: 6 }, (_, row) => cells.slice(row * 7, row * 7 + 7))

  const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: "narrow" })
  const weekdayLongFormat = new Intl.DateTimeFormat(locale, { weekday: "long" })
  const weekdays = cells.slice(0, 7).map((dateKey) => ({
    short: weekdayFormat.format(parseDateKey(dateKey)),
    long: weekdayLongFormat.format(parseDateKey(dateKey)),
  }))
  const fullFormat = new Intl.DateTimeFormat(locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" })

  const prevMonthEnd = addDays(formatDateKey(monthStart), -1)
  const nextMonthStart = addMonths(`${monthKeyOf(focusedKey)}-01`, 1)
  const canGoBack = !min || prevMonthEnd >= min
  const canGoForward = !max || nextMonthStart <= max

  React.useEffect(() => {
    if (!shouldFocus.current) return
    shouldFocus.current = false
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focusedKey}"]`)?.focus()
  }, [focusedKey])

  const moveFocus = (next: string) => {
    shouldFocus.current = true
    setFocusedKey(next)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const position = cells.indexOf(focusedKey) % 7
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focusedKey, -1),
      ArrowRight: () => addDays(focusedKey, 1),
      ArrowUp: () => addDays(focusedKey, -7),
      ArrowDown: () => addDays(focusedKey, 7),
      PageUp: () => addMonths(focusedKey, -1),
      PageDown: () => addMonths(focusedKey, 1),
      Home: () => addDays(focusedKey, -position),
      End: () => addDays(focusedKey, 6 - position),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    moveFocus(move())
  }

  const navButton =
    "inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30"

  return (
    <div className={cn("w-full select-none", className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          className={navButton}
          disabled={!canGoBack}
          aria-label={t("Previous month")}
          onClick={() => setFocusedKey(addMonths(focusedKey, -1))}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <p aria-live="polite" className="text-base font-semibold text-foreground">
          {formatDate(monthStart, "month", locale)}
        </p>
        <button
          type="button"
          className={navButton}
          disabled={!canGoForward}
          aria-label={t("Next month")}
          onClick={() => setFocusedKey(addMonths(focusedKey, 1))}
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div ref={gridRef} role="grid" aria-label={formatDate(monthStart, "month", locale)} onKeyDown={handleKeyDown}>
        <div role="row" className="grid grid-cols-7">
          {weekdays.map((weekday) => (
            <span
              key={weekday.long}
              role="columnheader"
              aria-label={weekday.long}
              className="flex h-8 items-center justify-center text-xs font-medium text-subtle"
            >
              {weekday.short}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="grid grid-cols-7">
            {week.map((dateKey) => {
              const inMonth = monthKeyOf(dateKey) === monthKeyOf(focusedKey)
              const selected = dateKey === value
              const isToday = dateKey === todayKey
              const disabled = isDisabled(dateKey)
              return (
                <div key={dateKey} role="gridcell" aria-selected={selected} className="flex items-center justify-center p-0.5">
                  <button
                    type="button"
                    data-date={dateKey}
                    tabIndex={dateKey === focusedKey ? 0 : -1}
                    disabled={disabled}
                    aria-label={fullFormat.format(parseDateKey(dateKey))}
                    aria-current={isToday ? "date" : undefined}
                    aria-pressed={selected}
                    onClick={() => {
                      setFocusedKey(dateKey)
                      onSelect(dateKey)
                    }}
                    className={cn(
                      "num relative flex h-10 w-full items-center justify-center rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                      selected
                        ? "bg-primary font-semibold text-primary-foreground"
                        : cn(
                            "hover:bg-surface-2",
                            inMonth ? "text-foreground" : "text-subtle",
                            isToday && "font-semibold text-primary"
                          )
                    )}
                  >
                    {parseDateKey(dateKey).getDate()}
                    {isToday && !selected && (
                      <span aria-hidden="true" className="absolute bottom-1.5 h-1 w-1 rounded-full bg-primary" />
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
