// Due-soon task reminders sent as web push through Firebase Cloud Messaging.
// Devices register in users/{uid}/pushDevices/{deviceId} from the app's
// profile menu (src/lib/taskReminders.ts); each device chooses its window.
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getMessaging, Message } from "firebase-admin/messaging";
import * as logger from "firebase-functions/logger";
import {
  getDateKeyDayDelta,
  getDateKeyForTimeZone,
  isValidDateKey,
} from "./dates";

/** Days ahead a due date may be and still count as due soon. Matches the app. */
export const REMINDER_WINDOWS = [0, 1, 3, 7];
export const DEFAULT_REMINDER_WINDOW = 1;
const MAX_LISTED_TASKS = 4;
const REMINDER_TAG = "sophos-due-soon";

export type ReminderLanguage = "en" | "zh-CN";

export interface ReminderTask {
  title?: string;
  status?: string;
  dueDate?: string | null;
  planNodeType?: string;
  createdAt?: Timestamp;
}

export interface PushDevice {
  token?: string;
  windowDays?: number;
  language?: string;
  origin?: string;
  lastReminderSentForDate?: string;
}

export interface DueSoonEntry {
  title: string;
  dayDelta: number;
}

export function normalizeWindow(windowDays: unknown): number {
  return REMINDER_WINDOWS.includes(windowDays as number) ?
    (windowDays as number) :
    DEFAULT_REMINDER_WINDOW;
}

export function normalizeLanguage(language: unknown): ReminderLanguage {
  return language === "zh-CN" ? "zh-CN" : "en";
}

/**
 * Incomplete tasks and milestones whose due date is within windowDays of
 * today, plus anything overdue, most urgent first. Plan and branch
 * containers are left out because their leaves carry the work.
 */
export function selectDueSoonTasks(
  tasks: ReminderTask[],
  todayDateKey: string,
  windowDays: number
): DueSoonEntry[] {
  return tasks
    .filter((task) =>
      task.status === "incomplete" &&
      Boolean(task.title?.trim()) &&
      (!task.planNodeType ||
        task.planNodeType === "task" ||
        task.planNodeType === "milestone") &&
      typeof task.dueDate === "string" &&
      isValidDateKey(task.dueDate)
    )
    .map((task) => ({
      title: (task.title as string).trim(),
      dayDelta: getDateKeyDayDelta(task.dueDate as string, todayDateKey),
      createdAt: task.createdAt?.toMillis?.() ?? 0,
    }))
    .filter((entry) => entry.dayDelta <= windowDays)
    .sort((first, second) =>
      first.dayDelta - second.dayDelta || first.createdAt - second.createdAt
    )
    .map(({ title, dayDelta }) => ({ title, dayDelta }));
}

