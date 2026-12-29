import { Buffer } from "node:buffer";
import { deflateRawSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { nav, openWorkspace } from "./workspaces.js";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] });

const localDay = (offset = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};
const blank = {
  entity: null, target: null, targetDate: null, title: null, amount: null, transactionType: null, category: null, date: null, time: null, endDate: null, endTime: null,
  note: null, location: null, repeat: null, repeatInterval: 1, repeatWeekdays: [], repeatUntil: null, reminderMinutes: null, addToToday: false,
  durationMinutes: null, question: null,
};
const question = (patch) => ({ ...blank, kind: "question", question: {
  subject: "transactions", measure: "total", groupBy: "none", from: null, to: null, transactionType: null, category: null, completed: null, keywords: [], ...patch,
} });

// Stands in for the Cloud Function, so no request reaches Gemini.
async function mockAssistant(page, respond) {
  const requests = [];
  await page.route("**/assistant", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const { data } = route.request().postDataJSON();
    requests.push(data);
    const result = respond(data);
    return route.fulfill({ status: result.status ?? 200, headers, json: result.error ? result : { result } });
  });
  return requests;
}
// The centre of the phone dock, or the top of the desktop rail.
const openAssistant = async (page) => {
  await nav(page).getByRole("button", { name: "New entry", exact: true }).click();
  await page.getByRole("menuitem", { name: "Voice assistant" }).click();
};
const ask = async (page, text) => {
  if (!await page.getByRole("dialog").count()) await openAssistant(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByRole("textbox", { name: "Type a request" }).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
};
const openCalendar = async (page, view) => {
  await openWorkspace(page, "Calendar");
  if (view) await page.getByRole("radio", { name: view, exact: true }).click();
};
const rows = (page) => page.getByRole("main").getByRole("listitem");
const agendaDays = (page) => page.getByRole("main").getByRole("region");
const expectFits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("several spoken changes are reviewed, corrected, and saved together", async ({ page }) => {
  await mockAssistant(page, () => ({ transcript: "Kopi 4, rent friday, dinner tomorrow", actions: [
    { ...blank, kind: "transaction_add", title: "Kopi", amount: 4, transactionType: "Expense", category: "Food", date: localDay() },
    { ...blank, kind: "task_add", title: "Pay rent", date: localDay(2), time: "18:00", addToToday: true },
    { ...blank, kind: "event_add", title: "Dinner with Mei", date: localDay(), time: "19:00" },
  ] }));
  await page.goto("/preview/dashboard");
  await ask(page, "anything");
  const expense = page.getByRole("region", { name: "Add transaction" });
  await expect(expense).toContainText("Food·Today");
  await expect(expense).toContainText("$4.00");
  // Complete items stay one line until they are tapped.
  await expect(expense.getByLabel("Amount")).toHaveCount(0);
  await expense.getByRole("button", { name: /Kopi/ }).click();
  await expect(expense.getByLabel("Amount")).toHaveValue("4");
  await expense.getByLabel("Amount").fill("4.50");
  const event = page.getByRole("region", { name: "Add event" });
  await event.getByRole("button", { name: /Dinner/ }).click();
  await expect(event.getByLabel("End time")).toHaveValue("20:00");
  await event.getByLabel("Time", { exact: true }).fill("19:30");
  await expect(event.getByLabel("End time")).toHaveValue("20:30");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  // Nothing is left to do, so the sheet closes itself.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Kopi")).toBeVisible();
  await expect(page.getByText("$4.50").first()).toBeVisible();
  await expect(page.getByText("Pay rent")).toBeVisible();
  await expect(page.getByRole("button", { name: /Dinner with Mei/ })).toContainText("19:30–20:30");
});

test("existing records are matched in the app and nothing changes before confirmation", async ({ page }) => {
  const requests = await mockAssistant(page, () => ({ transcript: "cancel the dentist", actions: [
    { ...blank, kind: "delete", entity: "event", target: "dentist appointment" },
    { ...blank, kind: "delete", entity: "event", target: "team standup" },
    { ...blank, kind: "task_complete", target: "zzzz" },
  ] }));
  await page.goto("/preview/dashboard");
  await ask(page, "cancel the dentist");
  expect(requests).toEqual([{ text: "cancel the dentist" }]);
  const cards = page.getByRole("region", { name: "Delete event", exact: true });
  await expect(cards.first()).toContainText("Dentist");
  await expect(cards.nth(1)).toContainText("This event");
  await expect(page.getByText(/^No match found/)).toBeVisible();
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose which one you mean." })).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Team stand-up")).toHaveCount(0);
  await openCalendar(page, "Agenda");
  await expect(page.getByText("Dentist")).toHaveCount(0);
  await expect(page.getByText("Team stand-up").first()).toBeVisible();
});

