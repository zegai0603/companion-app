import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { signOut, User as FirebaseUser } from "firebase/auth";
import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  QuerySnapshot,
  Timestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { auth, db } from "../firebaseConfig";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n";
import { formatDate, getMonthId, toDate } from "@/lib/format";
import { usePreference } from "@/lib/preferences";
import { useSpendingProfile } from "@/lib/useSpendingProfile";
import { useTaskReminders } from "@/lib/taskReminders";
import { getTodayDateKey, parseDateKey } from "@/lib/tasks";
import {
  addTransaction,
  compareTransactionsNewestFirst,
  removeTransaction,
} from "@/lib/transactionActions";
import { cn } from "@/lib/utils";
import TodayView, { DailyLimitMode } from "./TodayView";
import CaptureSheet from "./CaptureSheet";
import Notifications from "./Notifications";
import ProfileMenu, { getInitials } from "./ProfileMenu";
import { BottomDock, Destination, DESTINATIONS, isDestination, SECONDARY_DESTINATIONS, SideRail } from "./AppNav";
import SaveStatus from "./SaveStatus";
import { queueWrite, subscribeSyncFailures } from "@/lib/localSaves";
import { useCalendar } from "@/lib/useCalendar";
import type { CalendarEvent } from "@/lib/calendar";
import { SophosMark } from "./SophosIcons";
import type { MoneyTab } from "./MoneyWorkspace";
import { getOwedDays } from "./money/recurringSchedule";
import { useTaskNormalization } from "./tasks/useTaskLists";
import { useTaskWrites } from "./tasks/useTaskWrites";
import {
  BudgetEntry,
  Goal,
  MonthlyTransactionsDoc,
  NotificationEntry,
  RecurringTransaction,
  TaskGroup,
  TaskItem,
  Transaction,
  UserProfileData,
} from "../types/types";

const MoneyWorkspace = lazy(() => import("./MoneyWorkspace"));
const TasksWorkspace = lazy(() => import("./TasksWorkspace"));
const Stats = lazy(() => import("./Stats"));
const Calendar = lazy(() => import("./Calendar"));
const loadVoiceAssistant = () => import("./VoiceAssistant");
const VoiceAssistant = lazy(loadVoiceAssistant);

const WorkspaceLoading: React.FC = () => (
  <div className="flex flex-col gap-4">
    <Skeleton className="h-10 w-full rounded-md" />
    <Skeleton className="h-24 w-full rounded-lg" />
    <ListSkeleton rows={4} />
  </div>
);

// Hide legacy budget-target nudges until stored daily-limit documents are removed.
const getVisibleNotifications = (entries: NotificationEntry[]): NotificationEntry[] =>
  entries.filter((notification) => notification.type !== "daily-limit");

// Postings and stamps this session has queued, so a refused write is not retried in a loop.
const queuedPostings = new Set<string>();

/**
 * Writes the entries each rule owes, including days the app was not open, once per rule per day.
 * Returns how many were for earlier days. Runs only on rules the server has confirmed: an offline
 * device's cache may predate another device's posting that the user then deleted, and a queued
 * write cannot be withdrawn, so offline postings wait for the connection.
 */
const postOwedRecurringTransactions = (uid: string, rules: RecurringTransaction[]): number => {
  const today = parseDateKey(getTodayDateKey());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const batch = writeBatch(db);
  const byMonth = new Map<string, Transaction[]>();
  let writes = 0;
  let missed = 0;
  for (const rule of rules) {
    if (!rule.id) continue;
    const ruleRef = doc(db, "users", uid, "recurringTransactions", rule.id);
    // The id is the same on every device, so simultaneous postings merge into one entry.
    const idFor = (day: Date) => `recurring-${rule.id}-${day.getTime()}`;
    const days = getOwedDays(rule, today).filter((day) => !queuedPostings.has(idFor(day)));
    for (const day of days) {
      queuedPostings.add(idFor(day));
      if (day < today) missed++;
      const month = getMonthId(day);
      byMonth.set(month, [...(byMonth.get(month) ?? []), {
        id: idFor(day),
        amount: rule.amount,
        description: rule.description,
        category: rule.category,
        type: rule.type,
        date: Timestamp.fromDate(day),
      }]);
    }
    if (days.length > 0) {
      batch.update(ruleRef, { lastAdded: Timestamp.fromDate(days[days.length - 1]) });
      writes++;
    } else if (!rule.lastAdded && !queuedPostings.has(rule.id)) {
      // Marks where a new rule starts, so its first day is not lost if the app is closed then.
      queuedPostings.add(rule.id);
      batch.update(ruleRef, { lastAdded: Timestamp.fromDate(yesterday) });
      writes++;
    }
  }
  byMonth.forEach((entries, month) =>
    batch.set(doc(db, "users", uid, "transactions", month), { entries: arrayUnion(...entries) }, { merge: true }));
  if (writes > 0) queueWrite(batch.commit());
  return missed;
};

