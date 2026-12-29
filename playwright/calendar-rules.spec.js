import { expect, test } from "@playwright/test";

// The calendar rules live in functions/src/shared, which Node cannot import from here
// (that folder is CommonJS), so they run in the page through Vite instead.
const inPage = async (page, body, arg) => {
  await page.goto("/preview/dashboard-empty");
  return page.evaluate(async ({ body, arg }) => {
    const calendar = await import("/src/lib/calendar.ts");
    const { parseIcs } = await import("/src/lib/ics.ts");
    const series = (patch = {}) => ({
      id: "gym", title: "Gym", note: "", location: "", start: "2026-12-15T18:00", end: "2026-12-15T19:00",
      allDay: false, color: "blue", exceptions: [], reminderMinutes: null,
      repeat: { frequency: "weekly", interval: 1, weekdays: [2, 4], nth: null, until: null }, ...patch,
    });
    const starts = (events, from = "2026-12-14", to = "2026-12-31") => calendar.expandEvents(events, from, to).map((item) => item.start);
    const occurrence = (event, day) => calendar.expandEvents([event], day, day)[0];
    return new Function(`return (${body});`)()({ calendar, parseIcs, series, starts, occurrence }, arg);
  }, { body: body.toString(), arg });
};

test("editing one occurrence leaves the rest of the series alone", async ({ page }) => {
  const result = await inPage(page, ({ calendar: { moveOccurrence, planEventChange }, series, starts, occurrence }) => {
    const event = series();
    const draft = moveOccurrence(occurrence(event, "2026-12-17"), 1440 + 60, 1440 + 60);
    const { set, remove } = planEventChange(event, "2026-12-17", draft, "one");
    return {
      remove,
      edited: starts(set, "2026-12-14", "2026-12-23"),
      deleted: starts(planEventChange(event, "2026-12-17", null, "one").set, "2026-12-14", "2026-12-23"),
    };
  });
  expect(result.remove).toEqual([]);
  expect(result.edited).toEqual(["2026-12-15T18:00", "2026-12-18T19:00", "2026-12-22T18:00"]);
  expect(result.deleted).toEqual(["2026-12-15T18:00", "2026-12-22T18:00"]);
});

test("editing this and following splits the series", async ({ page }) => {
  const result = await inPage(page, ({ calendar: { moveOccurrence, planEventChange }, series, starts, occurrence }) => {
    const event = series({ exceptions: ["2026-12-17", "2026-12-24"] });
    const draft = moveOccurrence(occurrence(event, "2026-12-22"), 60, 60);
    return {
      edited: starts(planEventChange(event, "2026-12-22", draft, "following").set),
      deleted: starts(planEventChange(event, "2026-12-22", null, "following").set),
    };
  });
  expect(result.edited).toEqual(["2026-12-15T18:00", "2026-12-22T19:00", "2026-12-29T19:00", "2026-12-31T19:00"]);
  expect(result.deleted).toEqual(["2026-12-15T18:00"]);
});

test("moving a whole series carries its weekdays and removed days", async ({ page }) => {
  const result = await inPage(page, ({ calendar: { moveOccurrence, planEventChange }, series, starts, occurrence }) => {
    const event = series({ exceptions: ["2026-12-24"] });
    const draft = moveOccurrence(occurrence(event, "2026-12-22"), 1440, 1440);
    const { set } = planEventChange(event, "2026-12-22", draft, "all");
    return { count: set.length, id: set[0].id, starts: starts(set), deleted: planEventChange(event, "2026-12-22", null, "all") };
  });
  expect(result.count).toBe(1);
  expect(result.id).toBe("gym");
  expect(result.starts).toEqual(["2026-12-16T18:00", "2026-12-18T18:00", "2026-12-23T18:00", "2026-12-30T18:00"]);
  expect(result.deleted).toEqual({ set: [], remove: ["gym"] });
});

