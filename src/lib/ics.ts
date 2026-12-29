import {
  addDays, addMinutes, dayDifference, minutesBetween, occurrenceDays, validateEvent, wallTime, weekdayOf,
} from "./calendar";
import type { CalendarEvent, EventFrequency, EventRepeat } from "./calendar";

interface Property { params: Record<string, string>; value: string }
type Component = Map<string, Property[]>;

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const unescapeText = (value: string): string =>
  value.replace(/\\([\\;,nN])/g, (_, code: string) => code.toLowerCase() === "n" ? "\n" : code).trim();

function parseLine(line: string): [string, Property] | null {
  const match = line.match(/^([A-Za-z0-9-]+)((?:;[^=:;]+=(?:"[^"]*"|[^:;]*))*):(.*)$/);
  if (!match) return null;
  const params: Record<string, string> = {};
  for (const part of match[2].matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)) {
    params[part[1].toUpperCase()] = part[2].replace(/"/g, "");
  }
  return [match[1].toUpperCase(), { params, value: match[3] }];
}

/** Converts a wall time in another zone into an instant. */
function zonedInstant(wall: string, zone: string): number {
  const asUtc = Date.parse(`${wall}Z`);
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const offset = (instant: number): number => {
    const part = Object.fromEntries(format.formatToParts(instant).map((item) => [item.type, item.value]));
    return Date.parse(`${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}Z`) - instant;
  };
  const guess = asUtc - offset(asUtc);
  return asUtc - offset(guess);
}

/** Reads an iCalendar date as Kuala Lumpur time, or a day key for all-day. */
function parseDate(value: string, zone?: string): string | null {
  const match = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z?))?$/);
  if (!match) return null;
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  if (!match[4]) return day;
  const wall = `${day}T${match[4]}:${match[5]}`;
  if (match[6]) return wallTime(Date.parse(`${wall}Z`));
  if (!zone) return wall;
  try { return wallTime(zonedInstant(wall, zone)); }
  catch { return wall; } // Unknown zone names are read as local time.
}

function durationMinutes(value: string): number | null {
  const match = value.match(/^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/);
  if (!match) return null;
  const [weeks, days, hours, minutes] = match.slice(2).map((part) => Number(part ?? 0));
  return (match[1] === "-" ? -1 : 1) * (weeks * 10080 + days * 1440 + hours * 60 + minutes);
}

/** Returns undefined when the rule cannot be represented faithfully. */
function parseRule(value: string, start: string, dayShift: number): EventRepeat | undefined {
  const rule = Object.fromEntries(value.toUpperCase().split(";").map((part) => part.split("=")));
  if (["BYWEEKNO", "BYYEARDAY", "BYHOUR", "BYMINUTE", "BYSECOND"].some((key) => key in rule)) return undefined;
  let frequency = String(rule.FREQ).toLowerCase() as EventFrequency;
  if (!["daily", "weekly", "monthly", "yearly"].includes(frequency)) return undefined;
  const interval = Number(rule.INTERVAL ?? 1);
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) return undefined;

  const [, month, date] = start.slice(0, 10).split("-").map(Number);
  const byDay = rule.BYDAY ? String(rule.BYDAY).split(",") : [];
  let weekdays: number[] = [];
  let nth: number | null = null;
  if (frequency === "weekly" || (frequency === "daily" && byDay.length && interval === 1)) {
    weekdays = byDay.map((name) => (WEEKDAYS.indexOf(name) + dayShift + 7) % 7);
    if (byDay.some((name) => !WEEKDAYS.includes(name))) return undefined;
    frequency = "weekly";
  } else if (byDay.length) {
    const match = byDay.length === 1 && byDay[0].match(/^(-?\d)?([A-Z]{2})$/);
    nth = match ? Number(match[1] ?? rule.BYSETPOS ?? NaN) : NaN;
    if (!match || dayShift || ![1, 2, 3, 4, -1].includes(nth) ||
      WEEKDAYS.indexOf(match[2]) !== weekdayOf(start)) return undefined;
  } else if (rule.BYSETPOS) return undefined;
  if (rule.BYMONTHDAY && (frequency === "daily" || frequency === "weekly" || dayShift || Number(rule.BYMONTHDAY) !== date)) return undefined;
  if (rule.BYMONTH && (frequency !== "yearly" || Number(rule.BYMONTH) !== month)) return undefined;

  const repeat: EventRepeat = { frequency, interval, weekdays, nth, until: null };
  if (rule.UNTIL) {
    const until = parseDate(rule.UNTIL);
    if (!until) return undefined;
    const untilDay = until.slice(0, 10);
    // A limit earlier in the day than the event excludes that day.
    repeat.until = until.length > 10 && start.length > 10 && until.slice(11) < start.slice(11) ? addDays(untilDay, -1) : untilDay;
  } else if (rule.COUNT) {
    let left = Number(rule.COUNT);
    if (!(left > 0)) return undefined;
    for (const day of occurrenceDays({ start, repeat, exceptions: [] }, start.slice(0, 10))) {
      repeat.until = day;
      if (--left === 0) break;
    }
  }
  return repeat;
}

export interface IcsImport {
  events: CalendarEvent[];
  /** Events kept as a single occurrence because their rule is unsupported. */
  simplified: number;
  skipped: number;
}

