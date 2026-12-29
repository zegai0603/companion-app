// Pure calendar rules shared by the web app and Cloud Functions, so a reminder
// always agrees with what the calendar shows. Keep this file free of imports.
//
// Times are Kuala Lumpur wall-clock strings: "YYYY-MM-DDTHH:mm", or
// "YYYY-MM-DD" for all-day events. Arithmetic runs in UTC so that the device
// time zone never shifts an event.
// shortcut: one fixed home time zone, add a per-event zone if events must
// follow the user abroad.

export const HOME_UTC_OFFSET = "+08:00";
const HOME_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_SUPPORTED_DAY = "2100-12-31";
export const OPEN_ENDED_DAY = "9999-12-31";
const ALL_DAY_REMINDER_TIME = "09:00";

export type EventFrequency = "daily" | "weekly" | "monthly" | "yearly";

export interface EventRepeat {
  frequency: EventFrequency;
  interval: number;
  /** Weekly only. 0 is Sunday; empty means the start day's weekday. */
  weekdays: number[];
  /** Monthly/yearly only. 1-4 or -1 (last) repeats on the nth weekday. */
  nth: number | null;
  /** Last day on which an occurrence may start, inclusive. */
  until: string | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  note: string;
  location: string;
  start: string;
  /** Exclusive for timed events, inclusive last day for all-day events. */
  end: string;
  allDay: boolean;
  color: string;
  repeat: EventRepeat | null;
  /** Occurrence start days removed from a series. */
  exceptions: string[];
  reminderMinutes: number | null;
}

export interface EventOccurrence {
  event: CalendarEvent;
  /** The occurrence's original start day, which identifies it in a series. */
  day: string;
  start: string;
  end: string;
  /** Last calendar day the occurrence is visible on. */
  lastDay: string;
}

const toMs = (wall: string): number =>
  Date.parse(wall.length === 10 ? `${wall}T00:00Z` : `${wall}Z`);

const dayOf = (wall: string): string => wall.slice(0, 10);
const pad = (value: number): string => String(value).padStart(2, "0");

export const addDays = (day: string, count: number): string =>
  new Date(toMs(day) + count * DAY_MS).toISOString().slice(0, 10);

export const dayDifference = (from: string, to: string): number =>
  Math.round((toMs(dayOf(to)) - toMs(dayOf(from))) / DAY_MS);

export const addMinutes = (wall: string, minutes: number): string =>
  new Date(toMs(wall) + minutes * 60_000).toISOString().slice(0, 16);

export const minutesBetween = (from: string, to: string): number =>
  (toMs(to) - toMs(from)) / 60_000;

export const weekdayOf = (day: string): number =>
  new Date(toMs(dayOf(day))).getUTCDay();

/** The current Kuala Lumpur wall-clock time for an instant. */
export const wallTime = (instant: number): string =>
  new Date(instant + HOME_OFFSET_MS).toISOString().slice(0, 16);

export const wallToDate = (wall: string): Date =>
  new Date(`${wall}:00${HOME_UTC_OFFSET}`);

export function isDayKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(toMs(value)) &&
    new Date(toMs(value)).toISOString().slice(0, 10) === value;
}

export const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const isWall = (value: unknown): value is string =>
  typeof value === "string" && value[10] === "T" &&
  isDayKey(value.slice(0, 10)) && isTime(value.slice(11));

function nthWeekday(
  year: number, month: number, weekday: number, nth: number
): number {
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const firstMatch = 1 + (weekday - first + 7) % 7;
  if (nth > 0) return firstMatch + (nth - 1) * 7;
  return firstMatch + Math.floor((daysInMonth - firstMatch) / 7) * 7;
}

/** Series start days from `fromDay` onward, in order. */
export function* occurrenceDays(
  event: Pick<CalendarEvent, "start" | "repeat" | "exceptions">,
  fromDay: string
): Generator<string> {
  const startDay = dayOf(event.start);
  const repeat = event.repeat;
  const until = repeat?.until ?? LAST_SUPPORTED_DAY;
  const allowed = (day: string): boolean => day >= startDay &&
    day >= fromDay && !event.exceptions.includes(day);

  if (!repeat) {
    if (allowed(startDay)) yield startDay;
    return;
  }

  const interval = Math.max(1, Math.floor(repeat.interval) || 1);
  if (repeat.frequency === "daily") {
    const skipped = Math.max(
      0, Math.ceil(dayDifference(startDay, fromDay) / interval));
    for (let day = addDays(startDay, skipped * interval); day <= until;
      day = addDays(day, interval)) {
      if (allowed(day)) yield day;
    }
    return;
  }

  if (repeat.frequency === "weekly") {
    const monday = addDays(startDay, -((weekdayOf(startDay) + 6) % 7));
    const offsets = (repeat.weekdays.length ?
      repeat.weekdays : [weekdayOf(startDay)])
      .map((weekday) => (weekday + 6) % 7).sort((a, b) => a - b);
    const span = interval * 7;
    const skipped = Math.max(
      0, Math.floor(dayDifference(monday, fromDay) / span));
    for (let week = addDays(monday, skipped * span); week <= until;
      week = addDays(week, span)) {
      for (const offset of offsets) {
        const day = addDays(week, offset);
        if (day <= until && allowed(day)) yield day;
      }
    }
    return;
  }

  const [startYear, startMonth, startDate] = startDay.split("-").map(Number);
  const step = interval * (repeat.frequency === "yearly" ? 12 : 1);
  for (let index = startMonth - 1; ; index += step) {
    const year = startYear + Math.floor(index / 12);
    const month = index % 12;
    if (`${year}-${pad(month + 1)}-01` > until) return;
    const date = repeat.nth ?
      nthWeekday(year, month, weekdayOf(startDay), repeat.nth) : startDate;
    const day = `${year}-${pad(month + 1)}-${pad(date)}`;
    // Months without a 31st (or 29 February) are skipped, as in Google Calendar.
    if (isDayKey(day) && day <= until && allowed(day)) yield day;
  }
}

