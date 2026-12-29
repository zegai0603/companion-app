import React, { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SectionHeader } from "@/components/ui/section-header";
import { SparkBar, Sparkline } from "@/components/ui/sparkline";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatDate, formatMoney, toDate } from "@/lib/format";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import type { SpendingProfile } from "@/lib/spendingProfile";
import type { MonthForecast } from "@/lib/spendingForecast";
import PersonalNote from "./PersonalNote";
import PaceChart from "../insights/PaceChart";
import { buildRange } from "../insights/period";
import type { DailyLimitMode } from "../TodayView";
import { Transaction } from "../../types/types";

export interface RecentDay extends SparkBar {
  date: Date;
}

interface SpendingTrendSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** This month's transactions. */
  transactions: Transaction[];
  todayDateKey: string;
  /** Total spending budget for the month; 0 when none is set. */
  monthlyBudget: number;
  /** Today's daily limit, drawn on the daily bars when known. */
  dailyLimit: number | null;
  /** The last seven days, as on the Today hero, with each day's own limit under Personal. */
  recentDays: RecentDay[];
  limitMode: DailyLimitMode;
  /** Learned weekly rhythm; shapes the budget pace when Personal is on. */
  profile: SpendingProfile;
  thisMonth: MonthForecast;
  nextMonth: MonthForecast;
  onOpenInsights: () => void;
}

