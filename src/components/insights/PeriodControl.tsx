import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLanguage } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { PeriodType, normalizePeriodType } from "./period";

interface PeriodControlProps {
  type: PeriodType;
  onTypeChange: (type: PeriodType) => void;
  /** First day of the viewed month (its year for the year view). */
  anchor: Date;
  onAnchorChange: (anchor: Date) => void;
  /** First day of the current month; the stepper does not go past it. */
  currentMonth: Date;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (value: string) => void;
  onCustomEndChange: (value: string) => void;
  customError: string | null;
}

/** The one period control on Insights: type, then a stepper or a date range. */
const PeriodControl: React.FC<PeriodControlProps> = ({
  type,
  onTypeChange,
  anchor,
  onAnchorChange,
  currentMonth,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  customError,
}) => {
  const { t, locale } = useLanguage();
  const isMonth = type === "month";
  const atLatest = isMonth
    ? anchor.getTime() >= currentMonth.getTime()
    : anchor.getFullYear() >= currentMonth.getFullYear();

  const step = (direction: 1 | -1) => {
    onAnchorChange(
      isMonth
        ? new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1)
        : new Date(anchor.getFullYear() + direction, anchor.getMonth(), 1)
    );
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
      <ToggleGroup
        type="single"
        value={type}
        onValueChange={(value) => value && onTypeChange(normalizePeriodType(value))}
        aria-label={t("Period")}
        className="lg:w-72 lg:shrink-0"
      >
        <ToggleGroupItem value="month">{t("Month")}</ToggleGroupItem>
        <ToggleGroupItem value="year">{t("Year")}</ToggleGroupItem>
        <ToggleGroupItem value="custom">{t("Custom")}</ToggleGroupItem>
      </ToggleGroup>

      {type === "custom" ? (
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:flex-1">
          <Field label={t("From")} htmlFor="insights-start">
            <DatePicker
              id="insights-start"
              compact
              value={customStart}
              max={customEnd || undefined}
              onChange={onCustomStartChange}
              aria-invalid={customError ? true : undefined}
            />
          </Field>
          <Field label={t("To")} htmlFor="insights-end">
            <DatePicker
              id="insights-end"
              compact
              value={customEnd}
              min={customStart || undefined}
              onChange={onCustomEndChange}
              aria-invalid={customError ? true : undefined}
              aria-describedby={customError ? "insights-range-error" : undefined}
            />
          </Field>
          {customError && (
            <p id="insights-range-error" role="alert" className="col-span-2 text-sm text-negative">
              {customError}
            </p>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 lg:w-72">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => step(-1)}
            aria-label={isMonth ? t("Previous month") : t("Previous year")}
          >
            <ChevronLeft />
          </Button>
          <p className="num min-w-0 truncate text-base font-medium" aria-live="polite">
            {isMonth ? formatDate(anchor, "month", locale) : anchor.getFullYear()}
          </p>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => step(1)}
            disabled={atLatest}
            aria-label={isMonth ? t("Next month") : t("Next year")}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
};

export default PeriodControl;