/** Reads the calendar file that Google, Apple, and Outlook export. */
export function parseIcs(source: string, color = "blue"): IcsImport {
  if (!/BEGIN:VCALENDAR/i.test(source)) throw new Error("This is not a calendar file. Choose an .ics file.");
  const components: Component[] = [];
  let current: Component | null = null;
  let nested = 0;
  for (const line of source.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    const [name, property] = parsed;
    const kind = property.value.trim().toUpperCase();
    if (name === "BEGIN") {
      if (kind === "VEVENT") { current = new Map(); nested = 0; } else if (current) nested += 1;
    } else if (name === "END") {
      if (kind === "VEVENT" && current) { components.push(current); current = null; } else if (current) nested -= 1;
    } else if (current && (nested === 0 || name === "TRIGGER")) {
      current.set(name, [...(current.get(name) ?? []), property]);
    }
  }

  const events = new Map<string, CalendarEvent>();
  const overrides: Array<{ id: string; day: string }> = [];
  let simplified = 0;
  let skipped = 0;

  for (const component of components) {
    const first = (name: string): Property | undefined => component.get(name)?.[0];
    const startProperty = first("DTSTART");
    const uid = first("UID")?.value.trim() || `${startProperty?.value}-${first("SUMMARY")?.value}`;
    const id = `ics-${encodeURIComponent(uid).slice(0, 600)}`;
    const recurrence = first("RECURRENCE-ID");
    const recurrenceDay = recurrence && parseDate(recurrence.value, recurrence.params.TZID)?.slice(0, 10);
    if (recurrenceDay) overrides.push({ id, day: recurrenceDay });
    const start = startProperty && parseDate(startProperty.value, startProperty.params.TZID);
    if (first("STATUS")?.value.trim().toUpperCase() === "CANCELLED") continue;
    if (!startProperty || !start) { skipped += 1; continue; }

    const allDay = start.length === 10;
    const duration = durationMinutes(first("DURATION")?.value.trim() ?? "");
    const endProperty = first("DTEND");
    let end = endProperty ? parseDate(endProperty.value, endProperty.params.TZID) : null;
    if (allDay) {
      // iCalendar ends all-day events on the following day.
      end = end ? addDays(end.slice(0, 10), -1) : duration ? addDays(start, duration / 1440 - 1) : start;
      if (end < start) end = start;
    } else {
      end ??= addMinutes(start, duration ?? 0);
      if (end.length === 10) end = start;
    }

    const trigger = component.get("TRIGGER")?.map((item) => durationMinutes(item.value.trim()))
      .find((minutes) => minutes !== null && minutes <= 0);
    const event: CalendarEvent = {
      id: recurrenceDay ? `${id}-${recurrenceDay}` : id,
      title: unescapeText(first("SUMMARY")?.value ?? "").slice(0, 500) || "(No title)",
      note: unescapeText(first("DESCRIPTION")?.value ?? "").slice(0, 8000),
      location: unescapeText(first("LOCATION")?.value ?? "").slice(0, 1000),
      start, end, allDay, color, repeat: null, exceptions: [],
      // All-day alarms count back from midnight; ours count back from 09:00.
      reminderMinutes: trigger === undefined || trigger === null ? null : allDay ? 0 : -trigger,
    };
    const rule = !recurrenceDay && first("RRULE");
    if (rule) {
      const written = startProperty.value.slice(0, 8);
      const writtenDay = `${written.slice(0, 4)}-${written.slice(4, 6)}-${written.slice(6, 8)}`;
      const repeat = parseRule(rule.value.trim(), start, dayDifference(writtenDay, start));
      if (repeat) event.repeat = repeat; else simplified += 1;
      event.exceptions = (component.get("EXDATE") ?? []).flatMap((property) => property.value.split(",")
        .map((value) => parseDate(value, property.params.TZID)?.slice(0, 10)).filter((day): day is string => Boolean(day)));
    } else if (component.has("RDATE")) simplified += 1;
    if (validateEvent(event) || (!allDay && minutesBetween(start, end) > 366 * 1440)) { skipped += 1; continue; }
    events.set(event.id, event);
  }

  for (const { id, day } of overrides) {
    const series = events.get(id);
    if (series && !series.exceptions.includes(day)) series.exceptions.push(day);
  }
  return { events: [...events.values()], simplified, skipped };
}

/**
 * The .ics texts in a chosen file: itself, or each one in a zip such as
 * Google Calendar's export (one file per calendar).
 */
export async function calendarTexts(file: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  if (bytes.length < 22 || view.getUint32(0, true) !== 0x04034b50) return [new TextDecoder().decode(bytes)];
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("This is not a calendar file. Choose an .ics file.");
  const texts: string[] = [];
  for (let entry = view.getUint32(end + 16, true), left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    const method = view.getUint16(entry + 10, true);
    const size = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(entry + 46, entry + 46 + nameLength));
    const local = view.getUint32(entry + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entry += 46 + nameLength + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
    if (!/\.ics$/i.test(name) || (method !== 0 && method !== 8)) continue;
    const data = new Blob([bytes.subarray(start, start + size)]);
    texts.push(method === 0 ? await data.text()
      : await new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text());
  }
  if (!texts.length) throw new Error("This is not a calendar file. Choose an .ics file.");
  return texts;
}
