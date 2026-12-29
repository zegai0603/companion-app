import { Timestamp } from "firebase/firestore";
import { arrayMove } from "@dnd-kit/sortable";
import { TaskItem, TaskRepeatFrequency } from "@/types/types";
import { shouldJoinToday } from "../../functions/src/shared/calendar";

export type TaskOrderField = "backlogOrder" | "todayOrder";

export type TaskDueTone =
  | "neutral"
  | "scheduled"
  | "watch"
  | "urgent"
  | "overdue";

/** Days until due and an urgency tone. Visible labels are built with t() in the UI. */
export interface TaskDueMeta {
  dayDelta: number | null;
  tone: TaskDueTone;
}

export interface TaskNormalizationPatch {
  id: string;
  updates: Partial<TaskItem>;
}

export interface PlanProgressSummary {
  completed: number;
  total: number;
  percent: number;
}

export const getTodayDateKey = (date: Date = new Date()): string =>
  formatDateKey(date);

export function formatDateKey(date: Date): string {
  const nextDate = new Date(date);
  nextDate.setHours(0, 0, 0, 0);
  return [
    nextDate.getFullYear(),
    String(nextDate.getMonth() + 1).padStart(2, "0"),
    String(nextDate.getDate()).padStart(2, "0"),
  ].join("-");
}

export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

export function getTaskDueMeta(
  dueDate: string | null,
  todayDateKey: string = getTodayDateKey()
): TaskDueMeta {
  if (!dueDate) {
    return { dayDelta: null, tone: "neutral" };
  }

  const due = parseDateKey(dueDate);
  const today = parseDateKey(todayDateKey);
  const millisecondsPerDay = 1000 * 60 * 60 * 24;
  const dayDelta = Math.round((due.getTime() - today.getTime()) / millisecondsPerDay);

  if (dayDelta < 0) return { dayDelta, tone: "overdue" };
  if (dayDelta === 0) return { dayDelta, tone: "urgent" };
  if (dayDelta <= 3) return { dayDelta, tone: "watch" };
  return { dayDelta, tone: "scheduled" };
}

export function isPlanNode(task: TaskItem): boolean {
  return Boolean(task.planNodeType);
}

export function isRegularTask(task: TaskItem): boolean {
  return !isPlanNode(task);
}

export function canPlanNodeMoveToToday(task: TaskItem): boolean {
  return task.planNodeType === "task" && task.status === "incomplete";
}

export function isTodayVisibleTask(
  task: TaskItem,
  todayDateKey: string
): boolean {
  if (task.status !== "incomplete" || task.todayDateKey !== todayDateKey) {
    return false;
  }

  return isRegularTask(task) || task.planNodeType === "task";
}

export function getPlanNodeDepth(task: TaskItem): number {
  if (typeof task.planDepth === "number") {
    return task.planDepth;
  }

  if (task.planNodeType === "plan") {
    return 0;
  }

  return task.parentTaskId ? 1 : 0;
}

export function getOrderedPlanNodes<TTask extends TaskItem>(
  tasks: TTask[]
): TTask[] {
  return [...tasks].sort((firstTask, secondTask) => {
    const firstOrder = firstTask.planOrder ?? Number.MAX_SAFE_INTEGER;
    const secondOrder = secondTask.planOrder ?? Number.MAX_SAFE_INTEGER;

    if (firstOrder !== secondOrder) {
      return firstOrder - secondOrder;
    }

    return getTimestampMillis(firstTask.createdAt) - getTimestampMillis(secondTask.createdAt);
  });
}

export function getPlanDescendants(
  root: TaskItem,
  planNodes: TaskItem[]
): TaskItem[] {
  if (!root.id) {
    return [];
  }

  const descendants: TaskItem[] = [];
  const remaining = [...planNodes];
  const visit = (parentId: string): void => {
    getOrderedPlanNodes(
      remaining.filter((task) => task.parentTaskId === parentId)
    ).forEach((child) => {
      descendants.push(child);
      if (child.id) {
        visit(child.id);
      }
    });
  };

  visit(root.id);
  return descendants;
}