/** This month's spending burn: cumulative spend against budget pace, then each day's spend. */
const SpendingTrendSheet: React.FC<SpendingTrendSheetProps> = ({
  open,
  onOpenChange,
  transactions,
  todayDateKey,
  monthlyBudget,
  dailyLimit,
  recentDays,
  limitMode,
  profile,
  thisMonth,
  nextMonth,
  onOpenInsights,
}) => {
  const { t, locale } = useLanguage();
  const today = parseDateKey(todayDateKey);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const dayOfMonth = today.getDate();
  const hasBudget = monthlyBudget > 0;

  const range = useMemo(() => buildRange("month", today, null, null, today), [todayDateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => {
    const totals = new Map<string, number>();
    transactions.forEach((entry) => {
      if (entry.type !== "Expense") return;
      const key = formatDateKey(toDate(entry.date));
      totals.set(key, (totals.get(key) ?? 0) + entry.amount);
    });
    return Array.from({ length: dayOfMonth }, (_, index) => {
      const key = formatDateKey(new Date(today.getFullYear(), today.getMonth(), index + 1));
      return totals.get(key) ?? 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, todayDateKey]);

  const spent = days.reduce((sum, value) => sum + value, 0);
  const average = spent / Math.max(dayOfMonth, 1);
  const isPersonal = limitMode === "personal" && profile.ready;
  // Without enough history to forecast, the month-end figure is the average so far.
  const projected = thisMonth.ready ? thisMonth.total : average * daysInMonth;
  const paymentsOf = (forecast: MonthForecast) =>
    [...forecast.bills, ...forecast.yearly].reduce((sum, item) => sum + item.amount, 0);
  const paymentsDue = paymentsOf(thisMonth);
  const nextPayments = paymentsOf(nextMonth);
  const hasDayLimits = recentDays.some((day) => typeof day.limit === "number");
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const over = hasBudget && projected > monthlyBudget;
  // Bar widths as shares of whichever is larger, the budget or the month-end figure.
  const share = (value: number) => (value / Math.max(monthlyBudget, projected, 1)) * 100;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Spending trend")}</DialogTitle>
          <DialogDescription>
            {t("{month} so far", { month: formatDate(today, "month", locale) })}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="gap-5">
          <section aria-labelledby="trend-outlook" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              <div className="flex flex-col">
                <span id="trend-outlook" className="text-sm text-muted-foreground">
                  {thisMonth.ready
                    ? t("Forecast by {date}", { date: formatDate(monthEnd, "day", locale) })
                    : t("At this pace by {date}", { date: formatDate(monthEnd, "day", locale) })}
                </span>
                <strong className="num text-display font-semibold">{formatMoney(projected, { cents: false })}</strong>
              </div>
              {hasBudget && (
                <span className={cn("num pb-1 text-sm font-medium", over ? "text-negative" : "text-positive")}>
                  {over
                    ? t("{amount} over budget", { amount: formatMoney(projected - monthlyBudget, { cents: false }) })
                    : t("{amount} under budget", { amount: formatMoney(monthlyBudget - projected, { cents: false }) })}
                </span>
              )}
            </div>
            {hasBudget && (
              <div className="flex flex-col gap-1.5">
                {/* Spent, then what the rest of the month adds, against the budget mark. */}
                <div role="img" aria-label={t("Spent {spent} of {budget}, {projected} expected", {
                  spent: formatMoney(spent, { cents: false }), budget: formatMoney(monthlyBudget, { cents: false }), projected: formatMoney(projected, { cents: false }),
                })} className="relative flex h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <span className="bg-primary" style={{ width: `${share(spent)}%` }} />
                  <span className={over ? "bg-negative/40" : "bg-primary/30"} style={{ width: `${share(projected) - share(spent)}%` }} />
                  {over && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${share(monthlyBudget)}%` }} />}
                </div>
                <div className="num flex justify-between text-xs text-muted-foreground">
                  <span><span className="font-medium text-foreground">{formatMoney(spent, { cents: false })}</span> {t("spent")}</span>
                  <span>{t("Budget {amount}", { amount: formatMoney(monthlyBudget, { cents: false }) })}</span>
                </div>
              </div>
            )}
            <p className="num text-xs text-muted-foreground">
              {[
                !hasBudget && `${formatMoney(spent, { cents: false })} ${t("spent")}`,
                t("{amount} a day", { amount: formatMoney(average, { cents: false }) }),
                t("{count} days left", { count: daysInMonth - dayOfMonth }),
                paymentsDue > 0 && t("{amount} in upcoming payments", { amount: formatMoney(paymentsDue, { cents: false }) }),
              ].filter(Boolean).join(" · ")}
            </p>
            {nextMonth.ready && (
              <p className="num text-xs text-muted-foreground">
                {nextPayments > 0
                  ? t("Next month about {amount}, including {payments} in upcoming payments", {
                      amount: formatMoney(nextMonth.total, { cents: false }),
                      payments: formatMoney(nextPayments, { cents: false }),
                    })
                  : t("Next month about {amount}", { amount: formatMoney(nextMonth.total, { cents: false }) })}
              </p>
            )}
            {limitMode === "personal" && <PersonalNote profile={profile} className="bg-transparent p-0 text-xs" />}
          </section>

          <section aria-labelledby="trend-daily" className="flex flex-col gap-2">
            <SectionHeader id="trend-daily" title={t("Last 7 days")} />
            <div className="rounded-lg border bg-surface p-3 sm:p-4">
              <Sparkline
                bars={recentDays}
                limit={dailyLimit && dailyLimit > 0 ? dailyLimit : undefined}
                label={t("Spending over the last 7 days")}
                className="h-28"
              />
              <ol className="num mt-2 grid grid-cols-7 gap-[3%] text-center text-xs">
                {recentDays.map((day, index) => {
                  const limit = day.limit ?? (index === recentDays.length - 1 ? dailyLimit : null);
                  const over = typeof limit === "number" && limit > 0 && day.value > limit;
                  return (
                    <li key={day.key} className="flex min-w-0 flex-col">
                      <span className={index === recentDays.length - 1 ? "font-medium text-foreground" : "text-subtle"}>
                        {index === recentDays.length - 1 ? t("Today") : formatDate(day.date, "weekday", locale)}
                      </span>
                      <span className={over ? "font-medium text-negative" : "text-foreground"}>
                        {formatMoney(day.value, { cents: false })}
                      </span>
                      {hasDayLimits && typeof day.limit === "number" && (
                        <span className="text-subtle">/{formatMoney(day.limit, { cents: false })}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {dailyLimit !== null && dailyLimit > 0 && (
                <p className="num mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span aria-hidden="true" className="w-4 border-t border-dashed border-foreground/40" />
                  {hasDayLimits
                    ? t("Daily limit by day · {amount} today", { amount: formatMoney(dailyLimit) })
                    : `${t("Daily limit")} · ${formatMoney(dailyLimit)}`}
                </p>
              )}
            </div>
          </section>

          {range && (
            <section aria-labelledby="trend-burn" className="flex flex-col gap-2">
              <SectionHeader id="trend-burn" title={hasBudget ? t("Against your budget") : t("Month so far")} />
              <PaceChart
                range={range}
                transactions={transactions}
                baseline={hasBudget ? { kind: "budget", amount: monthlyBudget } : null}
                habit={isPersonal ? profile : null}
                forecast={thisMonth.ready ? thisMonth.path : null}
              />
            </section>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onOpenInsights} className="w-full sm:w-auto">
            {t("Open Insights")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SpendingTrendSheet;
