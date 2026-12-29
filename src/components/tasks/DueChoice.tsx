import React, { useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { parseDateKey } from "@/lib/tasks";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDaysToKey } from "./taskUi";

export const chipClass =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
export const chipOn = "border-primary bg-primary-soft text-primary";
export const chipOff = "border-border bg-surface text-muted-foreground hover:text-foreground";

/**
 * No date / Today / Tomorrow in one tap, or any day from the calendar behind
 * the fourth chip. `value` is a date key or "" for no date.
 */
export const DueChoice: React.FC<{
  value: string;
  todayDateKey: string;
  onChange: (value: string) => void;
  label?: string;
  className?: string;
}> = ({ value, todayDateKey, onChange, label, className }) => {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const tomorrow = addDaysToKey(todayDateKey, 1);
  const options = [
    { key: "", label: t("No date") },
    { key: todayDateKey, label: t("Today") },
    { key: tomorrow, label: t("Tomorrow") },
  ];

  const isOther = Boolean(value) && !options.some((option) => option.key === value);

  return (
    <div role="radiogroup" aria-label={label ?? t("Due date")} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          role="radio"
          aria-checked={value === option.key}
          className={cn(chipClass, value === option.key ? chipOn : chipOff)}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" role="radio" aria-checked={isOther} aria-haspopup="dialog" className={cn(chipClass, isOther ? chipOn : chipOff)}>
            <CalendarDays aria-hidden="true" />
            {isOther ? formatDate(parseDateKey(value), "day", locale) : t("Pick a date")}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[19rem] p-3">
          <Calendar
            value={value}
            defaultMonth={todayDateKey}
            onSelect={(dateKey) => {
              onChange(dateKey);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
};