export function getPlanProgressSummary(nodes: TaskItem[]): PlanProgressSummary {
  const trackableNodes = nodes.filter(
    (task) => task.planNodeType === "task" || task.planNodeType === "milestone"
  );
  const completed = trackableNodes.filter(
    (task) => task.status === "completed"
  ).length;
  const total = trackableNodes.length;

  return {
    completed,
    total,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

export function getPlanPathLabel(
  task: TaskItem,
  planNodesById: Map<string, TaskItem>
): string | null {
  if (!task.planNodeType || !task.planId) {
    return null;
  }

  const root = planNodesById.get(task.planId);
  const parent =
    task.parentTaskId && task.parentTaskId !== task.planId
      ? planNodesById.get(task.parentTaskId)
      : null;
  const path = [root?.title, parent?.title].filter(Boolean);

  return path.length > 0 ? path.join(" / ") : null;
}

export function getNextRecurringDueDate(
  dueDate: string,
  frequency: TaskRepeatFrequency,
  afterDateKey: string
): string {
  const anchorDate = parseDateKey(dueDate);
  const anchorDay = anchorDate.getDate();
  const anchorMonth = anchorDate.getMonth();
  let nextDate = new Date(anchorDate);

  while (formatDateKey(nextDate) <= afterDateKey) {
    nextDate = advanceRecurringDate(nextDate, frequency, anchorDay, anchorMonth);
  }

  return formatDateKey(nextDate);
}

function advanceRecurringDate(
  currentDate: Date,
  frequency: TaskRepeatFrequency,
  anchorDay: number,
  anchorMonth: number
): Date {
  switch (frequency) {
    case "daily":
      return addDays(currentDate, 1);
    case "weekly":
      return addDays(currentDate, 7);
    case "monthly":
      return addMonthsClamped(currentDate, 1, anchorDay);
    case "yearly":
      return addYearsClamped(currentDate, 1, anchorMonth, anchorDay);
    default:
      return currentDate;
  }
}

function addDays(date: Date, count: number): Date {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + count);
  nextDate.setHours(0, 0, 0, 0);
  return nextDate;
}

function addMonthsClamped(date: Date, count: number, anchorDay: number): Date {
  const year = date.getFullYear();
  const monthIndex = date.getMonth() + count;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(
    targetYear,
    targetMonth,
    Math.min(anchorDay, daysInTargetMonth),
    0,
    0,
    0,
    0
  );
}

function addYearsClamped(
  date: Date,
  count: number,
  anchorMonth: number,
  anchorDay: number
): Date {
  const targetYear = date.getFullYear() + count;
  const daysInTargetMonth = new Date(targetYear, anchorMonth + 1, 0).getDate();
  return new Date(
    targetYear,
    anchorMonth,
    Math.min(anchorDay, daysInTargetMonth),
    0,
    0,
    0,
    0
  );
}

/**
 * The day's housekeeping: yesterday's Today tasks return to the top of All, completed repeating
 * tasks reopen on their next due date, tasks due soon join Today, and backlog order is compacted.
 */
export function normalizeTasksForToday(
  tasks: TaskItem[],
  todayDateKey: string
): TaskNormalizationPatch[] {
  const patchesById = new Map<string, Partial<TaskItem>>();

  const mergePatch = (id: string, updates: Partial<TaskItem>): void => {
    patchesById.set(id, {
      ...(patchesById.get(id) ?? {}),
      ...updates,
    });
  };

  const carryoverTasks = getOrderedTasks(
    tasks.filter(
      (task): task is TaskItem & { id: string } =>
        Boolean(task.id) &&
        task.status === "incomplete" &&
        Boolean(task.todayDateKey) &&
        task.todayDateKey !== todayDateKey
    ),
    "todayOrder"
  );
  const regularCarryoverTasks = carryoverTasks.filter(isRegularTask);
  const carryoverTaskIds = new Set(
    regularCarryoverTasks.map((task) => task.id)
  );

  carryoverTasks.forEach((task) => {
    mergePatch(task.id, {
      todayDateKey: null,
      todayOrder: null,
    });
  });

  const reopenedRecurringTasks = tasks.filter(
    (task): task is TaskItem & { id: string } =>
      Boolean(task.id) &&
      isRegularTask(task) &&
      task.status === "completed" &&
      Boolean(task.repeatRule) &&
      Boolean(task.nextRecurringDueDate) &&
      task.nextRecurringDueDate! <= todayDateKey
  );
  const reopenedRecurringTaskIds = new Set(
    reopenedRecurringTasks.map((task) => task.id)
  );

  reopenedRecurringTasks.forEach((task) => {
    mergePatch(task.id, {
      status: "incomplete",
      completedAt: null,
      todayDateKey: null,
      todayOrder: null,
      dueDate: task.nextRecurringDueDate,
      nextRecurringDueDate: null,
    });
  });

  const dueSoonTasks = getOrderedTasks(
    tasks.filter(
      (task): task is TaskItem & { id: string } =>
        Boolean(task.id) && shouldJoinToday({ ...task, ...patchesById.get(task.id!) }, todayDateKey)
    ),
    "todayOrder"
  );
  const dueSoonTaskIds = new Set(dueSoonTasks.map((task) => task.id));
  const lastTodayOrder = Math.max(
    -1,
    ...tasks.filter((task) => isTodayVisibleTask(task, todayDateKey)).map((task) => task.todayOrder ?? 0)
  );
  dueSoonTasks.forEach((task, index) => {
    mergePatch(task.id, {
      todayDateKey,
      todayOrder: lastTodayOrder + 1 + index,
      autoTodayPromotedForDate: todayDateKey,
    });
  });

  const remainingBacklogTasks = getOrderedTasks(
    tasks.filter(
      (task): task is TaskItem & { id: string } => {
        if (
          !task.id ||
          !isRegularTask(task) ||
          carryoverTaskIds.has(task.id)
        ) {
          return false;
        }

        return (
          (task.status === "incomplete" && task.todayDateKey !== todayDateKey) ||
          reopenedRecurringTaskIds.has(task.id)
        );
      }
    ),
    "backlogOrder"
  );

  const backlogTasks = [...regularCarryoverTasks, ...remainingBacklogTasks]
    .filter((task) => !dueSoonTaskIds.has(task.id));
  backlogTasks.forEach((task, index) => {
    if (task.backlogOrder !== index) {
      mergePatch(task.id, {
        backlogOrder: index,
      });
    }
  });

  return Array.from(patchesById.entries()).map(([id, updates]) => ({
    id,
    updates,
  }));
}

export function getOrderedTasks<TTask extends TaskItem>(
  tasks: TTask[],
  orderField: TaskOrderField
): TTask[] {
  return [...tasks].sort((firstTask, secondTask) => {
    const firstOrder = firstTask[orderField] ?? Number.MAX_SAFE_INTEGER;
    const secondOrder = secondTask[orderField] ?? Number.MAX_SAFE_INTEGER;

    if (firstOrder !== secondOrder) {
      return firstOrder - secondOrder;
    }

    return getTimestampMillis(firstTask.createdAt) - getTimestampMillis(secondTask.createdAt);
  });
}

export function buildReorderedTaskUpdates(
  orderedTasks: TaskItem[],
  visibleTaskIds: string[],
  activeTaskId: string,
  overTaskId: string,
  orderField: TaskOrderField
): Array<{ id: string; order: number }> {
  const fullTaskIds = orderedTasks
    .map((task) => task.id)
    .filter((taskId): taskId is string => Boolean(taskId));
  const visibleIds = fullTaskIds.filter((taskId) => visibleTaskIds.includes(taskId));
  const activeIndex = visibleIds.indexOf(activeTaskId);
  const overIndex = visibleIds.indexOf(overTaskId);

  if (activeIndex === -1 || overIndex === -1 || activeIndex === overIndex) {
    return [];
  }

  const nextVisibleIds = arrayMove(visibleIds, activeIndex, overIndex);
  const nextTaskIds: string[] = [];
  let visibleCursor = 0;

  fullTaskIds.forEach((taskId) => {
    if (visibleIds.includes(taskId)) {
      nextTaskIds.push(nextVisibleIds[visibleCursor]);
      visibleCursor += 1;
      return;
    }

    nextTaskIds.push(taskId);
  });

  return nextTaskIds.reduce<Array<{ id: string; order: number }>>((updates, taskId, index) => {
    const matchingTask = orderedTasks.find((task) => task.id === taskId);
    const currentOrder = matchingTask?.[orderField] ?? index;

    if (currentOrder !== index) {
      updates.push({ id: taskId, order: index });
    }

    return updates;
  }, []);
}

function getTimestampMillis(timestamp: Timestamp | null | undefined): number {
  return timestamp?.toMillis?.() ?? 0;
}