test("one request can change a series twice, on the days that were named", async ({ page }) => {
  const cancel = (offset) => ({ ...blank, kind: "delete", entity: "event", target: "team standup", targetDate: localDay(offset) });
  await mockAssistant(page, () => ({ transcript: "cancel two stand-ups", actions: [
    cancel(1), cancel(3), { ...blank, kind: "event_update", target: "dentist", title: "Dentist check" }, { ...blank, kind: "event_update", target: "dentist", location: "New clinic" },
  ] }));
  await page.goto("/preview/dashboard");
  await ask(page, "anything");
  await page.getByRole("button", { name: "Save all" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await openCalendar(page, "Agenda");
  // The first five days hold three stand-ups: today, the day after tomorrow, and day four.
  await expect(agendaDays(page).nth(0)).toContainText("Team stand-up");
  await expect(agendaDays(page).nth(1)).not.toContainText("Team stand-up");
  await expect(agendaDays(page).nth(2)).toContainText("Team stand-up");
  await expect(agendaDays(page).nth(3)).not.toContainText("Team stand-up");
  await expect(agendaDays(page).nth(4)).toContainText("Team stand-up");
  await expect(rows(page).filter({ hasText: "Dentist check" })).toContainText("New clinic");
});

test("a request the app cannot do is refused, not answered with a look-alike", async ({ page }) => {
  await mockAssistant(page, () => ({ transcript: "forecast next month's spending", unsupported: ["forecast next month's spending"], actions: [] }));
  await page.goto("/preview/dashboard");
  await ask(page, "forecast next month's spending");
  const notice = page.getByRole("dialog").getByRole("status").filter({ hasText: "Can't do this yet" });
  await expect(notice).toContainText("“forecast next month's spending”");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("dialog").locator("section")).toHaveCount(0);
});

test("questions are answered from local records", async ({ page }) => {
  await mockAssistant(page, () => ({ transcript: "how much on food", actions: [question({ category: "Food", keywords: ["food", "makan"] })] }));
  await page.goto("/preview/dashboard");
  await ask(page, "how much on food");
  const answer = page.getByRole("dialog").locator("section").first();
  await expect(answer.locator("strong")).toHaveText("$80.40");
  await expect(answer.getByRole("listitem")).toHaveCount(2);

  const answers = await page.evaluate(async () => {
    const { answerQuestion, similarity } = await import("/src/lib/assistant.ts");
    const at = (iso) => ({ seconds: new Date(iso).getTime() / 1000, toDate: () => new Date(iso) });
    const entry = (id, description, amount, category, iso, type = "Expense") => ({ id, description, amount, category, type, date: at(iso) });
    const data = {
      todayDateKey: "2026-12-15", events: [{ id: "g", title: "Gym", note: "", location: "", start: "2026-12-01T18:00", end: "2026-12-01T19:30", allDay: false, color: "blue", exceptions: [], reminderMinutes: null,
        repeat: { frequency: "weekly", interval: 1, weekdays: [], nth: null, until: null } }],
      ledger: [entry(1, "Kopi", 4, "Food", "2026-12-02T00:00"), entry(2, "Starbucks", 16, "Food", "2026-11-30T00:00"), entry(3, "Rent", 900, "Bills", "2026-12-01T00:00"), entry(4, "Salary", 3000, "Salary", "2026-12-01T00:00", "Income")],
      tasks: [{ id: "a", title: "Undated", status: "incomplete", note: "" }, { id: "b", title: "Tax", status: "incomplete", note: "", dueDate: "2026-12-16", dueTime: "09:00" }, { id: "c", title: "Plan", status: "incomplete", note: "", planNodeType: "plan" }],
      budgets: [{ category: "Food", amount: 100 }, { category: "Bills", amount: 1000 }, { category: "Retirement", amount: 500 }],
    };
    const base = { subject: "transactions", measure: "total", groupBy: "none", from: null, to: null, transactionType: null, category: null, completed: null, keywords: [] };
    const run = (patch) => { const { headline, rows } = answerQuestion({ ...base, ...patch }, data); return [headline, rows.map((row) => `${row.label}:${row.value}`)]; };
    return {
      spending: run({})[0],
      coffee: run({ category: "Food", keywords: ["kopi", "starbucks"], from: "2026-12-01", to: "2026-12-31" }),
      byMonth: run({ groupBy: "month", keywords: ["kopi", "starbucks"] }),
      monthlyAverage: run({ groupBy: "month", measure: "average" })[0],
      largest: run({ measure: "largest" })[1][0],
      budget: run({ subject: "budget" }),
      tasks: run({ subject: "tasks", measure: "list" }),
      tasksDue: run({ subject: "tasks", measure: "count", from: "2026-12-15", to: "2026-12-20" })[0],
      events: run({ subject: "events", measure: "list", to: "2026-12-31" })[0],
      gym: run({ subject: "events", from: "2026-12-01", to: "2026-12-31" })[0],
      none: run({ keywords: ["yacht"] })[0],
      similar: [similarity("the rent", "Pay rent"), similarity("denist", "Dentist"), similarity("交房租", "房租"), similarity("gym", "Dentist")],
    };
  });
  expect(answers).toMatchObject({
    spending: "$920.00", coffee: ["$4.00", ["Kopi:$4.00"]], byMonth: ["$20.00", ["2026-11:$16.00", "2026-12:$4.00"]], monthlyAverage: "$460.00", largest: "Rent:$900.00",
    budget: ["$196.00", ["Food:$96.00", "Bills:$100.00"]], tasks: ["2", ["Tax:", "Undated:"]], tasksDue: "1", events: "3", gym: "7h 30m", none: "Nothing matches.",
  });
  expect(Math.min(...answers.similar.slice(0, 3))).toBeGreaterThan(0.5);
  expect(answers.similar[3]).toBeLessThan(0.3);
});

test.describe("recording", () => {
  test("sends a short clip and releases the microphone", async ({ page }) => {
    const requests = await mockAssistant(page, () => ({ transcript: "Hello", actions: [] }));
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (options) => { window.testStream = await original(options); return window.testStream; };
    });
    await page.goto("/preview/dashboard");
    // One tap opens the assistant and starts listening.
    await openAssistant(page);
    await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Stop recording" }).click();
    await expect(page.getByText("I could not find anything to do in that.")).toBeVisible();
    expect(requests[0].mimeType).toBe("audio/webm");
    expect(requests[0].audio).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(await page.evaluate(() => window.testStream.getTracks().every((track) => track.readyState === "ended"))).toBe(true);
    await page.getByRole("button", { name: "Start recording" }).click();
    await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => window.testStream.getTracks().every((track) => track.readyState === "ended"))).toBe(true);
    expect(requests).toHaveLength(1);
  });

  test("a closed sheet sends nothing and a failed start frees the microphone", async ({ page }) => {
    const requests = await mockAssistant(page, () => ({ transcript: "Hello", actions: [] }));
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (options) => { window.testStream = await original(options); return window.testStream; };
      // Slow encoding leaves time to close the sheet after stopping.
      const read = FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL = function (blob) { setTimeout(() => read.call(this, blob), 400); };
    });
    await page.goto("/preview/dashboard");
    await openAssistant(page);
    await page.getByRole("button", { name: "Stop recording" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    expect(requests).toHaveLength(0);
    await page.evaluate(() => { MediaRecorder.prototype.start = () => { throw new Error("unsupported"); }; });
    await openAssistant(page);
    await expect(page.getByRole("textbox", { name: "Type a request" })).toBeVisible();
    expect(await page.evaluate(() => window.testStream.getTracks().every((track) => track.readyState === "ended"))).toBe(true);
  });
});

