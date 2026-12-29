/**
 * The spending forecast for this month or next, shared by the trend sheet,
 * Insights and the assistant so they always give the same figure.
 *
 * It adds up three things for the days still to come:
 * - everyday spending: the usual amount for each weekday, learned from recent
 *   months with recurring postings left out;
 * - recurring rules due on those days, at their exact amounts;
 * - yearly payments: large entries from the same month in the past two years
 *   that have not recurred since (insurance, road tax, annual subscriptions).
 */
import type { RecurringTransaction, Transaction } from "@/types/types";
import { toDate } from "./format";
import { SpendingProfile, buildSpendingProfile, fromDayKey, toDayKey } from "./spendingProfile";

/** An entry above this many times an average usual day counts as a possible yearly payment. */
const YEARLY_FACTOR = 3;
/** Past years searched for yearly payments. */
export const YEARLY_LOOKBACK = 2;

export interface ForecastData {
  todayKey: string;
  /** Entries from the recent months the habits are learned from, through today. */
  history: Transaction[];
  /** Entries from the same and next month in each of the past years. */
  pastYears: Transaction[];
  rules: RecurringTransaction[];
}

export interface ForecastItem {
  label: string;
  /** First day it falls on, "YYYY-MM-DD". */
  day: string;
  amount: number;
}

export interface MonthForecast {
  /** "YYYY-MM" */
  month: string;
  /** Enough history to forecast; without it the figures are zero. */
  ready: boolean;
  /** Already spent this month; 0 for a later month. */
  spent: number;
  /** Usual everyday spending for the days still to come. */
  usual: number;
  bills: ForecastItem[];
  yearly: ForecastItem[];
  total: number;
  /** Month spending by the end of each day still to come, from today or the 1st. */
  path: number[];
  /** Spending in the same month last year, or null when none is recorded. */
  lastYear: number | null;
}

/** Entries the recurring rules posted; their ids start this way. */
const isPosting = (entry: Transaction) => String(entry.id ?? "").startsWith("recurring-");
const sameText = (text: string) => text.trim().toLowerCase();
const dayKeyOf = (entry: Transaction) => toDayKey(toDate(entry.date));

export const isRuleDueOn = (rule: RecurringTransaction, date: Date): boolean => {
  switch (rule.frequency) {
    case "daily":
      return true;
    case "weekly":
      return typeof rule.dayOfWeek === "number" && date.getDay() === rule.dayOfWeek;
    case "monthly":
      return typeof rule.dayOfMonth === "number" && date.getDate() === rule.dayOfMonth;
    case "yearly":
      return (
        typeof rule.monthOfYear === "number" &&
        typeof rule.dayOfMonth === "number" &&
        date.getMonth() + 1 === rule.monthOfYear &&
        date.getDate() === rule.dayOfMonth
      );
    default:
      return false;
  }
};

/** The weekly rhythm of everyday spending: recurring postings are bills, not habits. */
export const habitProfile = (history: Transaction[], todayKey: string, category: string | null = null): SpendingProfile => {
  const totals = new Map<string, number>();
  history.forEach((entry) => {
    if (entry.type !== "Expense" || entry?.date?.seconds === undefined || isPosting(entry)) return;
    if (category && entry.category !== category) return;
    const key = dayKeyOf(entry);
    totals.set(key, (totals.get(key) ?? 0) + entry.amount);
  });
  return buildSpendingProfile(totals, todayKey);
};

