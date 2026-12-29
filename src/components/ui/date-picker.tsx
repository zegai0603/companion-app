import * as React from "react"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { useLanguage } from "@/lib/i18n"
import { formatDate } from "@/lib/format"
import { getTodayDateKey, parseDateKey } from "@/lib/tasks"
import { Button } from "./button"
import { Calendar } from "./calendar"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

const fieldFormat = (locale: string) => new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" })

/** Looks like an Input so pickers sit in forms beside text fields. */
const triggerClass =
  "flex h-11 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-surface px-3 text-left text-base text-foreground transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-negative data-[state=open]:border-primary data-[state=open]:ring-2 data-[state=open]:ring-ring/25"

export interface DatePickerProps {
  id?: string
  /** Date key (YYYY-MM-DD), or "" for none. */
  value: string
  onChange: (dateKey: string) => void
  min?: string
  max?: string
  placeholder?: string
  /** Shows a Clear action for optional dates. */
  clearable?: boolean
  /** Smaller text for tight two-column rows. */
  compact?: boolean
  disabled?: boolean
  className?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

/** A form field that opens the themed calendar in a popover. */
export const DatePicker: React.FC<DatePickerProps> = ({
  id,
  value,
  onChange,
  min,
  max,
  placeholder,
  clearable = false,
  compact = false,
  disabled,
  className,
  ...aria
}) => {
  const { t, locale } = useLanguage()
  const [open, setOpen] = React.useState(false)
  const todayKey = getTodayDateKey()
  const todayAllowed = !(min && todayKey < min) && !(max && todayKey > max)

  const choose = (dateKey: string) => {
    onChange(dateKey)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-invalid={aria["aria-invalid"] || undefined}
          aria-describedby={aria["aria-describedby"]}
          className={cn(triggerClass, compact && "px-2.5 text-sm sm:px-3 sm:text-base", className)}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className={cn("num min-w-0 flex-1 truncate", !value && "text-subtle")}>
            {value ? fieldFormat(locale).format(parseDateKey(value)) : placeholder ?? t("Pick a date")}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[19rem] p-3">
        <Calendar value={value} onSelect={choose} min={min} max={max} />
        <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2">
          {clearable && value ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => choose("")}>
              {t("Clear")}
            </Button>
          ) : (
            <span />
          )}
          {todayAllowed && (
            <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => choose(todayKey)}>
              {t("Today")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export interface MonthPickerProps {
  id?: string
  /** Month key (YYYY-MM), or "" for none. */
  value: string
  onChange: (monthKey: string) => void
  placeholder?: string
  clearable?: boolean
  className?: string
}

/** A field that opens a year with twelve month tiles. */
export const MonthPicker: React.FC<MonthPickerProps> = ({ id, value, onChange, placeholder, clearable = false, className }) => {
  const { t, locale } = useLanguage()
  const [open, setOpen] = React.useState(false)
  const currentYear = new Date().getFullYear()
  const [year, setYear] = React.useState(() => (value ? Number(value.slice(0, 4)) : currentYear))
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "short" })
  const thisMonth = getTodayDateKey().slice(0, 7)

  const choose = (monthKey: string) => {
    onChange(monthKey)
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(value ? Number(value.slice(0, 4)) : currentYear)
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <button id={id} type="button" className={cn(triggerClass, className)}>
          <CalendarDays className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className={cn("num min-w-0 flex-1 truncate", !value && "text-subtle")}>
            {value ? formatDate(parseDateKey(`${value}-01`), "month", locale) : placeholder ?? t("Pick a month")}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[19rem] p-3">
        <div className="mb-2 flex items-center justify-between">
          <Button type="button" variant="ghost" size="icon" aria-label={t("Previous year")} onClick={() => setYear(year - 1)}>
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          <p aria-live="polite" className="num text-base font-semibold">
            {year}
          </p>
          <Button type="button" variant="ghost" size="icon" aria-label={t("Next year")} onClick={() => setYear(year + 1)}>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, month) => {
            const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`
            const selected = monthKey === value
            const isCurrent = monthKey === thisMonth
            return (
              <button
                key={monthKey}
                type="button"
                aria-pressed={selected}
                aria-label={formatDate(new Date(year, month, 1), "month", locale)}
                onClick={() => choose(monthKey)}
                className={cn(
                  "flex h-11 items-center justify-center rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "bg-primary font-semibold text-primary-foreground"
                    : cn("hover:bg-surface-2", isCurrent ? "font-semibold text-primary" : "text-foreground")
                )}
              >
                {monthFormat.format(new Date(year, month, 1))}
              </button>
            )
          })}
        </div>
        {clearable && value && (
          <div className="mt-2 border-t pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => choose("")}>
              {t("Clear")}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export interface DayOfMonthPickerProps {
  id?: string
  /** "1" to "31". */
  value: string
  onChange: (day: string) => void
  className?: string
}

/** A field that opens the days 1–31 as a calendar-like grid. */
export const DayOfMonthPicker: React.FC<DayOfMonthPickerProps> = ({ id, value, onChange, className }) => {
  const { t } = useLanguage()
  const [open, setOpen] = React.useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button id={id} type="button" className={cn(triggerClass, className)}>
          <CalendarDays className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className="num min-w-0 flex-1 truncate">{t("Day {day}", { day: value })}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[19rem] p-3">
        <div role="listbox" aria-label={t("Day of month")} className="grid grid-cols-7 gap-0.5">
          {Array.from({ length: 31 }, (_, index) => {
            const day = String(index + 1)
            const selected = day === value
            return (
              <button
                key={day}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(day)
                  setOpen(false)
                }}
                className={cn(
                  "num flex h-10 items-center justify-center rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "bg-primary font-semibold text-primary-foreground" : "text-foreground hover:bg-surface-2",
                  index >= 28 && !selected && "text-muted-foreground"
                )}
              >
                {day}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
