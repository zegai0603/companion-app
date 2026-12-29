import { useCallback, useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, Timestamp, where, writeBatch } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import { addDays, applyEventChange, eventLastDay, monthStart, nextEventReminder, validateEvent } from "./calendar";
import type { CalendarEvent, EventChange } from "./calendar";

const BATCH_SIZE = 400;
const SAVE_ERROR = "The calendar could not be saved. Reload to see what is stored.";

export function useCalendar(todayDateKey: string, previewEvents?: CalendarEvent[]) {
  const isPreview = previewEvents !== undefined;
  const [events, setEvents] = useState<CalendarEvent[]>(previewEvents ?? []);
  const [loading, setLoading] = useState(!isPreview);
  const [error, setError] = useState<string | null>(null);
  // Finished events load only when the user looks back, to keep reads low.
  const [fromDay, setFromDay] = useState(() => addDays(monthStart(todayDateKey), -7));
  const userId = auth.currentUser?.uid;

  useEffect(() => {
    if (isPreview || !userId) { setLoading(false); return; }
    return onSnapshot(
      query(collection(db, "users", userId, "events"), where("lastDay", ">=", fromDay)),
      (snapshot) => {
        const loaded = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }) as CalendarEvent);
        setEvents(loaded.filter((event) => !validateEvent(event)));
        setLoading(false);
        setError(null);
      },
      (failure) => {
        console.error("Could not load calendar:", failure);
        setError("The calendar could not be loaded. Reload to try again.");
        setLoading(false);
      }
    );
  }, [fromDay, isPreview, userId]);

  /** Widens the loaded period so that it includes `day`. */
  const loadFrom = useCallback((day: string) => {
    setFromDay((current) => day < current ? day : current);
  }, []);

  const change = useCallback(({ set, remove }: EventChange): void => {
    const problem = set.map(validateEvent).find(Boolean);
    if (problem) throw new Error(problem);
    if (isPreview) {
      setEvents((current) => applyEventChange(current, { set, remove }));
      return;
    }
    if (!userId) throw new Error("Sign in to save events.");
    setError(null);
    const now = Date.now();
    const writes = [
      ...set.map((event) => ({ id: event.id, event })), ...remove.map((id) => ({ id, event: null })),
    ];
    for (let index = 0; index < writes.length; index += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const { id, event } of writes.slice(index, index + BATCH_SIZE)) {
        const ref = doc(db, "users", userId, "events", id);
        if (!event) { batch.delete(ref); continue; }
        const data: Partial<CalendarEvent> = { ...event };
        delete data.id;
        const reminder = nextEventReminder(event, now);
        batch.set(ref, {
          ...data,
          lastDay: eventLastDay(event),
          nextReminderAt: reminder ? Timestamp.fromDate(reminder.at) : null,
          updatedAt: Timestamp.now(),
        });
      }
      // Not awaited: offline writes queue locally and show immediately.
      batch.commit().catch((failure) => {
        console.error("Could not save calendar:", failure);
        setError(SAVE_ERROR);
      });
    }
  }, [isPreview, userId]);

  return { events, loading, error, loadFrom, change };
}

export type CalendarData = ReturnType<typeof useCalendar>;
