import React, { FormEvent, Suspense, lazy, useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { auth } from "../firebaseConfig";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { List, ListRow } from "@/components/ui/list-row";
import { SectionHeader } from "@/components/ui/section-header";
import { ProgressBar, budgetTone } from "@/components/ui/progress-bar";
import { Sparkline } from "@/components/ui/sparkline";
import { ContourPattern } from "@/components/ui/contour-pattern";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/skeleton";
import { PageSection, PageStack } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n";
import { CategoryIcon, isSpendingBudget } from "@/lib/categories";
import { formatDate, formatMoney, toDate } from "@/lib/format";
import { cumulativeShares, personalAllowance, personalDayLimits } from "@/lib/spendingProfile";
import type { SpendingHabits } from "@/lib/useSpendingProfile";
import {
  formatDateKey,
  getOrderedTasks,
  getTaskDueMeta,
  isTodayVisibleTask,
  parseDateKey,
} from "@/lib/tasks";
import {
  buildNewTask,
  completedTaskPatch,
  createPreviewId,
  restoreTaskPatch,
  saveNewTask,
  updateTaskDoc,
} from "@/lib/taskActions";
import TransactionRow from "./TransactionRow";
import TodayEvents from "./today/TodayEvents";
import type { CalendarEvent } from "@/lib/calendar";

// The trend sheet carries the chart library, so it loads on first open.
const SpendingTrendSheet = lazy(() => import("./today/SpendingTrendSheet"));
import {
  BudgetEntry,
  TaskItem,
  Transaction,
} from "../types/types";

export type DailyLimitMode = "dynamic" | "fixed" | "personal";

interface TodayViewProps {
  transactions: Transaction[];
  monthlyBudgets: BudgetEntry[];
  tasks: TaskItem[];
  todayDateKey: string;
  isLoading: boolean;
  isPreview: boolean;
  limitMode: DailyLimitMode;
  spendingHabits: SpendingHabits;
  onTasksChange: (update: (tasks: TaskItem[]) => TaskItem[]) => void;
  onEditTransaction: (transaction: Transaction) => void;
  onOpenTasks: () => void;
  onOpenBudget: () => void;
  onOpenLedger: () => void;
  onOpenInsights: () => void;
  events: CalendarEvent[];
  onOpenCalendar: () => void;
}

const isExpense = (transaction: Transaction) => transaction.type === "Expense";

const dayKeyOf = (transaction: Transaction) => formatDateKey(toDate(transaction.date));

const TodayView: React.FC<TodayViewProps> = ({
  transactions,
  monthlyBudgets,
  tasks,
  todayDateKey,
  isLoading,
  isPreview,
  limitMode,
  spendingHabits,
  onTasksChange,
  onEditTransaction,
  onOpenTasks,
  onOpenBudget,
  onOpenLedger,
  onOpenInsights,
  events,
  onOpenCalendar,
}) => {
  const { t, locale } = useLanguage();
  const toast = useToast();
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [isTrendOpen, setIsTrendOpen] = useState(false);

  const today = parseDateKey(todayDateKey);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - today.getDate() + 1;

  const spendingBudgets = monthlyBudgets.filter(isSpendingBudget);
  const totalBudget = spendingBudgets.reduce((sum, budget) => sum + budget.amount, 0);
  const hasBudget = totalBudget > 0;

  const expenses = transactions.filter(isExpense);
  const spentToday = expenses.filter((entry) => dayKeyOf(entry) === todayDateKey).reduce((sum, entry) => sum + entry.amount, 0);
  const spentThisMonth = expenses.reduce((sum, entry) => sum + entry.amount, 0);
  const spentBeforeToday = Math.max(spentThisMonth - spentToday, 0);
  // Without a budget: the usual spend on this weekday, else this month's daily average.
  const expected = spendingHabits.loading
    ? null
    : spendingHabits.usualToday ?? spentThisMonth / Math.max(today.getDate(), 1);
  const { profile } = spendingHabits;
  // Personal falls back to Dynamic until there is enough history to learn from.
  const isPersonal = limitMode === "personal" && profile.ready;

  const allowance = hasBudget
    ? limitMode === "fixed"
      ? totalBudget / daysInMonth
      : isPersonal
        ? personalAllowance(profile, totalBudget - spentBeforeToday, today)
        : (totalBudget - spentBeforeToday) / Math.max(daysLeft, 1)
    : expected;
  const safeToSpend = allowance === null ? null : allowance - spentToday;
  const monthLeft = totalBudget - spentThisMonth;
  // Where spending should be by tonight: an even share, or the usual rhythm under Personal.
  const monthProgress = isPersonal
    ? cumulativeShares(
        profile,
        Array.from({ length: daysInMonth }, (_, index) => new Date(today.getFullYear(), today.getMonth(), index + 1))
      )[today.getDate() - 1] * 100
    : (today.getDate() / daysInMonth) * 100;
  const spendProgress = hasBudget ? (spentThisMonth / totalBudget) * 100 : 0;

  // Under Personal each day of the month has its own limit, so the bars' line steps.
  const dayLimits = useMemo(() => {
    if (!isPersonal || !hasBudget) return null;
    const dailySpend = Array.from({ length: today.getDate() }, (_, index) => {
      const key = formatDateKey(new Date(today.getFullYear(), today.getMonth(), index + 1));
      return expenses.filter((entry) => dayKeyOf(entry) === key).reduce((sum, entry) => sum + entry.amount, 0);
    });
    return personalDayLimits(profile, today, totalBudget, dailySpend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPersonal, hasBudget, profile, totalBudget, expenses.length, spentThisMonth, todayDateKey]);

  // Days from last month come from the loaded history; this month's from the live ledger.
  const lastSevenDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - index));
      const key = formatDateKey(date);
      const inMonth = date.getMonth() === today.getMonth();
      const value = inMonth
        ? expenses.filter((entry) => dayKeyOf(entry) === key).reduce((sum, entry) => sum + entry.amount, 0)
        : spendingHabits.dailyTotals.get(key) ?? 0;
      const limit = dayLimits && inMonth ? dayLimits[date.getDate() - 1] : undefined;
      return { key, date, value, limit, label: `${formatDate(date, "weekdayDay", locale)}: ${formatMoney(value)}` };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses.length, spentThisMonth, todayDateKey, locale, dayLimits, spendingHabits.dailyTotals]);

  const budgetAlerts = useMemo(
    () =>
      spendingBudgets
        .map((budget) => ({
          ...budget,
          spent: expenses.filter((entry) => entry.category === budget.category).reduce((sum, entry) => sum + entry.amount, 0),
        }))
        .filter((budget) => budget.amount > 0 && budget.spent / budget.amount >= 0.8)
        .sort((first, second) => second.spent / second.amount - first.spent / first.amount),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monthlyBudgets, transactions]
  );

  const todayTasks = useMemo(
    () => getOrderedTasks(tasks.filter((task) => isTodayVisibleTask(task, todayDateKey)), "todayOrder"),
    [tasks, todayDateKey]
  );

  const todayEntries = transactions.filter((entry) => dayKeyOf(entry) === todayDateKey);

  const applyTaskPatch = (task: TaskItem, patch: Partial<TaskItem>) => {
    onTasksChange((current) => current.map((item) => (item.id === task.id ? { ...item, ...patch } : item)));
    const user = auth.currentUser;
    if (user && task.id) updateTaskDoc(user.uid, task.id, patch);
  };

  const completeTask = (task: TaskItem) => {
    applyTaskPatch(task, completedTaskPatch(task, todayDateKey));
    toast({
      message: t("Completed “{title}”", { title: task.title }),
      action: { label: t("Undo"), onAction: () => applyTaskPatch(task, restoreTaskPatch(task)) },
    });
  };

  const addTask = async (event: FormEvent) => {
    event.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const draft = buildNewTask({ title, addToToday: true }, tasks, todayDateKey);
    setNewTaskTitle("");
    try {
      const user = auth.currentUser;
      const id = user && !isPreview ? await saveNewTask(user.uid, draft) : createPreviewId("task");
      onTasksChange((current) => (current.some((task) => task.id === id) ? current : [...current, { ...draft, id }]));
    } catch (error) {
      console.error("Could not add task:", error);
      setNewTaskTitle(title);
      toast({ message: t("Could not save. Check your connection and try again."), tone: "negative" });
    }
  };

  return (
    <PageStack>
      <section aria-labelledby="safe-to-spend" className="hero-surface overflow-hidden rounded-lg p-4 sm:p-5">
        <ContourPattern />
        <p className="text-sm text-white/75">{formatDate(today, "full", locale)}</p>
        <div className="mt-3 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 id="safe-to-spend" className="text-sm font-medium text-white/80">
              {hasBudget ? t("Safe to spend today") : t("Spent today")}
            </h2>
            <p className="num mt-1 text-display font-semibold">
              {hasBudget ? formatMoney(safeToSpend ?? 0) : formatMoney(spentToday)}
            </p>
            {hasBudget ? (
              <p className="num mt-1 text-sm text-white/75">
                {t("Spent {amount} today", { amount: formatMoney(spentToday) })}
                {" · "}
                {t("{count} days left", { count: daysLeft })}
              </p>
            ) : (
              expected !== null &&
              expected > 0 && (
                <p className="num mt-1 text-sm text-white/75">
                  {t("Usually {amount} on this weekday", { amount: formatMoney(expected) })}
                </p>
              )
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsTrendOpen(true)}
            aria-label={t("Open spending trend")}
            className="-m-2 w-28 shrink-0 rounded-md p-2 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:w-36"
          >
            <Sparkline
              bars={lastSevenDays}
              limit={allowance ?? undefined}
              label={t("Spending over the last 7 days")}
              barClassName="fill-white/30"
              activeClassName="fill-white"
              limitClassName="stroke-white/60"
            />
            <span className="mt-1 flex items-center justify-end gap-0.5 text-xs text-white/70">
              {t("Last 7 days")}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>

        {hasBudget ? (
          <div className="mt-4 text-white">
            <ProgressBar
              value={spendProgress}
              marker={monthProgress}
              tone={spendProgress > monthProgress + 5 ? "caution" : "inverse"}
              label={t("Share of the monthly budget spent")}
              trackClassName="bg-white/20"
            />
            <div className="num mt-2 flex justify-between text-xs text-white/75">
              <span>{t("{spent} of {budget}", { spent: formatMoney(spentThisMonth, { cents: false }), budget: formatMoney(totalBudget, { cents: false }) })}</span>
              <span className="font-medium text-white">
                {monthLeft >= 0
                  ? t("{amount} left this month", { amount: formatMoney(monthLeft) })
                  : t("{amount} over budget", { amount: formatMoney(-monthLeft) })}
              </span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenBudget}
            className="mt-4 flex min-h-11 w-full items-center justify-between rounded-md bg-white/10 px-3 text-left text-sm text-white hover:bg-white/15"
          >
            {t("Set a monthly budget to get a daily limit")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </section>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <PageSection aria-labelledby="activity-title">
            <SectionHeader
              id="activity-title"
              title={t("Today’s activity")}
              count={todayEntries.length}
              action={
                <Button variant="link" size="sm" onClick={onOpenLedger}>
                  {t("Ledger")}
                </Button>
              }
            />
            {isLoading ? (
              <ListSkeleton rows={2} />
            ) : todayEntries.length === 0 ? (
              <div className="rounded-lg border bg-surface">
                <EmptyState title={t("Nothing logged today")} description={t("Tap + to log what you spend.")} />
              </div>
            ) : (
              <List>
                {todayEntries.map((entry) => (
                  <TransactionRow key={entry.id} transaction={entry} onSelect={() => onEditTransaction(entry)} />
                ))}
              </List>
            )}
          </PageSection>
        </div>
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <TodayEvents events={events} todayDateKey={todayDateKey} onOpenCalendar={onOpenCalendar} />
          <PageSection aria-labelledby="focus-title">
            <SectionHeader
              id="focus-title"
              title={t("Focus")}
              count={todayTasks.length}
              action={
                <Button variant="link" size="sm" onClick={onOpenTasks}>
                  {t("All tasks")}
                </Button>
              }
            />
            <List>
              {todayTasks.map((task) => {
                const due = getTaskDueMeta(task.dueDate, todayDateKey);
                const urgent = due.dayDelta !== null && due.dayDelta <= 0;
                return (
                  <div key={task.id ?? task.title} role="listitem" className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                    <Checkbox
                      aria-label={t("Complete “{title}”", { title: task.title })}
                      checked={false}
                      onCheckedChange={() => completeTask(task)}
                    />
                    <span className="min-w-0 flex-1 truncate text-base">{task.title}</span>
                    {due.dayDelta !== null && task.dueDate && (
                      <span className={`shrink-0 text-sm ${urgent ? "font-medium text-caution" : "text-subtle"}`}>
                        {due.dayDelta < 0
                          ? t("Overdue")
                          : due.dayDelta === 0
                            ? t("Today")
                            : due.dayDelta === 1
                              ? t("Tomorrow")
                              : formatDate(parseDateKey(task.dueDate), "day", locale)}
                      </span>
                    )}
                  </div>
                );
              })}
              <form onSubmit={addTask} role="listitem" className="flex min-h-14 items-center gap-3 px-4">
                <Plus className="h-[22px] w-[22px] shrink-0 text-subtle" aria-hidden="true" />
                <input
                  value={newTaskTitle}
                  onChange={(event) => setNewTaskTitle(event.target.value)}
                  placeholder={t("Add a task for today")}
                  aria-label={t("Add a task for today")}
                  enterKeyHint="done"
                  className="h-11 min-w-0 flex-1 bg-transparent text-base placeholder:text-subtle focus:outline-none"
                />
                {newTaskTitle.trim() && (
                  <Button type="submit" size="sm">
                    {t("Add")}
                  </Button>
                )}
              </form>
            </List>
          </PageSection>

          {budgetAlerts.length > 0 && (
            <PageSection aria-labelledby="budget-alerts">
              <SectionHeader id="budget-alerts" title={t("Budgets to watch")} />
              <List>
                {budgetAlerts.map((budget) => (
                  <ListRow
                    key={budget.category}
                    role="listitem"
                    onSelect={onOpenBudget}
                    leading={<CategoryIcon category={budget.category} />}
                    title={t(budget.category)}
                    meta={
                      <ProgressBar
                        className="mt-1.5"
                        value={(budget.spent / budget.amount) * 100}
                        tone={budgetTone(budget.spent, budget.amount)}
                        label={t("{category} budget used", { category: t(budget.category) })}
                      />
                    }
                    trailing={
                      <span className={`num text-sm font-medium ${budget.spent > budget.amount ? "text-negative" : "text-caution"}`}>
                        {budget.spent > budget.amount
                          ? t("{amount} over", { amount: formatMoney(budget.spent - budget.amount, { cents: false }) })
                          : t("{amount} left", { amount: formatMoney(budget.amount - budget.spent, { cents: false }) })}
                      </span>
                    }
                  />
                ))}
              </List>
            </PageSection>
          )}
        </div>
      </div>

      {isTrendOpen && (
        <Suspense fallback={null}>
          <SpendingTrendSheet
            open={isTrendOpen}
            onOpenChange={setIsTrendOpen}
            transactions={transactions}
            todayDateKey={todayDateKey}
            monthlyBudget={totalBudget}
            dailyLimit={allowance}
            recentDays={lastSevenDays}
            limitMode={limitMode}
            profile={profile}
            thisMonth={spendingHabits.thisMonth}
            nextMonth={spendingHabits.nextMonth}
            onOpenInsights={() => {
              setIsTrendOpen(false);
              onOpenInsights();
            }}
          />
        </Suspense>
      )}
    </PageStack>
  );
};


export default TodayView;
