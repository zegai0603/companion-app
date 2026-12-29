import { expect, test } from "@playwright/test";
import { emulator, openDashboard, readDocument } from "./emulator/dashboard.js";
import { openWorkspace } from "./workspaces.js";

test.skip(!emulator, "Run with npm run test:emulator; never use production data.");

const TODAY = "2027-01-15";
const task = (patch) => ({
  title: "Send report", status: "incomplete", groupId: null, note: "", dueDate: TODAY, repeatRule: null,
  todayDateKey: null, todayOrder: null, backlogOrder: 0, completedAt: null, nextRecurringDueDate: null, ...patch,
});
const save = (page, uid, id, data) =>
  page.evaluate(([path, value]) => {
    const { db, doc, setDoc } = window.testFirestore;
    return setDoc(doc(db, path), value);
  }, [`users/${uid}/tasks/${id}`, data]);
const field = async (page, uid, id, name) => {
  const value = (await readDocument(page, uid, `tasks/${id}`))?.fields[name];
  return value?.stringValue ?? null;
};
const focus = (page) => page.getByRole("region", { name: /^Focus/ });

test("a task due today joins Today at midnight, without opening Tasks", async ({ page }) => {
  const uid = `due-midnight-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2027-01-11T23:58:00"));
  await openDashboard(page, uid);
  await save(page, uid, "report", task());
  await save(page, uid, "later", task({ title: "Far away", dueDate: "2027-03-01" }));
  await page.waitForTimeout(1000);
  await expect(focus(page).getByText("Send report")).toHaveCount(0);

  await page.clock.setSystemTime(new Date(`${TODAY}T00:01:00`));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(focus(page).getByText("Send report")).toBeVisible();
  await expect(focus(page).getByText("Far away")).toHaveCount(0);
  await expect.poll(() => field(page, uid, "report", "todayDateKey")).toBe(TODAY);
});

test("a repeating task completed earlier is back in Today on its next due day", async ({ page }) => {
  const uid = `due-repeat-${Date.now()}`;
  await page.clock.setSystemTime(new Date(`${TODAY}T09:00:00`));
  await openDashboard(page, uid);
  await save(page, uid, "report", task({
    status: "completed", dueDate: "2027-01-08", nextRecurringDueDate: TODAY, repeatRule: { frequency: "weekly" },
  }));
  await expect(focus(page).getByText("Send report")).toBeVisible();
  await expect.poll(() => field(page, uid, "report", "dueDate")).toBe(TODAY);
});

test("an app waking with yesterday's list keeps what was added to Today since", async ({ page, request }) => {
  const uid = `due-stale-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2027-01-14T21:00:00"));
  await openDashboard(page, uid);
  await openWorkspace(page, "Tasks");
  await save(page, uid, "report", task({ todayDateKey: "2027-01-14", todayOrder: 0 }));
  await save(page, uid, "manual", task({ title: "Water plants", dueDate: null, todayDateKey: "2027-01-14", todayOrder: 1 }));
  await page.waitForTimeout(1000);
  // The phone sleeps; meanwhile the morning job and another device put both in the new day.
  await page.evaluate(() => window.testFirestore.disableNetwork(window.testFirestore.db));
  for (const id of ["report", "manual"]) {
    const response = await request.patch(
      `http://${emulator}/v1/projects/demo-sophos/databases/(default)/documents/users/${uid}/tasks/${id}` +
      "?updateMask.fieldPaths=todayDateKey&updateMask.fieldPaths=autoTodayPromotedForDate",
      { data: { fields: { todayDateKey: { stringValue: TODAY }, autoTodayPromotedForDate: { stringValue: TODAY } } } }
    );
    expect(response.ok()).toBe(true);
  }
  await page.clock.setSystemTime(new Date(`${TODAY}T09:00:00`));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.testFirestore.enableNetwork(window.testFirestore.db));
  await page.waitForTimeout(3000);
  expect(await field(page, uid, "report", "todayDateKey")).toBe(TODAY);
  expect(await field(page, uid, "manual", "todayDateKey")).toBe(TODAY);
});

test("a due task taken out of Today stays out for the day", async ({ page }) => {
  const uid = `due-removed-${Date.now()}`;
  await page.clock.setSystemTime(new Date(`${TODAY}T09:00:00`));
  await openDashboard(page, uid);
  await openWorkspace(page, "Tasks");
  await save(page, uid, "report", task({ todayDateKey: TODAY, todayOrder: 0 }));
  await page.getByRole("button", { name: "More actions for “Send report”" }).click();
  await page.getByRole("menuitem", { name: "Remove from Today" }).click();
  await expect(page.getByText("Moved out of Today")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await field(page, uid, "report", "todayDateKey")).toBeNull();
});