test("the free limit has its own message", async ({ page }) => {
  await mockAssistant(page, () => ({ status: 429, error: { status: "RESOURCE_EXHAUSTED", message: "limit" } }));
  await page.goto("/preview/dashboard");
  await ask(page, "hi");
  await expect(page.getByRole("alert")).toContainText("free AI limit");
  await expect(page.getByRole("textbox", { name: "Type a request" })).toHaveValue("hi");
});

test("events can be created, repeated, changed in part, searched, and deleted", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/preview/dashboard-empty");
  await openCalendar(page);
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByLabel("Title").fill("Yoga");
  await page.getByLabel("Start time").fill("07:00");
  await expect(page.getByLabel("End time")).toHaveValue("08:00");
  await page.getByLabel("Repeat", { exact: true }).click();
  await page.getByRole("option", { name: "Daily" }).click();
  await page.getByRole("button", { name: "Save event" }).click();
  await page.getByRole("radio", { name: "Agenda", exact: true }).click();
  const yoga = rows(page).filter({ hasText: "Yoga" });
  await expect(yoga).toHaveCount(60);

  await yoga.nth(1).click();
  await page.getByLabel("Title").fill("Yoga retreat");
  await page.getByRole("button", { name: "Save event" }).click();
  await page.getByRole("button", { name: "This event", exact: true }).click();
  await expect(page.getByText("Yoga retreat")).toHaveCount(1);
  await expect(yoga).toHaveCount(60);

  await yoga.nth(5).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "This and following events" }).click();
  await expect(yoga).toHaveCount(5);
  await page.getByRole("button", { name: "Calendar options" }).click();
  await page.getByRole("menuitem", { name: "Search events" }).click();
  await page.getByRole("searchbox", { name: "Search events" }).fill("retreat");
  await expect(rows(page)).toHaveCount(1);
});

