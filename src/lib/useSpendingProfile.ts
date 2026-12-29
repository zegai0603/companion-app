import { useEffect, useMemo, useState } from "react";
import { collection, documentId, getDocs, query, where } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import { getMonthId, toDate } from "./format";
import { SpendingProfile, toDayKey, usualSpendOnWeekday } from "./spendingProfile";
import { ForecastData, MonthForecast, YEARLY_LOOKBACK, forecastMonth, habitProfile, nextMonthOf } from "./spendingForecast";
import { MonthlyTransactionsDoc, RecurringTransaction, Transaction } from "../types/types";

/** Whole months read before the current one. */
const HISTORY_MONTHS = 3;

export interface SpendingHabits {
  loading: boolean;
  profile: SpendingProfile;
  /** Average spend on past days like today that had spending, or null without any. */
  usualToday: number | null;
  /** Spending per local day ("YYYY-MM-DD") over the loaded months, for charts that cross into last month. */
  dailyTotals: Map<string, number>;
  /** What the forecasts are built from, for the assistant's own forecasts. */
  forecastData: ForecastData;
  thisMonth: MonthForecast;
  nextMonth: MonthForecast;
}

const addExpenses = (totals: Map<string, number>, entries: Transaction[]) => {
  entries.forEach((entry) => {
    if (entry.type !== "Expense" || entry?.date?.seconds === undefined) return;
    const key = toDayKey(toDate(entry.date));
    totals.set(key, (totals.get(key) ?? 0) + entry.amount);
  });
};

/**
 * Spending habits from the current month plus the three before it, and the
 * forecasts for this month and next, shared by Today, the trend sheet,
 * Insights, the profile menu and the assistant.
 *
 * `currentMonth` is the live ledger while it shows the current month, or null
 * while Money browses another month; the last current-month ledger is kept.
 * Preview mode passes `previewHistory` instead of reading Firestore; its entries
 * from before the recent months stand in for past years.
 */
export const useSpendingProfile = (
  todayDateKey: string,
  currentMonth: Transaction[] | null,
  rules: RecurringTransaction[],
  previewHistory?: Transaction[]
): SpendingHabits => {
  const [pastMonths, setPastMonths] = useState<Transaction[] | null>(previewHistory ?? null);
  const [pastYears, setPastYears] = useState<Transaction[]>([]);
  const [lastCurrentMonth, setLastCurrentMonth] = useState<Transaction[]>(currentMonth ?? []);
  const monthId = todayDateKey.slice(0, 7);

  useEffect(() => {
    if (currentMonth) setLastCurrentMonth(currentMonth);
  }, [currentMonth]);

  useEffect(() => {
    if (previewHistory) {
      setPastMonths(previewHistory);
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      setPastMonths([]);
      return;
    }
    let cancelled = false;
    const [year, month] = monthId.split("-").map(Number);
    // This month and next in each past year, for yearly payments.
    const yearMonths = Array.from({ length: YEARLY_LOOKBACK }, (_, index) => [0, 1].map((offset) =>
      getMonthId(new Date(year - 1 - index, month - 1 + offset, 1)))).flat();
    getDocs(query(collection(db, "users", user.uid, "transactions"), where(documentId(), "in", yearMonths)))
      .then((snapshot) => {
        if (!cancelled) setPastYears(snapshot.docs.flatMap((past) => (past.data() as MonthlyTransactionsDoc).entries ?? []));
      })
      .catch((error) => console.error("Could not load past years' spending:", error));
    // A range query rather than a getDoc per month: offline it keeps whichever months are cached.
    getDocs(
      query(
        collection(db, "users", user.uid, "transactions"),
        where(documentId(), ">=", getMonthId(new Date(year, month - 1 - HISTORY_MONTHS, 1))),
        where(documentId(), "<=", getMonthId(new Date(year, month - 2, 1)))
      )
    )
      .then((snapshot) => {
        if (cancelled) return;
        setPastMonths(snapshot.docs.flatMap((past) => (past.data() as MonthlyTransactionsDoc).entries ?? []));
      })
      .catch((error) => {
        console.error("Could not load spending history:", error);
        if (!cancelled) setPastMonths([]);
      });
    return () => {
      cancelled = true;
    };
  }, [monthId, previewHistory]);

  return useMemo(() => {
    const [year, month] = monthId.split("-").map(Number);
    const historyStart = getMonthId(new Date(year, month - 1 - HISTORY_MONTHS, 1));
    const monthOf = (entry: Transaction) => getMonthId(toDate(entry.date));
    const dated = (entries: Transaction[]) => entries.filter((entry) => entry?.date?.seconds !== undefined);
    const history = [
      ...dated(pastMonths ?? []).filter((entry) => monthOf(entry) >= historyStart && monthOf(entry) < monthId),
      // After a month rollover the kept ledger can belong to the month now read as history.
      ...dated(currentMonth ?? lastCurrentMonth).filter((entry) => monthOf(entry) === monthId),
    ];
    const totals = new Map<string, number>();
    addExpenses(totals, history);
    const forecastData: ForecastData = {
      todayKey: todayDateKey,
      history,
      pastYears: previewHistory ? dated(previewHistory).filter((entry) => monthOf(entry) < historyStart) : pastYears,
      rules,
    };
    return {
      loading: pastMonths === null,
      profile: habitProfile(history, todayDateKey),
      usualToday: usualSpendOnWeekday(totals, todayDateKey),
      dailyTotals: totals,
      forecastData,
      thisMonth: forecastMonth(forecastData, monthId),
      nextMonth: forecastMonth(forecastData, nextMonthOf(todayDateKey)),
    };
  }, [currentMonth, lastCurrentMonth, monthId, pastMonths, pastYears, previewHistory, rules, todayDateKey]);
};
