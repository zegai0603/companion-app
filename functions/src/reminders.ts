import {
  DocumentReference,
  getFirestore,
  Timestamp,
} from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import {
  CalendarEvent,
  EventOccurrence,
  nextEventReminder,
  nextTaskReminder,
  occurrenceForReminder,
  ReminderTask,
  wallTime,
} from "./shared/calendar";
import {
  ownerId,
  sendTelegramMessage,
  telegramSecrets,
  telegramText,
} from "./telegram";

type Stored = { nextReminderAt?: Timestamp | null };
type StoredTask = ReminderTask & Stored & { title?: string; note?: string };
type StoredEvent = CalendarEvent & Stored;

const clock = (wall: string): string => wall.slice(11);

export function eventReminderText(occurrence: EventOccurrence): string {
  const { event, start, end } = occurrence;
  const when = event.allDay ? `${occurrence.day}, all day` :
    start.slice(0, 10) === end.slice(0, 10) ?
      `${occurrence.day}, ${clock(start)} to ${clock(end)}` :
      `${start.replace("T", " ")} to ${end.replace("T", " ")}`;
  return [
    `<b>Event reminder</b>\n<b>${telegramText(event.title, 800)}</b>`,
    when,
    event.location ? `<b>Where:</b> ${telegramText(event.location, 300)}` : "",
    event.note ? `<blockquote>${telegramText(event.note, 2000)}</blockquote>` :
      "",
  ].filter(Boolean).join("\n\n");
}

function taskReminderText(task: StoredTask, at: Date): string {
  return [
    "<b>Task reminder</b>\n" +
      `<b>${telegramText(task.title ?? "Task", 800)}</b>`,
    `<b>Due:</b> ${wallTime(at.getTime()).replace("T", " ")}`,
    task.note ? `<blockquote>${telegramText(task.note, 2000)}</blockquote>` :
      "",
  ].filter(Boolean).join("\n\n");
}

/** Claims a due reminder by moving it forward, so it is sent at most once. */
async function claimReminder(
  ref: DocumentReference, kind: "events" | "tasks", now: number
): Promise<string | null> {
  return getFirestore().runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data() as Stored | undefined;
    const at = data?.nextReminderAt?.toDate();
    if (!at || at.getTime() > now) return null;
    if (kind === "events") {
      const event = { ...data, id: ref.id } as StoredEvent;
      let next: ReturnType<typeof nextEventReminder>;
      try {
        next = nextEventReminder(event, now);
      } catch {
        // Retire a malformed record instead of failing on it every minute.
        logger.error("An event has invalid dates; its reminder was cleared.");
        transaction.update(ref, { nextReminderAt: null });
        return null;
      }
      transaction.update(ref, {
        nextReminderAt: next ? Timestamp.fromDate(next.at) : null,
      });
      const occurrence = occurrenceForReminder(event, at);
      return occurrence && eventReminderText(occurrence);
    }
    const task = data as StoredTask;
    transaction.update(ref, { nextReminderAt: null });
    // Recheck the stored due time: the task may have changed since.
    const due = nextTaskReminder(task, at.getTime() - 1);
    return due?.getTime() === at.getTime() ? taskReminderText(task, at) : null;
  });
}

export const sendDueReminders = onSchedule({
  schedule: "every 1 minutes",
  timeZone: "Asia/Kuala_Lumpur",
  region: "asia-southeast1",
  secrets: telegramSecrets,
  minInstances: 0,
  maxInstances: 1,
  retryCount: 0,
  memory: "256MiB",
  timeoutSeconds: 120,
}, async () => {
  if (!ownerId.value()) return;
  const now = Date.now();
  const user = getFirestore().collection("users").doc(ownerId.value());
  for (const kind of ["events", "tasks"] as const) {
    // An idle minute costs one billed read per collection.
    const due = await user.collection(kind)
      .where("nextReminderAt", "<=", Timestamp.fromMillis(now))
      .orderBy("nextReminderAt").limit(20).get();
    for (const snapshot of due.docs) {
      try {
        const text = await claimReminder(snapshot.ref, kind, now);
        if (text && !await sendTelegramMessage(text)) {
          logger.error("A reminder could not be delivered.", { kind });
        }
      } catch {
        // Still unclaimed, so the next run tries again.
        logger.error("A reminder could not be claimed.", { kind });
      }
    }
  }
});
