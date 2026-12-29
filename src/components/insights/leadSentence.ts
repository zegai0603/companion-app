import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type { Translate } from "@/lib/i18n";
import { PeriodRange } from "./period";

interface LeadInput {
  range: PeriodRange;
  /** Spent in the period (up to today when it is still running). */
  spent: number;
  /** Spent in the previous period up to the same point. */
  previousSpent: number;
  topCategory: string | null;
  t: Translate;
  locale: string;
}

type Change = "none" | "less" | "more" | "same";

const describeChange = (spent: number, previous: number): { change: Change; percent: string } => {
  if (previous <= 0) return { change: "none", percent: "" };
  const ratio = (spent - previous) / previous;
  const rounded = Math.round(Math.abs(ratio) * 100);
  if (rounded === 0) return { change: "same", percent: "" };
  return { change: ratio < 0 ? "less" : "more", percent: formatPercent(rounded) };
};

/** The plain-words period outcome at the top of Insights. */
export const buildLeadSentence = ({ range, spent, previousSpent, topCategory, t, locale }: LeadInput): string => {
  const amount = formatMoney(spent, { cents: false });
  const { change, percent } = describeChange(spent, previousSpent);
  const period = formatDate(range.start, "month", locale);
  const year = range.start.getFullYear();
  const previous = year - 1;
  const start = formatDate(range.start, "day", locale);
  const end = formatDate(range.end, "day", locale);
  const count = range.dayCount;

  let first: string;

  if (spent <= 0) {
    first =
      range.type === "month"
        ? t("No spending logged in {period}.", { period })
        : range.type === "year"
          ? t("No spending logged in {year}.", { year })
          : t("No spending logged from {start} to {end}.", { start, end });
    return first;
  }

  if (range.type === "month" && range.inProgress) {
    first =
      change === "less"
        ? t("You’ve spent {amount} so far in {period}, {percent} less than at this point last month.", { amount, period, percent })
        : change === "more"
          ? t("You’ve spent {amount} so far in {period}, {percent} more than at this point last month.", { amount, period, percent })
          : change === "same"
            ? t("You’ve spent {amount} so far in {period}, about the same as at this point last month.", { amount, period })
            : t("You’ve spent {amount} so far in {period}.", { amount, period });
  } else if (range.type === "month") {
    first =
      change === "less"
        ? t("You spent {amount} in {period}, {percent} less than the month before.", { amount, period, percent })
        : change === "more"
          ? t("You spent {amount} in {period}, {percent} more than the month before.", { amount, period, percent })
          : change === "same"
            ? t("You spent {amount} in {period}, about the same as the month before.", { amount, period })
            : t("You spent {amount} in {period}.", { amount, period });
  } else if (range.type === "year" && range.inProgress) {
    first =
      change === "less"
        ? t("You’ve spent {amount} so far in {year}, {percent} less than at this point in {previous}.", { amount, year, percent, previous })
        : change === "more"
          ? t("You’ve spent {amount} so far in {year}, {percent} more than at this point in {previous}.", { amount, year, percent, previous })
          : change === "same"
            ? t("You’ve spent {amount} so far in {year}, about the same as at this point in {previous}.", { amount, year, previous })
            : t("You’ve spent {amount} so far in {year}.", { amount, year });
  } else if (range.type === "year") {
    first =
      change === "less"
        ? t("You spent {amount} in {year}, {percent} less than {previous}.", { amount, year, percent, previous })
        : change === "more"
          ? t("You spent {amount} in {year}, {percent} more than {previous}.", { amount, year, percent, previous })
          : change === "same"
            ? t("You spent {amount} in {year}, about the same as {previous}.", { amount, year, previous })
            : t("You spent {amount} in {year}.", { amount, year });
  } else {
    first =
      change === "less"
        ? t("You spent {amount} from {start} to {end}, {percent} less than the {count} days before.", { amount, start, end, percent, count })
        : change === "more"
          ? t("You spent {amount} from {start} to {end}, {percent} more than the {count} days before.", { amount, start, end, percent, count })
          : change === "same"
            ? t("You spent {amount} from {start} to {end}, about the same as the {count} days before.", { amount, start, end, count })
            : t("You spent {amount} from {start} to {end}.", { amount, start, end });
  }

  return topCategory
    ? `${first}${locale.startsWith("zh") ? "" : " "}${t("{category} was the biggest category.", { category: t(topCategory) })}`
    : first;
};
