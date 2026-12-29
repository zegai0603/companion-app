/**
 * The Personal daily limit: learns how spending usually falls across the week
 * from the user's own history, then shapes the allowance, the budget pace and
 * the month-end forecast (spendingForecast.ts) around it.
 *
 * Pure functions over daily totals keyed by local date ("YYYY-MM-DD"), so the
 * maths can be tested without Firebase.
 */

/** Days of history needed before Personal replaces Dynamic. Four of each weekday. */
export const PERSONAL_MIN_DAYS = 28;
/** Days with any spending needed in that history, so a mostly empty ledger does not count. */
export const PERSONAL_MIN_SPENDING_DAYS = 10;

/** A day above this many times the median spending day of its group is treated as a one-off and capped. */
const OUTLIER_FACTOR = 3;
/** How strongly each weekday is pulled toward its weekday or weekend group while samples are few. */
const GROUP_PULL = 4;
/** No day's share falls below this fraction of an average day, so a quiet day never gets nothing. */
const MIN_WEIGHT = 0.2;

const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

export const toDayKey = (date: Date): string =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");

export const fromDayKey = (key: string): Date => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const addDays = (date: Date, count: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export interface SpendingProfile {
  /** Enough history to use Personal; otherwise Dynamic is used. */
  ready: boolean;
  /** Days from the first logged expense in the window up to yesterday. */
  trackedDays: number;
  /** Learned spend for each weekday, indexed like Date.getDay() (0 = Sunday). */
  expected: number[];
  /** `expected` relative to an average day (mean 1), used to share out a budget. */
  weights: number[];
  weekdayAverage: number;
  weekendAverage: number;
}

/**
 * Learns the weekly rhythm from spending before `todayKey`.
 * Every day from the first logged expense counts, including days with nothing spent.
 */
export const buildSpendingProfile = (dailyTotals: Map<string, number>, todayKey: string): SpendingProfile => {
  const pastKeys = [...dailyTotals.keys()].filter((key) => key < todayKey && (dailyTotals.get(key) ?? 0) > 0).sort();
  const today = fromDayKey(todayKey);
  const days: { weekday: number; amount: number }[] = [];
  if (pastKeys.length) {
    for (let date = fromDayKey(pastKeys[0]); date < today; date = addDays(date, 1)) {
      days.push({ weekday: date.getDay(), amount: Math.max(dailyTotals.get(toDayKey(date)) ?? 0, 0) });
    }
  }

  const spendingDays = days.filter((day) => day.amount > 0).map((day) => day.amount);
  // Caps come from the same group, so big weekends are a habit but a rent day is not.
  const capFor = (weekend: boolean) =>
    OUTLIER_FACTOR * median(days.filter((day) => day.amount > 0 && isWeekend(day.weekday) === weekend).map((day) => day.amount));
  const caps = { weekday: capFor(false), weekend: capFor(true) };
  const capped = days.map((day) => ({
    ...day,
    amount: Math.min(day.amount, isWeekend(day.weekday) ? caps.weekend : caps.weekday),
  }));

  const averageOf = (entries: { amount: number }[]) =>
    entries.length ? entries.reduce((sum, entry) => sum + entry.amount, 0) / entries.length : 0;
  const weekdayAverage = averageOf(capped.filter((day) => !isWeekend(day.weekday)));
  const weekendAverage = averageOf(capped.filter((day) => isWeekend(day.weekday)));

  const expected = Array.from({ length: 7 }, (_, weekday) => {
    const samples = capped.filter((day) => day.weekday === weekday);
    const groupAverage = isWeekend(weekday) ? weekendAverage : weekdayAverage;
    const total = samples.reduce((sum, day) => sum + day.amount, 0);
    return (total + GROUP_PULL * groupAverage) / (samples.length + GROUP_PULL);
  });

  const mean = expected.reduce((sum, value) => sum + value, 0) / 7;
  const weights = expected.map((value) => (mean > 0 ? Math.max(value, MIN_WEIGHT * mean) / mean : 1));

  return {
    ready: days.length >= PERSONAL_MIN_DAYS && spendingDays.length >= PERSONAL_MIN_SPENDING_DAYS,
    trackedDays: days.length,
    expected,
    weights,
    weekdayAverage,
    weekendAverage,
  };
};

const monthDays = (anyDay: Date): Date[] => {
  const count = new Date(anyDay.getFullYear(), anyDay.getMonth() + 1, 0).getDate();
  return Array.from({ length: count }, (_, index) => new Date(anyDay.getFullYear(), anyDay.getMonth(), index + 1));
};

/** Today's share of what is left, weighted by how much each remaining day usually takes. */
export const personalAllowance = (profile: SpendingProfile, remaining: number, today: Date): number => {
  const ahead = monthDays(today).filter((date) => date.getDate() >= today.getDate());
  const total = ahead.reduce((sum, date) => sum + profile.weights[date.getDay()], 0);
  return total > 0 ? (remaining * profile.weights[today.getDay()]) / total : remaining / Math.max(ahead.length, 1);
};

/**
 * The Personal limit Today gave on each day of the month so far, indexed by day of month − 1:
 * that morning's remainder shared by the rhythm.
 */
export const personalDayLimits = (
  profile: SpendingProfile,
  today: Date,
  budget: number,
  /** Spending on each day of the month so far, indexed by day of month − 1. */
  dailySpend: number[]
): number[] => {
  let spentBefore = 0;
  return monthDays(today)
    .filter((date) => date.getDate() <= today.getDate())
    .map((date, index) => {
      const limit = personalAllowance(profile, budget - spentBefore, date);
      spentBefore += dailySpend[index] ?? 0;
      return limit;
    });
};

/** Cumulative share (0–1) of a period's budget that should be used by the end of each date. */
export const cumulativeShares = (profile: SpendingProfile, dates: Date[]): number[] => {
  const total = dates.reduce((sum, date) => sum + profile.weights[date.getDay()], 0);
  let running = 0;
  return dates.map((date, index) => {
    running += profile.weights[date.getDay()];
    return total > 0 ? running / total : (index + 1) / dates.length;
  });
};

/**
 * Usual spend on today's weekday when there is no budget: the average of past
 * same-weekday days that had spending. Null when there are none.
 */
export const usualSpendOnWeekday = (dailyTotals: Map<string, number>, todayKey: string): number | null => {
  const weekday = fromDayKey(todayKey).getDay();
  const samples = [...dailyTotals.entries()]
    .filter(([key, amount]) => key < todayKey && amount > 0 && fromDayKey(key).getDay() === weekday)
    .map(([, amount]) => amount);
  return samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : null;
};
