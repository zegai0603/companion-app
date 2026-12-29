import { collection, doc, documentId, getDocs, query, Timestamp, where } from "firebase/firestore";
import { httpsCallable, getFunctions } from "firebase/functions";
import { auth, db } from "../firebaseConfig";
import { SAVINGS_BUDGET_CATEGORIES, TRANSACTION_CATEGORIES } from "../../functions/src/shared/assistant";
import type { AssistantAction, AssistantQuestion, AssistantReply } from "../../functions/src/shared/assistant";
import { addDays, addMinutes, addMonths, dayDifference, expandEvents, minutesBetween, planEventChange, validateEvent } from "./calendar";
import type { CalendarEvent, EventOccurrence, SeriesScope } from "./calendar";
import { saveLocally } from "./localSaves";
import { formatDateKey, isTodayVisibleTask } from "./tasks";
import { buildNewTask, completedTaskPatch, deleteTaskDocs, updateTaskDoc } from "./taskActions";
import { nextTodayOrder } from "@/components/tasks/taskUi";
import { addTransaction, newTransaction, removeTransaction, replaceTransaction, transactionDay } from "./transactionActions";
import type { CalendarData } from "./useCalendar";
import { forecastMonth, nextMonthOf } from "./spendingForecast";
import type { ForecastData } from "./spendingForecast";
import type { BudgetEntry, MonthlyTransactionsDoc, TaskItem, Transaction } from "@/types/types";

export type { AssistantAction, AssistantQuestion, AssistantReply };

const UPCOMING_DAYS = 366;

export async function askAssistant(
  input: { text: string } | { audio: string; mimeType: string } | { ping: true }
): Promise<AssistantReply> {
  const call = httpsCallable<typeof input, AssistantReply>(
    getFunctions(auth.app, "asia-southeast1"), "assistant", { timeout: 60_000 });
  return (await call(input)).data;
}

/** Starts the server while the user speaks; a failure only means the real request starts it. */
export const warmAssistant = () => void askAssistant({ ping: true }).catch(() => undefined);

export function assistantErrorMessage(error: unknown): string {
  const code = String((error as { code?: string })?.code ?? "").replace("functions/", "");
  if (!navigator.onLine) return "You are offline. Try again when connected.";
  if (code === "resource-exhausted") return "The free AI limit has been reached. Try again in a minute, or tomorrow if it continues.";
  if (code === "permission-denied") return "The assistant is only available to this app's owner.";
  if (code === "unauthenticated") return "Sign in to use the assistant.";
  if (code === "invalid-argument") return "The recording was too long or could not be read. Try a shorter one.";
  return "The assistant could not be reached. Try again.";
}

export interface AssistantContext {
  isPreview: boolean;
  todayDateKey: string;
  tasks: TaskItem[];
  transactions: Transaction[];
  budgets: BudgetEntry[];
  /** What the trend sheet's forecasts are built from, so answers match it. */
  forecast: ForecastData;
  calendar: CalendarData;
  onPreviewTasks: (update: (tasks: TaskItem[]) => TaskItem[]) => void;
  onTransactionAdded: (transaction: Transaction) => void;
}

// ---- Finding the record a request refers to ----

