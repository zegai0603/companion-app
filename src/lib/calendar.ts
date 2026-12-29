import {
  addDays,
  addMinutes,
  dayDifference,
  minutesBetween,
  weekdayOf,
} from "../../functions/src/shared/calendar";
import type {
  CalendarEvent,
  EventOccurrence,
} from "../../functions/src/shared/calendar";

export * from "../../functions/src/shared/calendar";

export type SeriesScope = "one" | "following" | "all";

export interface EventChange {
  set: CalendarEvent[];
  remove: string[];
}

export const applyEventChange = (events: CalendarEvent[], { set, remove }: EventChange): CalendarEvent[] => [
  ...events.filter((event) => !remove.includes(event.id) && !set.some((next) => next.id === event.id)), ...set,
];

const shift = (wall: string, minutes: number): string =>
  wall.length === 10 ? addDays(wall, minutes / 1440) : addMinutes(wall, minutes);

const sameWeekdays = (first: CalendarEvent, second: CalendarEvent): boolean =>
  String([...(first.repeat?.weekdays ?? [])].sort()) ===
  String([...(second.repeat?.weekdays ?? [])].sort());

/**
 * Turns an edit (or a deletion, when `draft` is null) of one occurrence into
 * document changes. `draft` holds the occurrence as the user left it.
 */
export function planEventChange(
  original: CalendarEvent,
  day: string,
  draft: CalendarEvent | null,
  scope: SeriesScope
): EventChange {
  const firstDay = original.start.slice(0, 10);
  if (!original.repeat || scope === "all" || (scope === "following" && day === firstDay)) {
    if (!draft) return { set: [], remove: [original.id] };
    if (!original.repeat || day === firstDay) {
      return { set: [moveSeries(original, day, { ...draft, id: original.id })], remove: [] };
    }
    // The form shows a later occurrence; apply its move to the series start.
    const back = -dayDifference(firstDay, day) * 1440;
    return {
      set: [moveSeries(original, day, {
        ...draft,
        id: original.id,
        start: shift(draft.start, back),
        end: shift(draft.end, back),
      })],
      remove: [],
    };
  }

  if (scope === "one") {
    const exceptions = { ...original, exceptions: [...original.exceptions, day].sort() };
    return {
      set: draft
        ? [exceptions, { ...draft, id: crypto.randomUUID(), repeat: null, exceptions: [] }]
        : [exceptions],
      remove: [],
    };
  }

  const before: CalendarEvent = {
    ...original,
    repeat: { ...original.repeat, until: addDays(day, -1) },
    exceptions: original.exceptions.filter((exception) => exception < day),
  };
  return {
    set: draft ? [before, moveSeries(original, day, { ...draft, id: crypto.randomUUID() })] : [before],
    remove: [],
  };
}

/** Carries removed occurrences and weekdays along when a series changes day. */
function moveSeries(original: CalendarEvent, day: string, draft: CalendarEvent): CalendarEvent {
  if (!original.repeat || !draft.repeat) return { ...draft, exceptions: [] };
  const moved = original.repeat && weekdayDelta(original, day, draft);
  return {
    ...draft,
    repeat: {
      ...draft.repeat,
      weekdays: moved && sameWeekdays(original, draft)
        ? draft.repeat.weekdays.map((weekday) => (weekday + moved + 70) % 7)
        : draft.repeat.weekdays,
    },
    exceptions: original.exceptions
      .map((exception) => addDays(exception, moved))
      .filter((exception) => exception >= draft.start.slice(0, 10)),
  };
}

function weekdayDelta(original: CalendarEvent, day: string, draft: CalendarEvent): number {
  const delta = (weekdayOf(draft.start) - weekdayOf(day) + 7) % 7;
  // Moving Friday to Monday reads as three days back, not four forward.
  return original.repeat?.frequency === "weekly" ? (delta > 3 ? delta - 7 : delta)
    : dayDifference(original.start, draft.start);
}

/** Moves or resizes an occurrence, keeping everything else. */
export function moveOccurrence(
  occurrence: EventOccurrence, startMinutes: number, endMinutes: number
): CalendarEvent {
  const start = shift(occurrence.start, startMinutes);
  const end = shift(occurrence.end, endMinutes);
  const earliestEnd = occurrence.event.allDay ? start : addMinutes(start, 15);
  return { ...occurrence.event, start, end: end < earliestEnd ? earliestEnd : end };
}

export interface PlacedOccurrence {
  occurrence: EventOccurrence;
  top: number;
  height: number;
  lane: number;
  lanes: number;
}

export const isTimedOnOneRow = (occurrence: EventOccurrence): boolean =>
  !occurrence.event.allDay && minutesBetween(occurrence.start, occurrence.end) < 1440;

/** Lays out a day's timed events in minutes, side by side where they overlap. */
export function placeDayEvents(occurrences: EventOccurrence[], day: string): PlacedOccurrence[] {
  const midnight = `${day}T00:00`;
  const items = occurrences.filter(isTimedOnOneRow).map((occurrence) => {
    const top = Math.max(0, minutesBetween(midnight, occurrence.start));
    const bottom = Math.min(1440, minutesBetween(midnight, occurrence.end));
    return { occurrence, top, height: Math.max(20, bottom - top), lane: 0, lanes: 1 };
  }).filter((item) => item.top < 1440 && item.occurrence.lastDay >= day &&
    item.occurrence.start.slice(0, 10) <= day).sort((a, b) => a.top - b.top || b.height - a.height);

  let group: PlacedOccurrence[] = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...group.map((item) => item.lane + 1));
    group.forEach((item) => { item.lanes = lanes; });
    group = [];
  };
  for (const item of items) {
    if (item.top >= groupEnd) { close(); groupEnd = -1; }
    const taken = new Set(group.filter((other) => other.top + other.height > item.top).map((other) => other.lane));
    while (taken.has(item.lane)) item.lane += 1;
    group.push(item);
    groupEnd = Math.max(groupEnd, item.top + item.height);
  }
  close();
  return items;
}

export const monthStart = (day: string): string => `${day.slice(0, 8)}01`;

export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return addDays(target.toISOString().slice(0, 10), Math.min(date, last) - 1);
}

/** Monday-first, matching how weekly repeats are counted. */
export const weekStart = (day: string): string => addDays(day, -((weekdayOf(day) + 6) % 7));

export const daysFrom = (day: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => addDays(day, index));

/** Formats a day key without letting the device time zone move it. */
export const formatDay = (
  day: string, language: string, options: Intl.DateTimeFormatOptions
): string => new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" })
  .format(new Date(`${day}T00:00Z`));

export const occurrenceKey = (occurrence: EventOccurrence): string => `${occurrence.event.id}:${occurrence.day}`;

/** The hours an occurrence covers on one day, for lists. */
export function occurrenceTimeLabel({ event, start, end, lastDay }: EventOccurrence, day: string): string {
  const startsToday = start.slice(0, 10) === day;
  if (event.allDay || (!startsToday && lastDay > day)) return "All day";
  if (!startsToday) return `Until ${end.slice(11)}`;
  return end === start ? start.slice(11) : `${start.slice(11)}–${end.slice(11)}`;
}