/** The forecast for `month` ("YYYY-MM"), which must be this month or a later one. */
export const forecastMonth = (data: ForecastData, month: string, category: string | null = null): MonthForecast => {
  const { todayKey, history, pastYears, rules } = data;
  const today = fromDayKey(todayKey);
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const current = month === todayKey.slice(0, 7);
  const firstDay = current ? today.getDate() : 1;
  const dateOf = (day: number) => new Date(year, monthNumber - 1, day);
  const counts = (entry: Transaction) =>
    entry.type === "Expense" && entry?.date?.seconds !== undefined && (!category || entry.category === category);

  const profile = habitProfile(history, todayKey, category);
  const lastYearEntries = pastYears.filter((entry) => counts(entry) && dayKeyOf(entry).startsWith(`${year - 1}-${month.slice(5)}`));
  const lastYear = lastYearEntries.length ? lastYearEntries.reduce((sum, entry) => sum + entry.amount, 0) : null;
  const empty = { month, spent: 0, usual: 0, bills: [], yearly: [], total: 0, path: [], lastYear };
  if (!profile.ready) return { ...empty, ready: false };

  const thisMonth = current ? history.filter((entry) => counts(entry) && dayKeyOf(entry).startsWith(month) && dayKeyOf(entry) <= todayKey) : [];
  const spent = thisMonth.reduce((sum, entry) => sum + entry.amount, 0);
  const spentTodayOnHabits = thisMonth
    .filter((entry) => dayKeyOf(entry) === todayKey && !isPosting(entry))
    .reduce((sum, entry) => sum + entry.amount, 0);

  // Known payments on each day still to come, by day of month − 1.
  const extras = new Array<number>(dayCount).fill(0);
  const bills: ForecastItem[] = [];
  rules
    .filter((rule) => rule.type === "Expense" && (!category || rule.category === category))
    .forEach((rule) => {
      let amount = 0;
      let first: number | null = null;
      for (let day = firstDay; day <= dayCount; day++) {
        if (!isRuleDueOn(rule, dateOf(day))) continue;
        // Today's posting may already be in the ledger.
        if (current && day === firstDay && rule.lastAdded && toDayKey(toDate(rule.lastAdded)) >= todayKey) continue;
        amount += rule.amount;
        extras[day - 1] += rule.amount;
        first ??= day;
      }
      if (first !== null) bills.push({ label: rule.description, day: toDayKey(dateOf(first)), amount });
    });

  // A large one-off in this month in a past year, not seen in recent months, is likely to come round again.
  const averageDay = profile.expected.reduce((sum, value) => sum + value, 0) / 7;
  const recent = new Set([...history.filter(counts).map((entry) => sameText(entry.description)), ...rules.map((rule) => sameText(rule.description))]);
  const yearly: ForecastItem[] = [];
  pastYears
    .filter((entry) => {
      if (!counts(entry) || isPosting(entry) || entry.amount < YEARLY_FACTOR * averageDay) return false;
      const date = toDate(entry.date);
      return date.getMonth() === monthNumber - 1 && date.getFullYear() < year && date.getFullYear() >= year - YEARLY_LOOKBACK;
    })
    .sort((first, second) => second.date.seconds - first.date.seconds)
    .forEach((entry) => {
      const text = sameText(entry.description);
      if (!text || recent.has(text)) return;
      recent.add(text);
      const day = Math.min(toDate(entry.date).getDate(), dayCount);
      // Its day went by without it this month, so it was a one-off.
      if (day < firstDay) return;
      extras[day - 1] += entry.amount;
      yearly.push({ label: entry.description, day: toDayKey(dateOf(day)), amount: entry.amount });
    });

  const usualOn = (day: number) => profile.expected[dateOf(day).getDay()];
  let running = spent + (current ? Math.max(usualOn(firstDay) - spentTodayOnHabits, 0) : usualOn(firstDay)) + extras[firstDay - 1];
  const path = [running];
  for (let day = firstDay + 1; day <= dayCount; day++) {
    running += usualOn(day) + extras[day - 1];
    path.push(running);
  }
  const known = extras.reduce((sum, value) => sum + value, 0);
  return {
    ...empty,
    ready: true,
    spent,
    usual: running - spent - known,
    bills,
    yearly,
    total: running,
    path,
  };
};

/** "YYYY-MM" of the month after `todayKey`. */
export const nextMonthOf = (todayKey: string): string => {
  const today = fromDayKey(todayKey);
  return toDayKey(new Date(today.getFullYear(), today.getMonth() + 1, 1)).slice(0, 7);
};
