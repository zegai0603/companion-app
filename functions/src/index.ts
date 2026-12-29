import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { v1 as firestoreAdmin } from "@google-cloud/firestore";
import {
  DocumentReference,
  getFirestore,
  Timestamp,
} from "firebase-admin/firestore";
import { initializeApp } from "firebase-admin/app";
import * as logger from "firebase-functions/logger";
import { APP_TIME_ZONE, getDateKeyForTimeZone } from "./dates";
import { sendTelegramMessage, telegramSecrets } from "./telegram";
import { sendDueSoonTaskReminders } from "./taskReminders";
import { nextTaskReminder, shouldJoinToday } from "./shared/calendar";

initializeApp();
export { assistant } from "./assistant";
export { sendDueReminders } from "./reminders";
export { confirmTaskRemindersOn } from "./taskReminders";
export {
  googleCalendarCallback,
  googleCalendarConnect,
  googleCalendarDisconnect,
  publishAllOnConnect,
  publishEventToGoogle,
} from "./googleCalendar";
const db = getFirestore();
// --- Interface Definitions (ensure these match your frontend types.ts) ---
interface Transaction {
  id: string | number;
  amount: number;
  description: string;
  category: string;
  type: "Expense" | "Income" | "Investment" | "Savings";
  date: Timestamp;
}

interface MonthlyTransactionsDoc {
  entries: Transaction[];
}

interface TaskItem {
  id?: string;
  title?: string;
  status?: "incomplete" | "completed";
  groupId?: string | null;
  note?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  nextRecurringDueDate?: string | null;
  nextReminderAt?: Timestamp | null;
  todayDateKey?: string | null;
  todayOrder?: number | null;
  backlogOrder?: number;
  planNodeType?: "plan" | "branch" | "task" | "milestone";
  planId?: string | null;
  parentTaskId?: string | null;
  createdAt?: Timestamp;
  autoTodayPromotedForDate?: string | null;
}

// --- 2. The Triggers ---

async function promoteDueSoonTask(
  taskRef: DocumentReference,
  todayDateKey: string
): Promise<void> {
  // Read current state atomically: Firestore events can be stale or duplicated.
  // A task can be auto-promoted only once per day, even if a client removes it.
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(taskRef);
    const task = snapshot.data() as TaskItem | undefined;
    if (!task || !shouldJoinToday(task, todayDateKey)) return;

    transaction.update(taskRef, {
      todayDateKey,
      // Timestamp ordering appends without reading every other task.
      todayOrder: Date.now(),
      autoTodayPromotedForDate: todayDateKey,
      updatedAt: Timestamp.now(),
    });
  });
}

/**
 * Keeps nextReminderAt in step with the due date and time, whichever screen
 * changed the task. A reminder already due is left for sendDueReminders.
 */
async function syncTaskReminder(
  ref: DocumentReference,
  task: TaskItem,
  before: TaskItem | undefined
): Promise<void> {
  const now = Date.now();
  const stored = task.nextReminderAt?.toMillis() ?? null;
  const rescheduled = !before || task.status !== before.status ||
    task.dueDate !== before.dueDate || task.dueTime !== before.dueTime ||
    task.nextRecurringDueDate !== before.nextRecurringDueDate;
  if (stored !== null && stored <= now && !rescheduled) return;
  const next = nextTaskReminder({
    status: task.status ?? "incomplete",
    dueDate: task.dueDate ?? null,
    dueTime: task.dueTime ?? null,
    nextRecurringDueDate: task.nextRecurringDueDate ?? null,
  }, now);
  if ((next?.getTime() ?? null) === stored) return;
  await ref.update({nextReminderAt: next ? Timestamp.fromDate(next) : null});
}