export interface DashboardPreviewData {
  transactions: Transaction[];
  monthlyBudgets: BudgetEntry[];
  goals: Goal[];
  recurringTransactions: RecurringTransaction[];
  notifications: NotificationEntry[];
  tasks: TaskItem[];
  taskGroups: TaskGroup[];
  userProfile: UserProfileData | null;
  viewedDate?: Date;
  /** Expenses from the months before the current one, which Personal learns from. */
  spendingHistory?: Transaction[];
  events?: CalendarEvent[];
}

interface DashboardProps {
  previewData?: DashboardPreviewData;
}

const Dashboard: React.FC<DashboardProps> = ({ previewData }) => {
  const { t, locale, language } = useLanguage();
  const toast = useToast();
  const isPreview = Boolean(previewData);
  // A queued change the server later refused is already undone on screen; say so.
  useEffect(() => subscribeSyncFailures(() => toast({
    message: t("A change could not be saved and was undone. Check it and try again."), tone: "negative",
  })), [t, toast]);
  const user: FirebaseUser | null = isPreview ? null : auth.currentUser;

  const [transactions, setTransactions] = useState<Transaction[]>(previewData?.transactions ?? []);
  const [monthlyBudgets, setMonthlyBudgets] = useState<BudgetEntry[]>(previewData?.monthlyBudgets ?? []);
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>(
    previewData?.recurringTransactions ?? []
  );
  const [tasks, setTasks] = useState<TaskItem[]>(previewData?.tasks ?? []);
  // The day for which the server, or the cache while offline, has confirmed the task list.
  const [tasksCurrentFor, setTasksCurrentFor] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(previewData?.userProfile ?? null);
  const [notifications, setNotifications] = useState<NotificationEntry[]>(
    previewData ? getVisibleNotifications(previewData.notifications) : []
  );
  const [notificationsFailed, setNotificationsFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(!isPreview);
  const [viewedDate, setViewedDate] = useState<Date>(previewData?.viewedDate ?? new Date());
  const [todayDateKey, setTodayDateKey] = useState<string>(getTodayDateKey());

  const [storedDestination, setDestination] = usePreference<Destination>("destination", "today");
  const destination = isDestination(storedDestination) ? storedDestination : "today";
  const [moneyTab, setMoneyTab] = usePreference<MoneyTab>("money-tab", "budget");
  const [limitMode, setLimitMode] = usePreference<DailyLimitMode>("daily-limit-mode", "dynamic");
  const spendingHabits = useSpendingProfile(
    todayDateKey,
    getMonthId(viewedDate) === todayDateKey.slice(0, 7) ? transactions : null,
    recurringTransactions,
    previewData?.spendingHistory
  );

  const taskReminders = useTaskReminders({
    uid: user?.uid ?? null,
    isPreview,
    language,
    onForeground: ({ title, body }) => toast({ message: body ? `${title}: ${body}` : title, duration: 6000 }),
  });

  const [isAssistantOpen, setIsAssistantOpen] = useState(false);

  // A tapped reminder opens /dashboard?open=tasks, and the Android "Speak" app
  // shortcut /dashboard?open=assistant; act on it once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("open");
    if (!requested) return;
    if (isDestination(requested)) setDestination(requested);
    if (requested === "assistant") setIsAssistantOpen(true);
    params.delete("open");
    const search = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
  }, [setDestination]);

  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const calendar = useCalendar(todayDateKey, previewData?.events);
  // Fetched early so that the first tap on the command button starts listening at once.
  useEffect(() => { loadVoiceAssistant().catch(() => undefined); }, []);

  const unreadCount = notifications.filter((notification) => !notification.isRead).length;
  const previewTaskGroups = previewData?.taskGroups;

  // Each destination keeps its own scroll position.
  const scrollPositions = useRef<Partial<Record<Destination, number>>>({});
  const goTo = useCallback(
    (next: Destination) => {
      scrollPositions.current[destination] = window.scrollY;
      setDestination(next);
    },
    [destination, setDestination]
  );
  useLayoutEffect(() => {
    window.scrollTo({ top: scrollPositions.current[destination] ?? 0 });
  }, [destination]);

  // Keep "today" correct across midnight and after the tab sleeps.
  useEffect(() => {
    let midnightTimer: number;
    const syncLocalDay = () => {
      const next = getTodayDateKey();
      setTodayDateKey((current) => (current === next ? current : next));
    };
    const scheduleMidnightSync = () => {
      window.clearTimeout(midnightTimer);
      const now = new Date();
      const nextDay = new Date(now);
      nextDay.setHours(24, 0, 0, 0);
      midnightTimer = window.setTimeout(() => {
        syncLocalDay();
        scheduleMidnightSync();
      }, nextDay.getTime() - now.getTime() + 50);
    };
    const refreshAfterPause = () => {
      syncLocalDay();
      scheduleMidnightSync();
    };

    scheduleMidnightSync();
    window.addEventListener("focus", refreshAfterPause);
    document.addEventListener("visibilitychange", refreshAfterPause);
    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshAfterPause);
      document.removeEventListener("visibilitychange", refreshAfterPause);
    };
  }, []);

  // Only Money can browse other months; everywhere else shows the current one.
  useEffect(() => {
    if (destination === "money") return;
    const today = parseDateKey(todayDateKey);
    setViewedDate((current) => (getMonthId(current) === getMonthId(today) ? current : today));
  }, [destination, todayDateKey]);

  useEffect(() => {
    if (isPreview) return;
    if (!user) {
      setRecurringTransactions([]);
      return;
    }
    return onSnapshot(
      collection(db, "users", user.uid, "recurringTransactions"),
      // Also fires when the server confirms the cached rules, which is when postings run.
      { includeMetadataChanges: true },
      (snapshot) => {
        const rules = snapshot.docs.map((snapshotDoc) => ({ ...snapshotDoc.data(), id: snapshotDoc.id })) as RecurringTransaction[];
        setRecurringTransactions(rules);
        if (snapshot.metadata.fromCache) return;
        const missed = postOwedRecurringTransactions(user.uid, rules);
        if (missed > 0) toast({ message: t("Missed recurring entries added: {count}", { count: missed }), duration: 6000 });
      },
      (error: Error) => console.error("Error in onSnapshot for recurring transactions:", error)
    );
    // A new day subscribes again, which posts what is due on it.
  }, [isPreview, user, todayDateKey, t, toast]);

  useEffect(() => {
    if (previewData) {
      setTasks(previewData.tasks);
      return;
    }
    if (!user) {
      setTasks([]);
      return;
    }
    return onSnapshot(
      collection(db, "users", user.uid, "tasks"),
      { includeMetadataChanges: true },
      (snapshot) => {
        // Skips the metadata-only events of this device's own writes being confirmed.
        if (snapshot.docChanges().length > 0 || snapshot.empty) {
          setTasks(snapshot.docs.map((snapshotDoc) => ({ ...snapshotDoc.data(), id: snapshotDoc.id })) as TaskItem[]);
        }
        if (!snapshot.metadata.fromCache || !navigator.onLine) setTasksCurrentFor(todayDateKey);
      },
      (error: Error) => console.error("Could not load tasks:", error)
    );
    // A new day subscribes again, so the list is confirmed before the day's housekeeping.
  }, [previewData, todayDateKey, user]);

  const taskWrites = useTaskWrites(isPreview, setTasks);
  useTaskNormalization(tasks, todayDateKey, taskWrites, isPreview || tasksCurrentFor === todayDateKey);

  useEffect(() => {
    if (previewData) {
      setTransactions(previewData.transactions);
      setMonthlyBudgets(previewData.monthlyBudgets);
      setRecurringTransactions(previewData.recurringTransactions);
      setUserProfile(previewData.userProfile);
      setNotifications(getVisibleNotifications(previewData.notifications));
      setNotificationsFailed(false);
      setIsLoading(false);
      return;
    }
    if (!user) return;

    setIsLoading(true);
    const monthId = getMonthId(viewedDate);

    const unsubscribeTransactions = onSnapshot(
      doc(db, "users", user.uid, "transactions", monthId),
      (docSnap) => {
        const entries = docSnap.exists() ? (docSnap.data() as MonthlyTransactionsDoc)?.entries : undefined;
        setTransactions(entries ? [...entries].sort(compareTransactionsNewestFirst) : []);
        setIsLoading(false);
      },
      (error: Error) => {
        console.error(`Error in onSnapshot for ${monthId}:`, error);
        setIsLoading(false);
      }
    );

    // An entry without a category only marks a month the user emptied.
    const toBudgets = (snapshot: QuerySnapshot) =>
      (snapshot.docs.map((snapshotDoc) => ({ ...snapshotDoc.data(), id: snapshotDoc.id })) as BudgetEntry[])
        .filter((budget) => budget.category);
    // A slow answer for last month must not replace newer budgets.
    let budgetRequest = 0;
    // A month without budgets borrows last month's until the user sets its own.
    const unsubscribeBudgets = onSnapshot(
      query(collection(db, "users", user.uid, "budgets"), where("month", "==", monthId)),
      async (currentMonthSnapshot) => {
        const request = ++budgetRequest;
        if (!currentMonthSnapshot.empty) {
          setMonthlyBudgets(toBudgets(currentMonthSnapshot));
          return;
        }
        const previousMonth = new Date(viewedDate.getFullYear(), viewedDate.getMonth() - 1, 1);
        const previousDocs = await getDocs(
          query(collection(db, "users", user.uid, "budgets"), where("month", "==", getMonthId(previousMonth)))
        );
        if (request === budgetRequest) setMonthlyBudgets(toBudgets(previousDocs));
      },
      (error: Error) => console.error(`Error in onSnapshot for budgets for ${monthId}:`, error)
    );

    const unsubscribeUserProfile = onSnapshot(
      doc(db, "users", user.uid),
      (docSnap) => setUserProfile(docSnap.exists() ? (docSnap.data() as UserProfileData) : null),
      (error: Error) => console.error("Error in onSnapshot for user profile:", error)
    );

    const unsubscribeNotifications = onSnapshot(
      query(collection(db, "users", user.uid, "notifications"), orderBy("createdAt", "desc")),
      (snapshot) => {
        setNotifications(
          getVisibleNotifications(
            snapshot.docs.map((snapshotDoc) => ({ ...snapshotDoc.data(), id: snapshotDoc.id })) as NotificationEntry[]
          )
        );
        setNotificationsFailed(false);
      },
      (error: Error) => {
        console.error("Error in onSnapshot for notifications:", error);
        setNotificationsFailed(true);
      }
    );

    return () => {
      unsubscribeTransactions();
      unsubscribeBudgets();
      budgetRequest++;
      unsubscribeUserProfile();
      unsubscribeNotifications();
    };
  }, [previewData, user, viewedDate]);

  const changeMonth = (increment: number): void => {
    setViewedDate((current) => {
      const next = new Date(current);
      next.setDate(1);
      next.setMonth(next.getMonth() + increment);
      return next;
    });
  };

  const isViewedMonth = useCallback(
    (transaction: Transaction) => getMonthId(toDate(transaction.date)) === getMonthId(viewedDate),
    [viewedDate]
  );

  /** Optimistic local update; the month listener confirms it in live mode. */
  const handleTransactionSaved = (transaction: Transaction, previous?: Transaction): void => {
    setTransactions((current) => {
      const rest = current.filter((entry) => entry.id !== transaction.id && entry.id !== previous?.id);
      return (isViewedMonth(transaction) ? [transaction, ...rest] : rest).sort(compareTransactionsNewestFirst);
    });
  };

  const restoreTransaction = async (transaction: Transaction) => {
    if (isViewedMonth(transaction)) {
      setTransactions((current) => [transaction, ...current.filter((entry) => entry.id !== transaction.id)].sort(compareTransactionsNewestFirst));
    }
    if (user) await addTransaction(user.uid, transaction);
  };

  /** Deletes at once and offers Undo instead of asking first. */
  const handleDeleteTransaction = async (transaction: Transaction): Promise<void> => {
    setIsCaptureOpen(false);
    setTransactions((current) => current.filter((entry) => entry.id !== transaction.id));
    try {
      if (user) await removeTransaction(user.uid, transaction);
    } catch (error) {
      console.error("Could not delete transaction:", error);
      setTransactions((current) => [transaction, ...current].sort(compareTransactionsNewestFirst));
      toast({ message: t("Could not delete. Check your connection and try again."), tone: "negative" });
      return;
    }
    toast({
      message: t("Deleted {name}", { name: transaction.description || t(transaction.category) }),
      action: { label: t("Undo"), onAction: () => void restoreTransaction(transaction) },
    });
  };

  const openCapture = () => {
    setEditingTransaction(null);
    setIsCaptureOpen(true);
  };

  const openEdit = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setIsCaptureOpen(true);
  };

  const openMoney = (tab: MoneyTab) => {
    setMoneyTab(tab);
    goTo("money");
  };

  const markPreviewRead = (ids: string[]) =>
    setNotifications((current) =>
      current.map((notification) => (notification.id && ids.includes(notification.id) ? { ...notification, isRead: true } : notification))
    );

  const title = t([...DESTINATIONS, ...SECONDARY_DESTINATIONS].find((entry) => entry.id === destination)?.label ?? "Today");
  const contentWidth = destination === "today" ? "max-w-2xl lg:max-w-5xl" : "max-w-5xl";

  return (
    <div className="min-h-dvh bg-background lg:pl-60">
      <a
        href="#workspace-main"
        className="sr-only z-50 rounded-md bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {t("Skip to content")}
      </a>

      <SideRail active={destination} onSelect={goTo} onManual={openCapture} onVoice={() => setIsAssistantOpen(true)} isPreview={isPreview} />

      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className={cn("mx-auto flex h-14 items-center gap-2 px-4 lg:px-8", contentWidth)}>
          <SophosMark className="h-6 w-6 shrink-0 text-primary lg:hidden" />
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
          {isPreview && (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted-foreground lg:hidden">
              {t("Preview")}
            </span>
          )}

          {!isPreview && <SaveStatus />}

          <Popover open={isNotificationsOpen} onOpenChange={setIsNotificationsOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label={unreadCount > 0 ? t("Notifications, {count} unread", { count: unreadCount }) : t("Notifications")}
              >
                <Bell />
                {unreadCount > 0 && (
                  <span className="num absolute right-1.5 top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-negative px-1 text-[11px] font-semibold leading-none text-primary-foreground">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1rem))] p-0">
              <Notifications
                notifications={notifications}
                hasError={notificationsFailed}
                isPreview={isPreview}
                onPreviewRead={markPreviewRead}
              />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={t("Profile and settings")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                  {getInitials(userProfile)}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="max-h-[var(--radix-popover-content-available-height)] w-[min(21rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain">
              <ProfileMenu
                userProfile={userProfile}
                isPreview={isPreview}
                limitMode={limitMode}
                personalReady={spendingHabits.profile.ready}
                onLimitModeChange={setLimitMode}
                taskReminders={taskReminders}
                onSignOut={() => void signOut(auth)}
              />
            </PopoverContent>
          </Popover>
        </div>

        {destination === "money" && (
          <div className={cn("mx-auto flex h-11 items-center justify-between px-2 lg:px-6", contentWidth)}>
            <Button variant="ghost" size="icon" onClick={() => changeMonth(-1)} aria-label={t("Previous month")}>
              <ChevronLeft />
            </Button>
            <p className="num text-base font-medium" aria-live="polite">
              {formatDate(viewedDate, "month", locale)}
            </p>
            <Button variant="ghost" size="icon" onClick={() => changeMonth(1)} aria-label={t("Next month")}>
              <ChevronRight />
            </Button>
          </div>
        )}
      </header>

      <main
        id="workspace-main"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full px-4 pb-[calc(var(--dock-height)+env(safe-area-inset-bottom)+2rem)] pt-4 outline-none sm:pt-6 lg:px-8 lg:pb-12",
          contentWidth
        )}
      >
        <Suspense fallback={<WorkspaceLoading />}>
          {destination === "today" && (
            <TodayView
              transactions={transactions}
              monthlyBudgets={monthlyBudgets}
              tasks={tasks}
              todayDateKey={todayDateKey}
              isLoading={isLoading}
              isPreview={isPreview}
              limitMode={limitMode}
              spendingHabits={spendingHabits}
              onTasksChange={setTasks}
              onEditTransaction={openEdit}
              onOpenTasks={() => goTo("tasks")}
              onOpenBudget={() => openMoney("budget")}
              onOpenLedger={() => openMoney("ledger")}
              onOpenInsights={() => goTo("insights")}
              events={calendar.events}
              onOpenCalendar={() => goTo("calendar")}
            />
          )}
          {destination === "money" && (
            <MoneyWorkspace
              tab={moneyTab}
              onTabChange={setMoneyTab}
              transactions={transactions}
              monthlyBudgets={monthlyBudgets}
              recurringTransactions={recurringTransactions}
              setRecurringTransactions={setRecurringTransactions}
              viewedDate={viewedDate}
              todayDateKey={todayDateKey}
              previewGoals={previewData?.goals}
              isLoading={isLoading}
              isPreview={isPreview}
              onEditTransaction={openEdit}
              onDeleteTransaction={(transaction) => void handleDeleteTransaction(transaction)}
              onOpenInsights={() => goTo("insights")}
            />
          )}
          {destination === "tasks" && (
            <TasksWorkspace
              todayDateKey={todayDateKey}
              tasks={tasks}
              isPreview={isPreview}
              previewTaskGroups={previewTaskGroups}
              onTasksChange={setTasks}
            />
          )}
          {destination === "calendar" && (
            <Calendar data={calendar} tasks={tasks} todayDateKey={todayDateKey} onOpenTasks={() => goTo("tasks")} />
          )}
          {destination === "insights" && (
            <Stats
              todayDateKey={todayDateKey}
              previewTransactions={previewData?.transactions}
              limitMode={limitMode}
              spendingProfile={spendingHabits.profile}
              thisMonth={spendingHabits.thisMonth}
            />
          )}
        </Suspense>
      </main>

      <BottomDock active={destination} onSelect={goTo} onManual={openCapture} onVoice={() => setIsAssistantOpen(true)} />

      {isAssistantOpen && (
        <Suspense fallback={null}>
          <VoiceAssistant
            open
            onOpenChange={setIsAssistantOpen}
            onManualEntry={openCapture}
            context={{
              isPreview,
              todayDateKey,
              tasks,
              transactions,
              budgets: monthlyBudgets,
              forecast: spendingHabits.forecastData,
              calendar,
              onPreviewTasks: setTasks,
              onTransactionAdded: (transaction) => handleTransactionSaved(transaction),
            }}
          />
        </Suspense>
      )}

      <CaptureSheet
        open={isCaptureOpen}
        onOpenChange={setIsCaptureOpen}
        todayDateKey={todayDateKey}
        tasks={tasks}
        isPreview={isPreview}
        editing={editingTransaction}
        onTransactionSaved={handleTransactionSaved}
        onTaskSaved={(task) => setTasks((current) => [...current.filter((entry) => entry.id !== task.id), task])}
        onDeleteTransaction={(transaction) => void handleDeleteTransaction(transaction)}
      />
    </div>
  );
};

export default Dashboard;