test("dragging moves and resizes events by the quarter hour", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/preview/dashboard");
  await openCalendar(page, "Day");
  await page.getByRole("button", { name: "Next period", exact: true }).click();
  const event = page.getByRole("main").getByRole("button", { name: /Dentist/ });
  await event.scrollIntoViewIfNeeded();
  const drag = async (box, dy) => {
    await page.mouse.move(box.x + 60, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + dy / 2, { steps: 4 });
    await page.mouse.move(box.x + 60, box.y + dy, { steps: 4 });
    await page.mouse.up();
  };
  let box = await event.boundingBox();
  await drag({ x: box.x, y: box.y + 10 }, -48);
  await expect(event).toContainText("14:00");
  box = await event.boundingBox();
  await drag({ x: box.x, y: box.y + box.height - 3 }, 24);
  // The drag library ignores clicks for a moment after a drop.
  await page.waitForTimeout(100);
  await event.click();
  await expect(page.getByLabel("Start time")).toHaveValue("14:00");
  await expect(page.getByLabel("End time")).toHaveValue("15:30");
});

test("a Google export imports and re-imports without duplicates", async ({ page }) => {
  await page.goto("/preview/dashboard-empty");
  await openCalendar(page, "Agenda");
  const day = localDay(1).replaceAll("-", "");
  const file = { name: "me.ics", mimeType: "text/calendar", buffer: Buffer.from(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a/b@google.com\r\nSUMMARY:Flight\r\nDTSTART:${day}T010000Z\r\nDTEND:${day}T030000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`) };
  for (let round = 0; round < 2; round += 1) {
    await page.getByLabel("Calendar file").setInputFiles(file);
    await expect(page.getByText("1 events imported.")).toBeVisible();
    await expect(rows(page).filter({ hasText: "Flight" })).toHaveCount(1);
  }
  await expect(rows(page)).toContainText("09:00–11:00");
});

// A zip laid out like Google Calendar's export: one deflated .ics per calendar.
const zip = (files) => {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), title = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(title.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(title.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(head, title, data); centrals.push(central, title);
    offset += 30 + title.length + data.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
};

test("Google Calendar's export zip imports every calendar in its own colour", async ({ page }) => {
  await page.goto("/preview/dashboard-empty");
  await openCalendar(page, "Agenda");
  const day = localDay(1).replaceAll("-", "");
  const ics = (uid, title, hour) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${title}\r\nDTSTART:${day}T${hour}0000Z\r\nDTEND:${day}T${hour}3000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  const buffer = zip({ "me@gmail.com.ics": ics("a", "Lecture", "01"), "Exam schedule_x@group.calendar.google.com.ics": ics("b", "Exam", "03"), "notes.txt": "skip" });
  await page.getByLabel("Calendar file").setInputFiles({ name: "export.zip", mimeType: "application/zip", buffer });
  await expect(page.getByText("2 events imported.")).toBeVisible();
  const dot = async (title) => rows(page).filter({ hasText: title }).locator("[aria-hidden=true].rounded-full").first().getAttribute("class");
  expect(await dot("Lecture")).not.toEqual(await dot("Exam"));
});

test("a task reminder time sets its due date and shows in the calendar", async ({ page }) => {
  await page.goto("/preview/dashboard-empty");
  await openWorkspace(page, "Tasks");
  await page.getByRole("form", { name: "New task" }).getByPlaceholder("Add a task").fill("Call bank");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "More actions for “Call bank”" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const sheet = page.getByRole("dialog", { name: "Edit task" });
  await sheet.getByLabel("Reminder time").fill("23:58");
  await expect(sheet.getByRole("radio", { name: "Today" })).toHaveAttribute("aria-checked", "true");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await openCalendar(page, "Agenda");
  await expect(rows(page).filter({ hasText: "Call bank" })).toContainText("23:58");
});

for (const width of [320, 390, 768, 1440]) {
  for (const language of ["en", "zh-CN"]) {
    test(`calendar and assistant fit ${width}px in ${language}`, async ({ page }) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((value) => localStorage.setItem("sophos-language", value), language);
      await page.goto("/preview/dashboard");
      const zh = language === "zh-CN";
      const commandName = zh ? "新记录" : "New entry";
      const command = nav(page).getByRole("button", { name: commandName, exact: true });
      // Destinations are labelled by their text; the dock's add button only by aria-label.
      const destinations = nav(page).locator("button:not([aria-label])").filter({ hasNotText: commandName });
      if (width < 1024) {
        // The add button is centered in the dock and covers no destination.
        await expect(destinations).toHaveCount(4);
        const button = await command.boundingBox();
        expect(Math.abs(button.x + button.width / 2 - width / 2)).toBeLessThanOrEqual(1);
        for (const item of await destinations.all()) {
          const box = await item.boundingBox();
          expect(box.x + box.width <= button.x || box.x >= button.x + button.width).toBe(true);
        }
      }
      for (const item of await destinations.all()) {
        expect(await item.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        const box = await item.boundingBox();
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await openWorkspace(page, zh ? "日历" : "Calendar");
      for (const view of zh ? ["月", "周", "日", "日程"] : ["Month", "Week", "Day", "Agenda"]) {
        await page.getByRole("radio", { name: view, exact: true }).click();
        await expectFits(page);
      }
      await page.getByRole("button", { name: zh ? "新建日程" : "New event" }).click();
      await expectFits(page);
      await page.keyboard.press("Escape");
      await command.click();
      await expectFits(page);
      await page.getByRole("menuitem", { name: zh ? "语音助手" : "Voice assistant" }).click();
      await expect(page.getByRole("dialog")).toContainText(zh ? "提醒我星期五下午六点交房租" : "Remind me to pay rent");
      await expectFits(page);
      expect(errors).toEqual([]);
    });
  }
}
