import { i18nKey, Translate } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { formatDateKey, getTaskDueMeta, parseDateKey } from "@/lib/tasks";
import {
  TaskGroup,
  TaskGroupColorToken,
  TaskItem,
  TaskPlanNodeType,
  TaskRepeatFrequency,
} from "@/types/types";

/**
 * Pure helpers shared by the Tasks workspace: colour tokens for groups,
 * localized due labels, urgency styling and plan vocabulary.
 */

export type TaskTab = "today" | "all" | "plan" | "completed";

const TASK_TABS: TaskTab[] = ["today", "all", "plan", "completed"];

export const isTaskTab = (value: unknown): value is TaskTab =>
  typeof value === "string" && (TASK_TABS as string[]).includes(value);

export interface GroupColor {
  value: TaskGroupColorToken;
  label: string;
  /** Solid swatch. */
  dot: string;
}

/**
 * Stored group colours stay as they are in Firestore; each one renders with a
 * design token so groups follow light and dark themes.
 */
export const GROUP_COLORS: GroupColor[] = [
  { value: "blue", label: i18nKey("Blue"), dot: "bg-category-2" },
  { value: "indigo", label: i18nKey("Indigo"), dot: "bg-primary" },
  { value: "teal", label: i18nKey("Teal"), dot: "bg-category-5" },
  { value: "emerald", label: i18nKey("Green"), dot: "bg-category-7" },
  { value: "amber", label: i18nKey("Amber"), dot: "bg-category-4" },
  { value: "orange", label: i18nKey("Orange"), dot: "bg-category-1" },
  { value: "rose", label: i18nKey("Red"), dot: "bg-negative" },
  { value: "fuchsia", label: i18nKey("Pink"), dot: "bg-category-6" },
  { value: "violet", label: i18nKey("Violet"), dot: "bg-category-3" },
  { value: "slate", label: i18nKey("Slate"), dot: "bg-category-8" },
];

export const getGroupColor = (token: TaskGroupColorToken | null | undefined): GroupColor =>
  GROUP_COLORS.find((option) => option.value === token) ?? GROUP_COLORS[0];

export const sortGroups = (groups: TaskGroup[]): Array<TaskGroup & { id: string }> =>
  groups
    .filter((group): group is TaskGroup & { id: string } => Boolean(group.id))
    .sort((first, second) => first.name.localeCompare(second.name));

export const REPEAT_OPTIONS: Array<{ value: TaskRepeatFrequency; label: string }> = [
  { value: "daily", label: i18nKey("Daily") },
  { value: "weekly", label: i18nKey("Weekly") },
  { value: "monthly", label: i18nKey("Monthly") },
  { value: "yearly", label: i18nKey("Yearly") },
];

export const addDaysToKey = (dateKey: string, days: number): string => {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
};

/** "Overdue", "Today", "Tomorrow", or a short weekday date. */
export const formatDueLabel = (
  dueDate: string,
  todayDateKey: string,
  t: Translate,
  locale: string
): string => {
  const { dayDelta } = getTaskDueMeta(dueDate, todayDateKey);
  if (dayDelta === null) return "";
  if (dayDelta < 0) return t("Overdue");
  if (dayDelta === 0) return t("Today");
  if (dayDelta === 1) return t("Tomorrow");
  const date = parseDateKey(dueDate);
  return formatDate(date, dayDelta <= 6 ? "weekdayDay" : "day", locale);
};

/** A neutral date label for chips and plan rows ("Today", "Tomorrow", "20 Oct"). */
export const formatDateChoice = (
  dateKey: string,
  todayDateKey: string,
  t: Translate,
  locale: string
): string => {
  if (dateKey === todayDateKey) return t("Today");
  if (dateKey === addDaysToKey(todayDateKey, 1)) return t("Tomorrow");
  return formatDate(parseDateKey(dateKey), "day", locale);
};

/**
 * Deadline urgency. Rows inside the two-week window pick up a soft wash that
 * deepens as the date gets closer; overdue and due today/tomorrow also get a
 * 3px state edge. Later dates stay neutral.
 */
export type TaskUrgency = "overdue" | "now" | "week" | "fortnight" | "none";

export const getTaskUrgency = (task: TaskItem, todayDateKey: string): TaskUrgency => {
  if (task.status === "completed") return "none";
  const { dayDelta } = getTaskDueMeta(task.dueDate, todayDateKey);
  if (dayDelta === null || dayDelta > 14) return "none";
  if (dayDelta < 0) return "overdue";
  if (dayDelta <= 1) return "now";
  if (dayDelta <= 7) return "week";
  return "fortnight";
};

export const URGENCY_ROW_CLASS: Record<TaskUrgency, string> = {
  overdue: "bg-negative-soft",
  now: "bg-caution-soft",
  week: "bg-caution-soft/60",
  fortnight: "bg-caution-soft/30",
  none: "",
};

export const URGENCY_EDGE: Record<TaskUrgency, "negative" | "caution" | undefined> = {
  overdue: "negative",
  now: "caution",
  week: undefined,
  fortnight: undefined,
  none: undefined,
};

export const URGENCY_TEXT_CLASS: Record<TaskUrgency, string> = {
  overdue: "font-medium text-negative",
  now: "font-medium text-caution",
  week: "text-foreground",
  fortnight: "text-foreground",
  none: "",
};

export type PlanChildType = Exclude<TaskPlanNodeType, "plan">;

/** Leaf steps and milestones count toward plan progress. */
export const isPlanStep = (task: TaskItem): boolean =>
  task.planNodeType === "task" || task.planNodeType === "milestone";

export const getNextPlanOrder = (siblings: TaskItem[]): number =>
  siblings.length === 0 ? 0 : Math.max(...siblings.map((task) => task.planOrder ?? 0)) + 1;

export const nextTodayOrder = (todayTasks: TaskItem[]): number =>
  todayTasks.length === 0 ? 0 : Math.max(...todayTasks.map((task) => task.todayOrder ?? 0)) + 1;
