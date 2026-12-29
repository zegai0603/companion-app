import { useEffect, useState } from "react";
import { collection, documentId, getDocs, query, where } from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { isSpendingBudget } from "@/lib/categories";
import { getMonthId, toDate } from "@/lib/format";
import { BudgetEntry, MonthlyTransactionsDoc, Transaction } from "../../types/types";

export type PeriodType = "month" | "year" | "custom";

export const PERIOD_TYPES: PeriodType[] = ["month", "year", "custom"];

export const normalizePeriodType = (value: unknown): PeriodType =>
  PERIOD_TYPES.includes(value as PeriodType) ? (value as PeriodType) : "month";

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const endOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const daysInMonth = (year: number, month: number): number => new Date(year, month + 1, 0).getDate();

/** Whole calendar days from start to end, both included. */
export const countDays = (start: Date, end: Date): number =>
  Math.round((startOfDay(end).getTime() - startOfDay(start).getTime()) / DAY_MS) + 1;

export interface PeriodRange {
  type: PeriodType;
  start: Date;
  /** Inclusive, end of the last day. */
  end: Date;
  previousStart: Date;
  previousEnd: Date;
  /** Today falls inside the period, so the comparison stops at the same point. */
  inProgress: boolean;
  /** Last moment counted for the comparison: today in a running period, else `end`. */
  cutoff: Date;
  /** The same point in the previous period. */
  previousCutoff: Date;
  dayCount: number;
}

export const buildRange = (
  type: PeriodType,
  anchor: Date,
  customStart: Date | null,
  customEnd: Date | null,
  today: Date
): PeriodRange | null => {
  const todayEnd = endOfDay(today);

  if (type === "month") {
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const start = new Date(year, month, 1);
    const end = endOfDay(new Date(year, month, daysInMonth(year, month)));
    const previousStart = new Date(year, month - 1, 1);
    const previousEnd = endOfDay(new Date(year, month, 0));
    const inProgress = today >= start && today <= end;
    const previousDays = daysInMonth(previousStart.getFullYear(), previousStart.getMonth());
    return {
      type,
      start,
      end,
      previousStart,
      previousEnd,
      inProgress,
      cutoff: inProgress ? todayEnd : end,
      previousCutoff: inProgress
        ? endOfDay(new Date(previousStart.getFullYear(), previousStart.getMonth(), Math.min(today.getDate(), previousDays)))
        : previousEnd,
      dayCount: countDays(start, end),
    };
  }

  if (type === "year") {
    const year = anchor.getFullYear();
    const start = new Date(year, 0, 1);
    const end = endOfDay(new Date(year, 11, 31));
    const previousStart = new Date(year - 1, 0, 1);
    const previousEnd = endOfDay(new Date(year - 1, 11, 31));
    const inProgress = today >= start && today <= end;
    const previousDays = daysInMonth(year - 1, today.getMonth());
    return {
      type,
      start,
      end,
      previousStart,
      previousEnd,
      inProgress,
      cutoff: inProgress ? todayEnd : end,
      previousCutoff: inProgress
        ? endOfDay(new Date(year - 1, today.getMonth(), Math.min(today.getDate(), previousDays)))
        : previousEnd,
      dayCount: countDays(start, end),
    };
  }

  if (!customStart || !customEnd || customStart.getTime() > customEnd.getTime()) return null;
  const start = startOfDay(customStart);
  const end = endOfDay(customEnd);
  const dayCount = countDays(start, end);
  const previousEnd = endOfDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1));
  const previousStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - dayCount);
  return {
    type,
    start,
    end,
    previousStart,
    previousEnd,
    inProgress: false,
    cutoff: end,
    previousCutoff: previousEnd,
    dayCount,
  };
};

