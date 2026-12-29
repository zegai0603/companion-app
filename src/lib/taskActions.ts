import {
  collection,
  doc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { cancelLocalSave, queueWrite, saveLocally, whenCached } from "./localSaves";
import {
  TaskItem,
  TaskRepeatFrequency,
} from "../types/types";
import {
  getNextRecurringDueDate,
  getOrderedTasks,
  isRegularTask,
  isTodayVisibleTask,
} from "./tasks";

/**
 * Task writes shared by every surface that creates or completes tasks
 * (Today, the capture sheet, the Tasks workspace).
 */

export interface NewTaskInput {
  title: string;
  addToToday: boolean;
  dueDate?: string | null;
  /** "HH:mm"; kept only with a due date. */
  dueTime?: string | null;
  groupId?: string | null;
  note?: string;
  repeatFrequency?: TaskRepeatFrequency | "none";
}

const minOrder = (values: number[]): number =>
  values.length === 0 ? 0 : Math.min(...values) - 1;

const maxOrder = (values: number[]): number =>
  values.length === 0 ? 0 : Math.max(...values) + 1;

/** New backlog tasks go to the top; new Today tasks go to the end of Today. */
export const buildNewTask = (
  input: NewTaskInput,
  existingTasks: TaskItem[],
  todayDateKey: string
): Omit<TaskItem, "id"> => {
  const todayTasks = getOrderedTasks(
    existingTasks.filter((task) => isTodayVisibleTask(task, todayDateKey)),
    "todayOrder"
  );
  const backlogTasks = existingTasks.filter(
    (task) =>
      isRegularTask(task) &&
      task.status === "incomplete" &&
      task.todayDateKey !== todayDateKey
  );
  const now = Timestamp.now();
  const dueDate = input.dueDate || null;
  const repeat = input.repeatFrequency ?? "none";

  return {
    title: input.title.trim(),
    status: "incomplete",
    groupId: input.groupId ?? null,
    note: input.note?.trim() ?? "",
    startDate: null,
    dueDate,
    ...(dueDate && input.dueTime ? { dueTime: input.dueTime } : {}),
    repeatRule: dueDate && repeat !== "none" ? { frequency: repeat } : null,
    todayDateKey: input.addToToday ? todayDateKey : null,
    backlogOrder: minOrder(backlogTasks.map((task) => task.backlogOrder ?? 0)),
    todayOrder: input.addToToday
      ? maxOrder(todayTasks.map((task) => task.todayOrder ?? 0))
      : null,
    completedAt: null,
    nextRecurringDueDate: null,
    createdAt: now,
    updatedAt: now,
  };
};

export const saveNewTask = async (
  uid: string,
  task: Omit<TaskItem, "id">
): Promise<string> => {
  // Kept on this device until Firestore confirms, like money entries.
  const ref = doc(collection(db, "users", uid, "tasks"));
  await saveLocally(ref, task);
  return ref.id;
};

export const completedTaskPatch = (
  task: TaskItem,
  todayDateKey: string
): Partial<TaskItem> => ({
  status: "completed",
  completedAt: Timestamp.now(),
  todayDateKey: null,
  todayOrder: null,
  nextRecurringDueDate:
    task.repeatRule && task.dueDate
      ? getNextRecurringDueDate(task.dueDate, task.repeatRule.frequency, todayDateKey)
      : null,
});

/** Undoing a completion restores the task exactly as it was. */
export const restoreTaskPatch = (task: TaskItem): Partial<TaskItem> => ({
  status: task.status,
  completedAt: task.completedAt,
  todayDateKey: task.todayDateKey,
  todayOrder: task.todayOrder,
  nextRecurringDueDate: task.nextRecurringDueDate,
});

export const updateTaskDoc = (
  uid: string,
  taskId: string,
  patch: Partial<TaskItem>
): void =>
  queueWrite(updateDoc(doc(db, "users", uid, "tasks", taskId), {
    ...patch,
    updatedAt: Timestamp.now(),
  }));

/** Resolves once this device has stored the deletes; they reach the server when there is a connection. */
export const deleteTaskDocs = async (uid: string, ids: string[]): Promise<void> => {
  const batch = writeBatch(db);
  const refs = ids.map((id) => doc(db, "users", uid, "tasks", id));
  refs.forEach((ref) => batch.delete(ref));
  const committed = batch.commit();
  queueWrite(committed);
  // Receipts go only once the delete is stored; earlier, a reload could replay the save.
  await Promise.all(refs.map((ref) => whenCached(ref, (snapshot) => !snapshot.exists(), committed)));
  ids.forEach(cancelLocalSave);
};

export const createPreviewId = (prefix: string): string =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
