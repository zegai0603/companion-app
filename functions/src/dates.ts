// Local-date helpers shared by the scheduled task functions. Task due dates
// and Today assignments are stored as YYYY-MM-DD keys without a time.

/** The backend's local day for schedules and date keys. */
export const APP_TIME_ZONE = "Asia/Kuala_Lumpur";

export function getDateKeyForTimeZone(
  date: Date,
  timeZone: string = APP_TIME_ZONE
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const valueByType = new Map(parts.map((part) => [part.type, part.value]));

  return [
    valueByType.get("year"),
    valueByType.get("month"),
    valueByType.get("day"),
  ].join("-");
}

function parseDateKeyUtc(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return false;
  }

  const [year, month, day] = dateKey.split("-").map(Number);
  const parsedDate = parseDateKeyUtc(dateKey);

  return parsedDate.getUTCFullYear() === year &&
    parsedDate.getUTCMonth() === month - 1 &&
    parsedDate.getUTCDate() === day;
}

/** Whole days from todayDateKey to dateKey; negative when dateKey is past. */
export function getDateKeyDayDelta(
  dateKey: string,
  todayDateKey: string
): number {
  const millisecondsPerDay = 1000 * 60 * 60 * 24;
  return Math.round(
    (parseDateKeyUtc(dateKey).getTime() -
      parseDateKeyUtc(todayDateKey).getTime()) /
      millisecondsPerDay
  );
}