test("overlapping events share the width and resizing keeps a minimum length", async ({ page }) => {
  const result = await inPage(page, ({ calendar: { expandEvents, moveOccurrence, placeDayEvents }, series }) => {
    const at = (id, start, end) => series({ id, repeat: null, start: `2026-12-15T${start}`, end: `2026-12-15T${end}` });
    const day = expandEvents([at("a", "09:00", "11:00"), at("b", "09:30", "10:00"), at("c", "10:00", "10:30"), at("d", "11:00", "12:00")], "2026-12-15", "2026-12-15");
    return {
      lanes: placeDayEvents(day, "2026-12-15").map(({ occurrence: { event }, lane, lanes }) => [event.id, lane, lanes]),
      shortest: moveOccurrence(day[0], 0, -600).end,
    };
  });
  expect(result.lanes).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
  expect(result.shortest).toBe("2026-12-15T09:15");
});

test("a Google Calendar export keeps zones, rules, removed days, and overrides", async ({ page }) => {
  const result = await inPage(page, ({ parseIcs, starts }) => {
    const { events, simplified, skipped } = parseIcs([
      "BEGIN:VCALENDAR", "VERSION:2.0",
      "BEGIN:VEVENT", "UID:standup@google.com", "SUMMARY:Stand-up\\, daily", "DTSTART;TZID=Asia/Kuala_Lumpur:20261215T093000",
      "DTEND;TZID=Asia/Kuala_Lumpur:20261215T100000", "RRULE:FREQ=WEEKLY;WKST=SU;COUNT=4;BYDAY=TU,TH", "EXDATE;TZID=Asia/Kuala_Lumpur:20261217T093000",
      "DESCRIPTION:Line one\\nline", "  two", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER:-P0DT0H10M0S", "END:VALARM", "END:VEVENT",
      "BEGIN:VEVENT", "UID:standup@google.com", "RECURRENCE-ID;TZID=Asia/Kuala_Lumpur:20261222T093000", "SUMMARY:Stand-up moved",
      "DTSTART:20261222T060000Z", "DTEND:20261222T063000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:trip", "SUMMARY:Trip", "DESCRIPTION:C:\\\\new", "DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261227", "END:VEVENT",
      "BEGIN:VEVENT", "UID:ny", "SUMMARY:New York call", "DTSTART;TZID=America/New_York:20261214T200000", "DURATION:PT1H", "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261222T010000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:odd", "SUMMARY:Odd", "DTSTART;VALUE=DATE:20261215", "RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15", "END:VEVENT",
      "BEGIN:VEVENT", "UID:gone", "SUMMARY:Gone", "STATUS:CANCELLED", "DTSTART;VALUE=DATE:20261215", "END:VEVENT",
      "BEGIN:VEVENT", "UID:broken", "SUMMARY:Broken", "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n"));
    const named = (title) => events.filter((event) => event.title.startsWith(title));
    let htmlError = null;
    try { parseIcs("<html>"); } catch (error) { htmlError = error.message; }
    return {
      counts: { simplified, skipped, count: events.length },
      standup: named("Stand-up,")[0], standupStarts: starts(named("Stand-up")), trip: named("Trip")[0], newYork: starts(named("New York")), htmlError,
    };
  });
  expect(result.counts).toEqual({ simplified: 1, skipped: 1, count: 5 });
  expect(result.standup).toMatchObject({ title: "Stand-up, daily", note: "Line one\nline two", reminderMinutes: 10 });
  expect(result.standupStarts).toEqual(["2026-12-15T09:30", "2026-12-22T14:00", "2026-12-24T09:30"]);
  expect(result.trip).toMatchObject({ start: "2026-12-24", end: "2026-12-26", allDay: true, note: "C:\\new" });
  // Monday evening in New York is Tuesday morning in Kuala Lumpur.
  expect(result.newYork).toEqual(["2026-12-15T09:00", "2026-12-22T09:00"]);
  expect(result.htmlError).toContain("calendar file");
});
