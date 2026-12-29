import { i18nKey, Translate } from "@/lib/i18n";
import { formatDate, toDate } from "@/lib/format";
import { isRuleDueOn } from "@/lib/spendingForecast";
import { RecurringTransaction } from "../../types/types";

export const WEEKDAYS = [
  i18nKey("Sunday"),
  i18nKey("Monday"),
  i18nKey("Tuesday"),
  i18nKey("Wednesday"),
  i18nKey("Thursday"),
  i18nKey("Friday"),
  i18nKey("Saturday"),
];

/** Short labels for the seven-day selector. */
export const WEEKDAY_SHORT = [
  i18nKey("Sun"),
  i18nKey("Mon"),
  i18nKey("Tue"),
  i18nKey("Wed"),
  i18nKey("Thu"),
  i18nKey("Fri"),
  i18nKey("Sat"),
];

export const EVERY_WEEKDAY = [
  i18nKey("Every Sunday"),
  i18nKey("Every Monday"),
  i18nKey("Every Tuesday"),
  i18nKey("Every Wednesday"),
  i18nKey("Every Thursday"),
  i18nKey("Every Friday"),
  i18nKey("Every Saturday"),
];

export const MONTHS = [
  i18nKey("January"),
  i18nKey("February"),
  i18nKey("March"),
  i18nKey("April"),
  i18nKey("May"),
  i18nKey("June"),
  i18nKey("July"),
  i18nKey("August"),
  i18nKey("September"),
  i18nKey("October"),
  i18nKey("November"),
  i18nKey("December"),
];

type Schedule = Pick<RecurringTransaction, "frequency" | "dayOfWeek" | "dayOfMonth" | "monthOfYear">;

/** "Every day", "Every Monday", "Monthly on day 5", "Yearly on 12 Mar". */
export const describeSchedule = (rule: Schedule, t: Translate, locale: string): string => {
  switch (rule.frequency) {
    case "daily":
      return t("Every day");
    case "weekly":
      return t(EVERY_WEEKDAY[rule.dayOfWeek ?? 0] ?? EVERY_WEEKDAY[0]);
    case "monthly":
      return t("Monthly on day {day}", { day: rule.dayOfMonth ?? 1 });
    case "yearly":
      return t("Yearly on {date}", {
        date: formatDate(new Date(2000, (rule.monthOfYear ?? 1) - 1, rule.dayOfMonth ?? 1), "day", locale),
      });
    default:
      return "";
  }
};

/** Days up to today this rule should have posted since it last did. A rule without `lastAdded` owes only today. */
export const getOwedDays = (rule: RecurringTransaction, today: Date): Date[] => {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(day);
  if (rule.lastAdded) {
    // Midnight at home is the evening before further west: 18 hours on is still the same day at
    // home and the right day abroad, so a trip does not post the last entry twice.
    const last = new Date(toDate(rule.lastAdded).getTime() + 18 * 60 * 60 * 1000);
    day.setFullYear(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  }
  const days: Date[] = [];
  for (; day <= end; day.setDate(day.getDate() + 1)) {
    if (isRuleDueOn(rule, day)) days.push(new Date(day));
  }
  return days;
};

/** The next day this rule will post, from today (or tomorrow if it already posted today). */
export const getNextRunDate = (rule: RecurringTransaction, today: Date): Date | null => {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastAdded = rule.lastAdded?.toDate?.();
  if (lastAdded) {
    const lastDay = new Date(lastAdded.getFullYear(), lastAdded.getMonth(), lastAdded.getDate());
    if (lastDay.getTime() >= start.getTime()) start.setDate(start.getDate() + 1);
  }
  // Four years covers 29 February.
  for (let offset = 0; offset < 1462; offset += 1) {
    const candidate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    if (isRuleDueOn(rule, candidate)) return candidate;
  }
  return null;
};