export const promoteDueSoonTaskToToday = onDocumentWritten({
  document: "users/{userId}/tasks/{taskId}",
  region: "asia-southeast1",
  maxInstances: 1,
  minInstances: 0,
  retry: false,
}, async (event) => {
  const after = event.data?.after;
  if (!after?.exists) return;
  const task = after.data() as TaskItem;
  const before = event.data?.before.data() as TaskItem | undefined;
  await syncTaskReminder(after.ref, task, before);
  // Ignore ordering, Today assignment, and our own marker writes before any IO.
  if (before && task.status === before.status &&
    task.dueDate === before.dueDate && task.title === before.title &&
    task.planNodeType === before.planNodeType) return;

  const todayDateKey = getDateKeyForTimeZone(new Date());
  if (!shouldJoinToday(task, todayDateKey)) return;
  await promoteDueSoonTask(after.ref, todayDateKey);
});

export const promoteDueSoonTasksToToday = onSchedule({
  schedule: "every day 07:55",
  timeZone: APP_TIME_ZONE,
  maxInstances: 1,
  minInstances: 0,
  retryCount: 0,
}, async () => {
  const todayDateKey = getDateKeyForTimeZone(new Date());
  const users = await db.collection("users").get();
  for (const user of users.docs) {
    const tasks = await user.ref.collection("tasks").get();
    for (const task of tasks.docs) {
      if (shouldJoinToday(task.data() as TaskItem, todayDateKey)) {
        await promoteDueSoonTask(task.ref, todayDateKey);
      }
    }
  }
  // Folded into this job to stay within the three free Cloud Scheduler jobs.
  await sendDueSoonTaskReminders();
});

/**
 * Recounts the lifetime totals from the whole ledger. Adding differences would
 * drift: Firestore can deliver a write twice, and one edit can write two months
 * at once.
 * shortcut: reads every month document per ledger write; keep yearly subtotals
 * if a ledger reaches hundreds of months.
 */
export const updateLifetimeTotals = onDocumentWritten(
  "users/{userId}/transactions/{monthId}",
  async (event) => {
    const userRef = db.collection("users").doc(event.params.userId);
    await db.runTransaction(async (transaction) => {
      const user = await transaction.get(userRef);
      if (!user.exists) {
        logger.warn("No profile to update lifetime totals on.");
        return;
      }
      const months = await transaction.get(userRef.collection("transactions"));
      const totals = { Expense: 0, Income: 0, Savings: 0, Investment: 0 };
      for (const month of months.docs) {
        const entries = (month.data() as MonthlyTransactionsDoc).entries ?? [];
        for (const entry of entries) totals[entry.type] += entry.amount;
      }
      transaction.update(userRef, {
        lifetimeSpending: totals.Expense,
        lifetimeSavings: totals.Savings,
        lifetimeNetSavings: totals.Income - totals.Expense,
      });
    });
  }
);

const firestoreAdminClient = new firestoreAdmin.FirestoreAdminClient();

// Exports to gs://{projectId}-firestore-backups. The bucket and its access are
// one-time setup; see docs/engineering/project-structure.md.
export const scheduledFirestoreBackup = onSchedule({
  schedule: "every day 02:00",
  timeZone: APP_TIME_ZONE,
  secrets: telegramSecrets,
  maxInstances: 1,
  retryCount: 0,
  timeoutSeconds: 540,
}, async () => {
  try {
    const projectId = process.env.GCLOUD_PROJECT;
    if (!projectId) throw new Error("Google Cloud project ID not found.");
    const [operation] = await firestoreAdminClient.exportDocuments({
      name: firestoreAdminClient.databasePath(projectId, "(default)"),
      outputUriPrefix: `gs://${projectId}-firestore-backups/` +
        getDateKeyForTimeZone(new Date()),
      collectionIds: [],
    });
    // Starting an export proves nothing; wait until the files are written.
    await operation.promise();
    logger.info("Firestore backup finished.");
  } catch (error) {
    await sendTelegramMessage("<b>Sophos backup failed</b>\n\n" +
      "Last night's data backup did not finish. Check the " +
      "scheduledFirestoreBackup logs.");
    throw error;
  }
});