function occurrenceOn(event: CalendarEvent, day: string): EventOccurrence {
  const start = event.allDay ? day : `${day}${event.start.slice(10)}`;
  const end = event.allDay ?
    addDays(day, dayDifference(event.start, event.end)) :
    addMinutes(start, minutesBetween(event.start, event.end));
  // A timed event that ends at midnight does not occupy the next day.
  const lastDay = !event.allDay && end > start && end.endsWith("T00:00") ?
    addDays(dayOf(end), -1) : dayOf(end);
  return { event, day, start, end, lastDay };
}

/** Occurrences visible between two days, inclusive, ordered for display. */
export function expandEvents(
  events: CalendarEvent[], fromDay: string, toDay: string
): EventOccurrence[] {
  const result: EventOccurrence[] = [];
  for (const event of events) {
    const length = dayDifference(event.start, event.end);
    for (const day of occurrenceDays(event, addDays(fromDay, -length))) {
      if (day > toDay) break;
      const occurrence = occurrenceOn(event, day);
      if (occurrence.lastDay >= fromDay) result.push(occurrence);
    }
  }
  return result.sort((a, b) => a.start.localeCompare(b.start) ||
    b.end.localeCompare(a.end) || a.event.title.localeCompare(b.event.title));
}

/** Final day of an event or series; the app loads events by this field. */
export function eventLastDay(event: CalendarEvent): string {
  if (!event.repeat) return occurrenceOn(event, dayOf(event.start)).lastDay;
  if (!event.repeat.until) return OPEN_ENDED_DAY;
  return addDays(event.repeat.until, dayDifference(event.start, event.end));
}

const reminderWall = (
  event: CalendarEvent, occurrence: EventOccurrence
): string => addMinutes(
  event.allDay ? `${occurrence.day}T${ALL_DAY_REMINDER_TIME}` :
    occurrence.start,
  -(event.reminderMinutes ?? 0)
);

/** The first reminder after `now`, with the occurrence it belongs to. */
export function nextEventReminder(
  event: CalendarEvent, now: number
): { at: Date; occurrence: EventOccurrence } | null {
  if (event.reminderMinutes === null) return null;
  const nowWall = wallTime(now);
  for (const day of occurrenceDays(event, dayOf(nowWall))) {
    const occurrence = occurrenceOn(event, day);
    const wall = reminderWall(event, occurrence);
    if (wallToDate(wall).getTime() > now) {
      return { at: wallToDate(wall), occurrence };
    }
  }
  return null;
}

/** The occurrence a stored reminder instant was computed for. */
export function occurrenceForReminder(
  event: CalendarEvent, at: Date
): EventOccurrence | null {
  const wall = wallTime(at.getTime());
  for (const day of occurrenceDays(event, dayOf(wall))) {
    const occurrence = occurrenceOn(event, day);
    const reminder = reminderWall(event, occurrence);
    if (reminder === wall) return occurrence;
    if (reminder > wall) return null;
  }
  return null;
}

export interface ReminderTask {
  status?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  nextRecurringDueDate?: string | null;
}

/** Due-time reminder of a task, including the next turn of a repeating one. */
export function nextTaskReminder(task: ReminderTask, now: number): Date | null {
  const day = task.status === "incomplete" ?
    task.dueDate : task.nextRecurringDueDate;
  if (!isDayKey(day) || !isTime(task.dueTime)) return null;
  const at = wallToDate(`${day}T${task.dueTime}`);
  return at.getTime() > now ? at : null;
}

const DUE_SOON_DAYS = 3;

/**
 * Whether a task due soon or overdue should be added to Today. Once a day at
 * most, so that taking it out of Today lasts until tomorrow.
 */
export function shouldJoinToday(task: {
  title?: string;
  status?: string;
  dueDate?: string | null;
  planNodeType?: string;
  todayDateKey?: string | null;
  autoTodayPromotedForDate?: string | null;
}, today: string): boolean {
  return task.status === "incomplete" && Boolean(task.title) &&
    (!task.planNodeType || task.planNodeType === "task") &&
    (task.todayDateKey ?? "") < today &&
    (task.autoTodayPromotedForDate ?? "") < today &&
    isDayKey(task.dueDate) &&
    dayDifference(today, task.dueDate) <= DUE_SOON_DAYS;
}

export function validateEvent(event: CalendarEvent): string | null {
  if (!event.title.trim()) return "Add a title.";
  const valid = event.allDay ? isDayKey : isWall;
  if (!valid(event.start) || !valid(event.end)) {
    return "Choose a valid start and end.";
  }
  if (event.end < event.start) return "The end must be after the start.";
  const until = event.repeat?.until;
  if (until && (!isDayKey(until) || until < dayOf(event.start))) {
    return "The repeat end date must be after the start.";
  }
  return null;
}