function dueLabel(dayDelta: number, language: ReminderLanguage): string {
  const days = Math.abs(dayDelta);
  if (language === "zh-CN") {
    if (dayDelta < 0) return `已逾期 ${days} 天`;
    if (dayDelta === 0) return "今天到期";
    if (dayDelta === 1) return "明天到期";
    return `${days} 天后到期`;
  }
  if (dayDelta < 0) return days === 1 ? "1 day overdue" : `${days} days overdue`;
  if (dayDelta === 0) return "Due today";
  if (dayDelta === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

function shortDueLabel(dayDelta: number, language: ReminderLanguage): string {
  if (language === "zh-CN") {
    if (dayDelta < 0) return "已逾期";
    if (dayDelta === 0) return "今天";
    if (dayDelta === 1) return "明天";
    return `${dayDelta} 天后`;
  }
  if (dayDelta < 0) return "overdue";
  if (dayDelta === 0) return "today";
  if (dayDelta === 1) return "tomorrow";
  return `in ${dayDelta} days`;
}

export function buildDueSoonReminder(
  entries: DueSoonEntry[],
  language: ReminderLanguage
): { title: string; body: string } | null {
  if (entries.length === 0) return null;

  if (entries.length === 1) {
    return {
      title: entries[0].title.slice(0, 120),
      body: dueLabel(entries[0].dayDelta, language),
    };
  }

  const lines = entries
    .slice(0, MAX_LISTED_TASKS)
    .map((entry) =>
      `${entry.title.slice(0, 80)} · ${shortDueLabel(entry.dayDelta, language)}`
    );
  const hidden = entries.length - MAX_LISTED_TASKS;
  if (hidden > 0) {
    lines.push(language === "zh-CN" ? `还有 ${hidden} 项` : `+${hidden} more`);
  }

  return {
    title: language === "zh-CN" ?
      `${entries.length} 项任务即将到期` :
      `${entries.length} tasks due soon`,
    body: lines.join("\n"),
  };
}

export function buildRemindersOnMessage(
  language: ReminderLanguage
): { title: string; body: string } {
  return language === "zh-CN" ?
    {
      title: "任务提醒已开启",
      body: "有任务快到期时，每天早上 8:00 会在这台设备上提醒你。",
    } :
    {
      title: "Task reminders are on",
      body: "You'll get a reminder on this device at 8:00 each morning " +
        "when tasks are due soon.",
    };
}

function toPushMessage(
  device: PushDevice,
  content: { title: string; body: string },
  tag: string
): Message {
  const origin = typeof device.origin === "string" ? device.origin : "";
  const link = /^https:\/\//.test(origin) ?
    `${origin}/dashboard?open=tasks` :
    undefined;

  return {
    token: device.token as string,
    notification: content,
    webpush: {
      notification: {
        icon: "/sophos-icon-192.png",
        badge: "/sophos-icon-192.png",
        tag,
        renotify: true,
      },
      ...(link ? { fcmOptions: { link } } : {}),
    },
    data: { kind: tag },
  };
}

const STALE_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/** One push per device listing tasks due within its window; run by the 07:55 job. */
export async function sendDueSoonTaskReminders(): Promise<void> {
  const db = getFirestore();
  const messaging = getMessaging();
  const todayDateKey = getDateKeyForTimeZone(new Date());
  const usersSnapshot = await db.collection("users").get();
  let sentCount = 0;

  for (const userDoc of usersSnapshot.docs) {
    const devicesSnapshot = await userDoc.ref.collection("pushDevices").get();
    const devices = devicesSnapshot.docs.filter((deviceDoc) => {
      const device = deviceDoc.data() as PushDevice;
      return typeof device.token === "string" && device.token &&
        device.lastReminderSentForDate !== todayDateKey;
    });
    if (devices.length === 0) continue;

    const tasksSnapshot = await userDoc.ref.collection("tasks").get();
    const tasks = tasksSnapshot.docs.map(
      (taskDoc) => taskDoc.data() as ReminderTask
    );

    for (const deviceDoc of devices) {
      const device = deviceDoc.data() as PushDevice;
      const content = buildDueSoonReminder(
        selectDueSoonTasks(tasks, todayDateKey, normalizeWindow(device.windowDays)),
        normalizeLanguage(device.language)
      );
      if (!content) continue;

      try {
        await messaging.send(toPushMessage(device, content, REMINDER_TAG));
        await deviceDoc.ref.update({
          lastReminderSentForDate: todayDateKey,
          lastReminderSentAt: Timestamp.now(),
        });
        sentCount += 1;
      } catch (error) {
        const code = (error as { code?: string }).code ?? "";
        if (STALE_TOKEN_CODES.has(code)) {
          await deviceDoc.ref.delete();
          logger.info(
            `Removed stale push device ${deviceDoc.id} for user ${userDoc.id}.`
          );
        } else {
          logger.error(
            `Due-soon reminder failed for device ${deviceDoc.id} ` +
            `of user ${userDoc.id}: ${code || String(error)}`
          );
        }
      }
    }
  }

  logger.info(`Sent ${sentCount} due-soon task reminders on ${todayDateKey}.`);
}

/** Confirms on the device itself that push delivery works once it turns on. */
export const confirmTaskRemindersOn = onDocumentCreated(
  "users/{userId}/pushDevices/{deviceId}",
  async (event) => {
    const device = event.data?.data() as PushDevice | undefined;
    if (!device?.token) return;

    try {
      await getMessaging().send(toPushMessage(
        device,
        buildRemindersOnMessage(normalizeLanguage(device.language)),
        "sophos-reminders-on"
      ));
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (STALE_TOKEN_CODES.has(code)) {
        await event.data?.ref.delete();
      }
      logger.error(
        `Reminder confirmation failed for device ${event.params.deviceId}: ` +
        `${code || String(error)}`
      );
    }
  }
);
