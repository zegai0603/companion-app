import { Timestamp } from "firebase/firestore";

/** Month document id, e.g. "2026-10". */
export const getMonthId = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

/** Firestore timestamps arrive either as Timestamp instances or as plain `{ seconds }`. */
export const toDate = (value: Timestamp | { seconds: number }): Date =>
  value instanceof Timestamp ? value.toDate() : new Date(value.seconds * 1000);

interface MoneyOptions {
  /** Show cents. Defaults to true. */
  cents?: boolean;
  /**
   * `auto`: a minus sign only for negatives (default).
   * `always`: + or − on every non-zero value (ledger amounts).
   * `never`: the absolute value.
   */
  sign?: "auto" | "always" | "never";
}

const moneyFormatters = new Map<string, Intl.NumberFormat>();

const getMoneyFormatter = (cents: boolean): Intl.NumberFormat => {
  const key = cents ? "cents" : "whole";
  let formatter = moneyFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: cents ? 2 : 0,
    });
    moneyFormatters.set(key, formatter);
  }
  return formatter;
};

/** The one money format: "$1,234.56", grouped, with a real minus sign. */
export const formatMoney = (value: number, options: MoneyOptions = {}): string => {
  const { cents = true, sign = "auto" } = options;
  const safe = Number.isFinite(value) ? value : 0;
  const body = getMoneyFormatter(cents).format(Math.abs(safe));
  const rounded = cents ? Math.round(safe * 100) : Math.round(safe);
  if (sign === "never" || rounded === 0) return body;
  if (rounded < 0) return `−${body}`;
  return sign === "always" ? `+${body}` : body;
};

/** Short axis labels: $950, $1.2k, $12k, $1.4M. */
export const formatMoneyCompact = (value: number): string => {
  const abs = Math.abs(value);
  const prefix = value < 0 ? "−$" : "$";
  if (abs >= 1_000_000) return `${prefix}${trimZero(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${prefix}${trimZero(abs / 1_000)}k`;
  return `${prefix}${Math.round(abs)}`;
};

const trimZero = (value: number): string =>
  (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10).toString();

export const formatPercent = (value: number, digits = 0): string =>
  `${(Number.isFinite(value) ? value : 0).toFixed(digits)}%`;

type DateStyle = "day" | "dayShort" | "weekday" | "weekdayDay" | "month" | "monthShort" | "full";

const dateOptions: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  // 18 Oct · 10月18日
  day: { month: "short", day: "numeric" },
  // 18, for chart axes
  dayShort: { day: "numeric" },
  // Sun · 周日
  weekday: { weekday: "short" },
  // Sun, 18 Oct
  weekdayDay: { weekday: "short", month: "short", day: "numeric" },
  // October 2026
  month: { month: "long", year: "numeric" },
  // Oct 2026
  monthShort: { month: "short", year: "2-digit" },
  // Sunday, 18 October
  full: { weekday: "long", month: "long", day: "numeric" },
};

/** Locale-aware dates. Pass `locale` from useLanguage(). */
export const formatDate = (date: Date, style: DateStyle, locale: string): string =>
  new Intl.DateTimeFormat(locale, dateOptions[style]).format(date);

export const formatTime = (date: Date, locale: string): string =>
  new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