const FILLER = /\b(the|my|a|an|task|event|expense|transaction|for|to|of|that)\b/g;
const normalize = (text: string): string => text.toLowerCase().replace(FILLER, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const pairs = (text: string): string[] => {
  const compact = ` ${text} `;
  return Array.from({ length: compact.length - 1 }, (_, index) => compact.slice(index, index + 2));
};

/** 0 to 1. Letter pairs tolerate mishearing and also work for Chinese. */
export function similarity(first: string, second: string): number {
  const a = normalize(first);
  const b = normalize(second);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const right = pairs(b);
  let shared = 0;
  for (const pair of pairs(a)) {
    const index = right.indexOf(pair);
    if (index >= 0) { shared += 1; right.splice(index, 1); }
  }
  const dice = (2 * shared) / (pairs(a).length + pairs(b).length);
  return b.includes(a) || a.includes(b) ? Math.max(0.8, dice) : dice;
}

export interface AssistantMatch {
  id: string;
  label: string;
  detail: string;
  record: { task: TaskItem } | { transaction: Transaction } | { occurrence: EventOccurrence };
}

export const matchEntity = (action: AssistantAction) => action.kind === "delete" ? action.entity
  : action.kind.startsWith("transaction_") ? "transaction" : action.kind.startsWith("event_") ? "event" : "task";

/** Existing records the request could mean, best first. The user confirms. */
export function findMatches(
  action: AssistantAction, context: Pick<AssistantContext, "tasks" | "todayDateKey"> & { events: CalendarEvent[]; ledger: Transaction[] }
): AssistantMatch[] {
  const target = action.target ?? "";
  const entity = matchEntity(action);
  let candidates: Array<AssistantMatch & { score: number }>;
  // For a deletion, a date or amount describes the record itself.
  const isDelete = action.kind === "delete";
  const on = action.targetDate ?? (isDelete ? action.date : null);
  const hint = (day: string | null | undefined, amount?: number) =>
    (on && on === day ? 0.3 : 0) + (isDelete && action.amount && action.amount === amount ? 0.3 : 0);

  if (entity === "transaction") {
    candidates = context.ledger.map((transaction) => {
      const day = transactionDay(transaction);
      return {
        id: String(transaction.id), label: transaction.description, detail: `${day} · $${transaction.amount.toFixed(2)}`, record: { transaction },
        score: Math.max(similarity(target, transaction.description), similarity(target, transaction.category) * 0.7) + hint(day, transaction.amount),
      };
    }).sort((a, b) => b.detail.localeCompare(a.detail));
  } else if (entity === "event") {
    candidates = context.events.map((event) => {
      const start = event.start.slice(0, 10);
      const occurrence = (on ? expandEvents([event], on, on)[0] : undefined)
        ?? expandEvents([event], context.todayDateKey, addDays(context.todayDateKey, UPCOMING_DAYS))[0]
        ?? expandEvents([event], start, start)[0];
      if (!occurrence) return null;
      return {
        id: event.id, label: event.title, detail: occurrence.start.replace("T", " "), record: { occurrence },
        score: similarity(target, event.title) + hint(occurrence.day),
      };
    }).filter((item): item is NonNullable<typeof item> => item !== null).sort((a, b) => a.detail.localeCompare(b.detail));
  } else {
    candidates = context.tasks
      // Plans and branches hold other items, so voice never edits them.
      .filter((task) => task.id && (!task.planNodeType || task.planNodeType === "task") && (action.kind === "delete" || task.status === "incomplete"))
      .map((task) => ({ id: task.id!, label: task.title, detail: task.dueDate ?? "", record: { task }, score: similarity(target, task.title) + hint(task.dueDate) }));
  }
  return candidates.filter((item) => item.score >= 0.3).sort((a, b) => b.score - a.score).slice(0, 6)
    .map(({ id, label, detail, record }) => ({ id, label, detail, record }));
}

// ---- Saving a confirmed action ----

/** Gives a timed event without an end its length, so the card shows both times. */
export function prepareAction(action: AssistantAction): AssistantAction {
  if (action.kind !== "event_add" || !action.time || action.endTime) return action;
  const end = addMinutes(`${action.date}T${action.time}`, action.durationMinutes ?? 60);
  return { ...action, endDate: end.slice(0, 10), endTime: end.slice(11) };
}

/** Applies a correction from the review card; moving a start keeps the length. */
export function editAction(action: AssistantAction, patch: Partial<AssistantAction>): AssistantAction {
  const next = { ...action, ...patch };
  if (patch.date && action.date && action.endDate) {
    next.endDate = addDays(action.endDate, dayDifference(action.date, patch.date));
  }
  const length = !action.endTime ? action.durationMinutes ?? 0
    : action.time && next.date ? minutesBetween(`${action.date}T${action.time}`, `${action.endDate ?? action.date}T${action.endTime}`) : 0;
  if (patch.time && next.date && length) {
    const end = addMinutes(`${next.date}T${patch.time}`, length);
    next.endDate = end.slice(0, 10);
    next.endTime = end.slice(11);
  } else if ((patch.time || patch.endTime) && next.time && next.endTime && next.date) {
    next.endDate = next.endTime <= next.time ? addDays(next.date, 1) : next.date;
  }
  return next;
}

function eventFrom(action: AssistantAction, base?: EventOccurrence): CalendarEvent {
  const current = base?.event;
  const day = action.date ?? base!.start.slice(0, 10);
  const time = action.time ?? (base && !base.event.allDay ? base.start.slice(11) : null);
  const start = time ? `${day}T${time}` : day;
  const length = base && base.event.allDay === !time ? minutesBetween(base.start, base.end) : time ? 60 : 0;
  let end = time ? addMinutes(start, length) : addDays(start, length / 1440);
  if (time && action.endTime) end = `${action.endDate ?? day}T${action.endTime}`;
  else if (action.endDate) end = time ? `${action.endDate}${end.slice(10)}` : action.endDate;
  if (time && end <= start && action.endTime) end = addMinutes(end, 1440);
  return {
    id: current?.id ?? crypto.randomUUID(),
    title: action.title ?? current?.title ?? "",
    note: action.note ?? current?.note ?? "",
    location: action.location ?? current?.location ?? "",
    start, end, allDay: !time,
    color: current?.color ?? "blue",
    repeat: action.repeat ? {
      frequency: action.repeat, interval: action.repeatInterval, nth: null, until: action.repeatUntil,
      weekdays: action.repeat === "weekly" ? action.repeatWeekdays : [],
    } : current?.repeat ?? null,
    exceptions: current?.exceptions ?? [],
    reminderMinutes: action.reminderMinutes ?? (current ? current.reminderMinutes : time ? 30 : null),
  };
}

/** The matched occurrence as it is now; an earlier action may have changed it. */
function currentOccurrence(found: EventOccurrence, events: CalendarEvent[]): EventOccurrence {
  const event = events.find((item) => item.id === found.event.id);
  const day = event?.repeat ? found.day : event?.start.slice(0, 10);
  const occurrence = event && day && expandEvents([event], day, day).find((item) => item.day === day);
  if (!occurrence) throw new Error("This event has changed. Say it again.");
  return occurrence;
}

/** Saves one action, and returns the transaction it edited, if any. */
export async function applyAction(
  action: AssistantAction, match: AssistantMatch | null, scope: SeriesScope, context: AssistantContext
): Promise<Transaction | void> {
  const { isPreview, todayDateKey, tasks, calendar } = context;
  const userId = auth.currentUser?.uid;
  if (!isPreview && !userId) throw new Error("Sign in to use the assistant.");
  const record = match?.record;
  const task = record && "task" in record ? tasks.find((item) => item.id === record.task.id) ?? record.task : null;
  const occurrence = record && "occurrence" in record ? currentOccurrence(record.occurrence, calendar.events) : null;
  const transaction = record && "transaction" in record ? record.transaction : null;
  if (action.target && !record) throw new Error("Choose which one you mean.");

  const changeTask = (updates: Partial<TaskItem>) => {
    if (isPreview) context.onPreviewTasks((current) => current.map((item) =>
      item.id === task!.id ? { ...item, ...updates, updatedAt: Timestamp.now() } : item));
    else updateTaskDoc(userId!, task!.id!, updates);
  };

  switch (action.kind) {
    case "transaction_add": {
      const entry = newTransaction({
        amount: action.amount!, description: action.title!, category: action.category!, type: action.transactionType!,
      }, action.date!);
      if (!isPreview) await addTransaction(userId!, entry);
      context.onTransactionAdded(entry);
      return;
    }
    case "transaction_update": {
      if (isPreview) throw new Error("Not available in the preview.");
      const day = action.date ?? transactionDay(transaction!);
      const type = action.transactionType ?? transaction!.type;
      const category = action.category ?? transaction!.category;
      const options = TRANSACTION_CATEGORIES[type];
      const edited: Transaction = {
        ...transaction!,
        amount: action.amount ?? transaction!.amount,
        description: action.title ?? transaction!.description,
        type,
        category: type === transaction!.type || options.includes(category) ? category : options[options.length - 1],
        date: Timestamp.fromDate(new Date(`${day}T00:00:00`)),
      };
      await replaceTransaction(userId!, transaction!, edited);
      return edited;
    }
    case "task_add": {
      const created = buildNewTask({
        title: action.title!, note: action.note ?? "", dueDate: action.date, dueTime: action.time,
        repeatFrequency: action.repeat && action.date ? action.repeat : "none", addToToday: action.addToToday,
      }, tasks, todayDateKey);
      if (isPreview) context.onPreviewTasks((current) => [...current, { ...created, id: crypto.randomUUID() }]);
      else await saveLocally(doc(collection(db, "users", userId!, "tasks")), created);
      return;
    }
    case "task_update":
      changeTask({
        ...(action.title ? { title: action.title } : {}),
        ...(action.note ? { note: action.note } : {}),
        ...(action.date || (action.time && !task!.dueDate) ? { dueDate: action.date ?? todayDateKey } : {}),
        ...(action.time ? { dueTime: action.time } : {}),
        ...(action.repeat ? { repeatRule: { frequency: action.repeat }, dueDate: action.date ?? task!.dueDate ?? todayDateKey } : {}),
        ...(action.addToToday ? {
          todayDateKey, todayOrder: nextTodayOrder(tasks.filter((item) => isTodayVisibleTask(item, todayDateKey))),
        } : {}),
      });
      return;
    case "task_complete":
      changeTask(completedTaskPatch(task!, todayDateKey));
      return;
    case "event_add":
      calendar.change({ set: [eventFrom(action)], remove: [] });
      return;
    case "event_update":
      calendar.change(planEventChange(occurrence!.event, occurrence!.day, eventFrom(action, occurrence!), action.repeat ? "all" : scope));
      return;
    case "delete":
      if (occurrence) calendar.change(planEventChange(occurrence.event, occurrence.day, null, scope));
      else if (isPreview && task) context.onPreviewTasks((current) => current.filter((item) => item.id !== task.id));
      else if (isPreview) throw new Error("Not available in the preview.");
      else if (transaction) await removeTransaction(userId!, transaction);
      else await deleteTaskDocs(userId!, [task!.id!]);
      return;
  }
}

// ---- Answering questions from the user's own records ----
// Figures are computed here rather than by the model: totals are exact, and no
// ledger, task, or calendar data leaves the app.

/** Ledger entries between two days; one read per month, or per stored month. */
export async function loadLedger(userId: string, from: string | null, to: string | null): Promise<Transaction[]> {
  const months = collection(db, "users", userId, "transactions");
  const snapshot = await getDocs(query(months,
    ...(from ? [where(documentId(), ">=", from.slice(0, 7))] : []),
    ...(to ? [where(documentId(), "<=", to.slice(0, 7))] : [])));
  return snapshot.docs.flatMap((month) => (month.data() as MonthlyTransactionsDoc).entries ?? []);
}

export async function loadEvents(userId: string, from: string): Promise<CalendarEvent[]> {
  const snapshot = await getDocs(query(collection(db, "users", userId, "events"), where("lastDay", ">=", from)));
  return snapshot.docs.map((item) => ({ ...item.data(), id: item.id }) as CalendarEvent).filter((event) => !validateEvent(event));
}

/** This month's budget, or last month's when none is set, as on the dashboard. */
export async function loadBudgets(userId: string, today: string): Promise<BudgetEntry[]> {
  for (const day of [today, addMonths(today, -1)]) {
    const snapshot = await getDocs(query(collection(db, "users", userId, "budgets"), where("month", "==", day.slice(0, 7))));
    if (!snapshot.empty) return snapshot.docs.map((item) => item.data() as BudgetEntry).filter((budget) => budget.category);
  }
  return [];
}

export interface AnswerRow {
  label: string; detail: string; value: string; isUserText: boolean;
  /** Text to translate after the detail. */
  note?: string;
}
export interface AssistantAnswer {
  headline: string;
  /** True when the headline is a figure rather than text to translate. */
  isFigure: boolean;
  count: number;
  rows: AnswerRow[];
}

export interface AnswerData {
  todayDateKey: string;
  ledger: Transaction[];
  tasks: TaskItem[];
  events: CalendarEvent[];
  budgets: BudgetEntry[];
  forecast: ForecastData;
}

interface Fact { label: string; category: string; day: string; detail: string; value: number }

const money = (value: number): string => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const duration = (minutes: number): string => `${Math.floor(minutes / 60)}h ${String(Math.round(minutes % 60)).padStart(2, "0")}m`;
const total = (facts: Fact[]): number => facts.reduce((sum, fact) => sum + fact.value, 0);

/** The period a question covers once the defaults of its subject are applied. */
export function questionPeriod(question: AssistantQuestion, todayDateKey: string): { from: string | null; to: string | null } {
  if (question.subject === "forecast") {
    const from = `${(question.from ?? todayDateKey).slice(0, 7)}-01`;
    return { from, to: addDays(addMonths(from, 1), -1) };
  }
  if (question.subject !== "events") return { from: question.from, to: question.to };
  const from = question.from ?? todayDateKey;
  return { from, to: question.to ?? addDays(from > todayDateKey ? from : todayDateKey, UPCOMING_DAYS) };
}

export function answerQuestion(question: AssistantQuestion, data: AnswerData): AssistantAnswer {
  const { from, to } = questionPeriod(question, data.todayDateKey);
  const inPeriod = (day: string | null | undefined): boolean =>
    (!from && !to) || (Boolean(day) && (!from || day! >= from) && (!to || day! <= to));
  // Keywords that only restate the category would wrongly narrow the result.
  const keywords = question.category && question.keywords.some((keyword) => keyword.toLowerCase() === question.category!.toLowerCase())
    ? [] : question.keywords.map((keyword) => keyword.toLowerCase());
  const mentions = (...texts: string[]): boolean => !keywords.length || keywords.some((keyword) => texts.some((text) => text.toLowerCase().includes(keyword)));

  if (question.subject === "forecast") return answerForecast(question, data, from!);

  if (question.subject === "budget") {
    const month = data.todayDateKey.slice(0, 7);
    const spent = data.ledger.filter((entry) => entry.type === "Expense" && transactionDay(entry).startsWith(month));
    const budgets = data.budgets.filter((budget) => question.category ? budget.category === question.category : !SAVINGS_BUDGET_CATEGORIES.includes(budget.category));
    if (!budgets.length) return { headline: "No budget is set for this.", isFigure: false, count: 0, rows: [] };
    const used = (category?: string) => spent.filter((entry) => !category || entry.category === category).reduce((sum, entry) => sum + entry.amount, 0);
    const planned = budgets.reduce((sum, budget) => sum + budget.amount, 0);
    return {
      headline: money(planned - used(question.category ?? undefined)), isFigure: true, count: budgets.length,
      rows: budgets.map((budget) => ({
        label: budget.category, detail: `${money(used(budget.category))} / ${money(budget.amount)}`, value: money(budget.amount - used(budget.category)), isUserText: false,
      })),
    };
  }

  let facts: Fact[];
  let format = (value: number): string => String(value);
  if (question.subject === "transactions") {
    format = money;
    // "How much" means spending unless another kind of entry was asked for.
    const type = question.transactionType ?? (question.measure === "list" || question.category ? null : "Expense");
    facts = data.ledger.filter((entry) => (!type || entry.type === type) && (!question.category || entry.category === question.category) &&
      inPeriod(transactionDay(entry)) && mentions(entry.description, question.category ? "" : entry.category))
      .map((entry) => ({ label: entry.description, category: entry.category, day: transactionDay(entry), detail: transactionDay(entry), value: entry.amount }));
  } else if (question.subject === "tasks") {
    const completed = question.completed ?? false;
    facts = data.tasks.filter((task) => (!task.planNodeType || task.planNodeType === "task") && (task.status === "completed") === completed && mentions(task.title, task.note))
      .map((task) => {
        const day = completed ? task.completedAt ? formatDateKey(task.completedAt.toDate()) : "" : task.dueDate ?? "";
        const inToday = !completed && task.todayDateKey === data.todayDateKey;
        return { task, day, inToday };
      })
      .filter(({ day, inToday }) => inPeriod(day) || (inToday && inPeriod(data.todayDateKey)))
      .map(({ task, day }) => ({ label: task.title, category: "", day, detail: [day, !completed && task.dueTime].filter(Boolean).join(" "), value: 1 }));
  } else {
    const timed = question.measure === "total" || question.measure === "average";
    if (timed) format = duration;
    facts = expandEvents(data.events.filter((event) => mentions(event.title, event.location, event.note)), from!, to!)
      .filter((occurrence) => !timed || !occurrence.event.allDay)
      .map((occurrence) => ({
        label: occurrence.event.title, category: "", day: occurrence.day,
        detail: [occurrence.start.replace("T", " "), occurrence.event.location].filter(Boolean).join(" · "),
        value: timed ? minutesBetween(occurrence.start, occurrence.end) : 1,
      }));
  }

  if (!facts.length) return { headline: "Nothing matches.", isFigure: false, count: 0, rows: [] };
  const soonestFirst = question.subject === "events" || (question.subject === "tasks" && !question.completed);
  // Undated tasks go last.
  facts.sort((a, b) => soonestFirst ? (a.day || "9999").localeCompare(b.day || "9999") || a.detail.localeCompare(b.detail) : b.day.localeCompare(a.day));
  if (question.measure === "largest") facts.sort((a, b) => b.value - a.value);

  const countable = question.subject === "tasks" || (question.subject === "events" && question.measure !== "total" && question.measure !== "average");
  if (question.groupBy !== "none") {
    const groups = new Map<string, Fact[]>();
    facts.forEach((fact) => {
      const key = question.groupBy === "category" ? fact.category : question.groupBy === "month" ? fact.day.slice(0, 7) : fact.day;
      groups.set(key, [...(groups.get(key) ?? []), fact]);
    });
    const measure = (items: Fact[]) => question.measure === "count" ? items.length : total(items);
    const show = (value: number) => question.measure === "count" || countable ? String(Math.round(value * 10) / 10) : format(value);
    const entries = [...groups].sort(([a, x], [b, y]) => question.groupBy === "category" ? measure(y) - measure(x) : a.localeCompare(b));
    const sum = entries.reduce((value, [, items]) => value + measure(items), 0);
    const top = Math.max(...entries.map(([, items]) => measure(items)));
    return {
      headline: show(question.measure === "average" ? sum / entries.length : question.measure === "largest" ? top : sum), isFigure: true, count: facts.length,
      rows: entries.map(([label, items]) => ({ label: label || "-", detail: "", value: show(measure(items)), isUserText: question.groupBy !== "category" })),
    };
  }

  const value = question.measure === "average" ? total(facts) / facts.length : question.measure === "largest" ? facts[0].value : total(facts);
  return {
    headline: countable || question.measure === "count" || question.measure === "list" ? String(facts.length) : format(value),
    isFigure: true, count: facts.length,
    rows: facts.slice(0, question.measure === "largest" ? 5 : 50).map((fact) => ({ label: fact.label, detail: fact.detail, value: countable ? "" : format(fact.value), isUserText: true })),
  };
}

/** This month's or next month's spending, from the same forecast as the trend sheet. */
function answerForecast(question: AssistantQuestion, data: AnswerData, from: string): AssistantAnswer {
  const month = from.slice(0, 7);
  const current = month === data.todayDateKey.slice(0, 7);
  if (!current && month !== nextMonthOf(data.todayDateKey)) {
    return { headline: "Only this month and next month can be forecast.", isFigure: false, count: 0, rows: [] };
  }
  const forecast = forecastMonth(data.forecast, month, question.category);
  if (!forecast.ready) return { headline: "Not enough spending history to forecast yet.", isFigure: false, count: 0, rows: [] };
  const budget = data.budgets
    .filter((entry) => question.category ? entry.category === question.category : !SAVINGS_BUDGET_CATEGORIES.includes(entry.category))
    .reduce((sum, entry) => sum + entry.amount, 0);
  const row = (label: string, value: number, note?: string): AnswerRow => ({ label, detail: "", value: money(value), isUserText: false, note });
  const rows: AnswerRow[] = [
    ...(current ? [row("Spent so far", forecast.spent)] : []),
    row("Everyday spending", forecast.usual, "Your usual spending on each weekday"),
    ...forecast.bills.map((item) => ({ label: item.label, detail: item.day, value: money(item.amount), isUserText: true, note: "Recurring" })),
    ...forecast.yearly.map((item) => ({ label: item.label, detail: item.day, value: money(item.amount), isUserText: true, note: "Paid in this month last year" })),
    ...(budget > 0 ? [row("Budget", budget, forecast.total > budget ? "Forecast is over budget" : "Forecast is within budget")] : []),
    ...(forecast.lastYear !== null ? [row("Same month last year", forecast.lastYear)] : []),
  ];
  return { headline: money(forecast.total), isFigure: true, count: rows.length, rows };
}