export const getMonthIdsInRange = (start: Date, end: Date): string[] => {
  const ids: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= last) {
    ids.push(getMonthId(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return ids;
};

const within = (transaction: Transaction, start: Date, end: Date): boolean => {
  const time = toDate(transaction.date).getTime();
  return time >= start.getTime() && time <= end.getTime();
};

const newestFirst = (first: Transaction, second: Transaction): number =>
  toDate(second.date).getTime() - toDate(first.date).getTime();

export interface InsightsData {
  status: "loading" | "ready" | "error";
  current: Transaction[];
  previous: Transaction[];
  /** Spending budget for a month view, or null when none is set or the view is not a month. */
  budget: number | null;
  /** Offline and some past month is missing from this device's cache, so totals may be short. */
  offlineGap: boolean;
}

const sumSpendingBudgets = (entries: BudgetEntry[]): number =>
  entries.filter(isSpendingBudget).reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);

/** A month without its own budgets borrows the previous month's, as on the dashboard. */
const loadMonthBudget = async (uid: string, monthStart: Date): Promise<number | null> => {
  const readMonth = async (date: Date): Promise<BudgetEntry[]> => {
    const snapshot = await getDocs(
      query(collection(db, "users", uid, "budgets"), where("month", "==", getMonthId(date)))
    );
    return snapshot.docs.map((entry) => entry.data() as BudgetEntry);
  };
  let entries = await readMonth(monthStart);
  if (entries.length === 0) {
    entries = await readMonth(new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1));
  }
  const total = sumSpendingBudgets(entries);
  return total > 0 ? total : null;
};

/**
 * Loads the month documents covering the period and the one before it.
 * Preview mode filters the sample transactions instead of reading Firestore.
 */
export const useInsightsData = (
  range: PeriodRange | null,
  previewTransactions: Transaction[] | undefined,
  reloadToken: number
): InsightsData => {
  const [data, setData] = useState<InsightsData>({
    status: "loading", current: [], previous: [], budget: null, offlineGap: false,
  });

  useEffect(() => {
    if (!range) {
      setData({ status: "ready", current: [], previous: [], budget: null, offlineGap: false });
      return;
    }

    const split = (entries: Transaction[], budget: number | null, offlineGap = false): InsightsData => {
      const dated = entries.filter((entry) => entry?.date?.seconds !== undefined);
      return {
        status: "ready",
        current: dated.filter((entry) => within(entry, range.start, range.end)).sort(newestFirst),
        previous: dated.filter((entry) => within(entry, range.previousStart, range.previousEnd)),
        budget,
        offlineGap,
      };
    };

    if (previewTransactions) {
      setData(split(previewTransactions, null));
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      setData({ status: "ready", current: [], previous: [], budget: null, offlineGap: false });
      return;
    }

    let cancelled = false;
    setData((current) => ({ ...current, status: "loading" }));

    const load = async () => {
      const monthIds = getMonthIdsInRange(range.previousStart, range.end);
      // One range query instead of a getDoc per month: offline it answers from the cache
      // rather than failing on a month this device never loaded.
      const [snapshot, budget] = await Promise.all([
        getDocs(
          query(
            collection(db, "users", user.uid, "transactions"),
            where(documentId(), ">=", monthIds[0]),
            where(documentId(), "<=", monthIds[monthIds.length - 1])
          )
        ),
        range.type === "month" ? loadMonthBudget(user.uid, range.start) : Promise.resolve(null),
      ]);
      const entries = snapshot.docs.flatMap((month) => (month.data() as MonthlyTransactionsDoc).entries ?? []);
      // shortcut: a month with no entries at all also counts as missing while offline.
      const thisMonth = getMonthId(new Date());
      const found = new Set(snapshot.docs.map((month) => month.id));
      const offlineGap =
        snapshot.metadata.fromCache && !navigator.onLine && monthIds.some((id) => id <= thisMonth && !found.has(id));
      if (!cancelled) setData(split(entries, budget, offlineGap));
    };

    load().catch((error) => {
      console.error("Could not load insights:", error);
      if (!cancelled) setData({ status: "error", current: [], previous: [], budget: null, offlineGap: false });
    });

    return () => {
      cancelled = true;
    };
  }, [range, previewTransactions, reloadToken]);

  return data;
};

export const sumByType = (entries: Transaction[], ...types: Transaction["type"][]): number =>
  entries.filter((entry) => types.includes(entry.type)).reduce((sum, entry) => sum + entry.amount, 0);

export const spentUntil = (entries: Transaction[], cutoff: Date): number =>
  entries
    .filter((entry) => entry.type === "Expense" && toDate(entry.date).getTime() <= cutoff.getTime())
    .reduce((sum, entry) => sum + entry.amount, 0);
