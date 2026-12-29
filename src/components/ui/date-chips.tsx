import * as React from "react"
import { CalendarDays } from "lucide-react"

import { cn } from "@/lib/utils"
import { useLanguage } from "@/lib/i18n"
import { formatDate } from "@/lib/format"
import { formatDateKey, parseDateKey } from "@/lib/tasks"
import { Calendar } from "./calendar"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

const chipClass =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
const onClass = "border-primary bg-primary-soft text-primary"
const offClass = "border-border bg-surface text-muted-foreground hover:text-foreground"

/**
 * Today / Yesterday / pick a date. The calendar only opens behind the third
 * chip, so the common case is one tap or none.
 */
export const DateChips: React.FC<{
  value: string
  todayDateKey: string
  onChange: (dateKey: string) => void
  className?: string
}> = ({ value, todayDateKey, onChange, className }) => {
  const { t, locale } = useLanguage()
  const [open, setOpen] = React.useState(false)
  const yesterday = React.useMemo(() => {
    const date = parseDateKey(todayDateKey)
    date.setDate(date.getDate() - 1)
    return formatDateKey(date)
  }, [todayDateKey])
  const isOther = value !== todayDateKey && value !== yesterday

  return (
    <div role="radiogroup" aria-label={t("Date")} className={cn("scrollbar-none flex gap-2 overflow-x-auto", className)}>
      <button type="button" role="radio" aria-checked={value === todayDateKey} className={cn(chipClass, value === todayDateKey ? onClass : offClass)} onClick={() => onChange(todayDateKey)}>
        {t("Today")}
      </button>
      <button type="button" role="radio" aria-checked={value === yesterday} className={cn(chipClass, value === yesterday ? onClass : offClass)} onClick={() => onChange(yesterday)}>
        {t("Yesterday")}
      </button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" role="radio" aria-checked={isOther} aria-haspopup="dialog" className={cn(chipClass, isOther ? onClass : offClass)}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            {isOther ? formatDate(parseDateKey(value), "day", locale) : t("Pick a date")}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[19rem] p-3">
          <Calendar
            value={value}
            max={todayDateKey}
            onSelect={(dateKey) => {
              onChange(dateKey)
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
