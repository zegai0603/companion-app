import { expect, test } from "@playwright/test";
import { emulator, openDashboard, readDocument } from "./emulator/dashboard.js";
import { openWorkspace } from "./workspaces.js";

test.skip(!emulator, "Run with npm run test:emulator; never use production data.");

const addDailyRule = (page, uid, lastAdded = null) =>
  page.evaluate(([id, last]) => {
    const { db, doc, setDoc, Timestamp } = window.testFirestore;
    void setDoc(doc(db, `users/${id}/recurringTransactions/rent`), {
      description: "Rent", amount: 5, type: "Expense", category: "Bills", frequency: "daily",
      lastAdded: last && Timestamp.fromDate(new Date(last)),
    });
  }, [uid, lastAdded]);

const postedDays = async (page, uid, month) =>
  ((await readDocument(page, uid, `transactions/${month}`))?.fields.entries.arrayValue.values ?? [])
    .map((entry) => new Date(entry.mapValue.fields.date.timestampValue).getDate());

const postedCount = async (page, uid) => {
  const now = new Date();
  return (await postedDays(page, uid, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`)).length;
};

test("a due rule posts once when several devices are open", async ({ page, browser }) => {
  const uid = `several-${Date.now()}`;
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  try {
    await openDashboard(page, uid);
    for (const context of contexts) await openDashboard(await context.newPage(), uid);
    await addDailyRule(page, uid);
    await expect.poll(() => postedCount(page, uid)).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    expect(await postedCount(page, uid)).toBe(1);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("a rule added offline posts once after reconnecting", async ({ page }) => {
  const uid = `offline-${Date.now()}`;
  await openDashboard(page, uid);
  await page.evaluate(() => window.testFirestore.disableNetwork(window.testFirestore.db));
  await addDailyRule(page, uid);
  await page.waitForTimeout(1500);
  expect(await postedCount(page, uid)).toBe(0);
  await page.evaluate(() => window.testFirestore.enableNetwork(window.testFirestore.db));
  await expect.poll(() => postedCount(page, uid), { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(3000);
  expect(await postedCount(page, uid)).toBe(1);
});

test("days the app was closed are posted, across a month end, once", async ({ page }) => {
  const uid = `missed-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2027-02-02T09:00:00"));
  await openDashboard(page, uid);
  await addDailyRule(page, uid, "2027-01-30T00:00:00");
  await expect(page.getByText("Missed recurring entries added: 2")).toBeVisible();
  await expect.poll(() => postedDays(page, uid, "2027-02")).toEqual([1, 2]);
  expect(await postedDays(page, uid, "2027-01")).toEqual([31]);
  await page.reload();
  await page.waitForTimeout(3000);
  expect(await postedDays(page, uid, "2027-02")).toEqual([1, 2]);
});

test("a new rule remembers where it starts, and the open app posts after midnight", async ({ page }) => {
  const uid = `midnight-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2027-01-31T09:00:00"));
  await openDashboard(page, uid);
  await page.evaluate((id) => {
    const { db, doc, setDoc } = window.testFirestore;
    void setDoc(doc(db, `users/${id}/recurringTransactions/rent`), {
      description: "Rent", amount: 5, type: "Expense", category: "Bills", frequency: "monthly", dayOfMonth: 1, lastAdded: null,
    });
  }, uid);
  const lastAdded = async () => (await readDocument(page, uid, "recurringTransactions/rent"))?.fields.lastAdded.timestampValue;
  await expect.poll(async () => new Date(await lastAdded() ?? 0).getDate()).toBe(30);
  expect(await postedDays(page, uid, "2027-02")).toEqual([]);

  await page.clock.setSystemTime(new Date("2027-02-01T00:01:00"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => postedDays(page, uid, "2027-02")).toEqual([1]);
});

test("moving a rule to an earlier day does not post the past", async ({ page }) => {
  const uid = `moved-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2027-01-20T09:00:00"));
  await openDashboard(page, uid);
  await page.evaluate((id) => {
    const { db, doc, setDoc, Timestamp } = window.testFirestore;
    void setDoc(doc(db, `users/${id}/recurringTransactions/rent`), {
      description: "Rent", amount: 5, type: "Expense", category: "Bills", frequency: "monthly", dayOfMonth: 25,
      lastAdded: Timestamp.fromDate(new Date("2026-12-25T00:00:00")),
    });
  }, uid);
  await openWorkspace(page, "Money");
  await page.getByRole("tab", { name: "Recurring" }).click();
  await page.getByText("Rent", { exact: true }).click();
  await page.getByRole("radio", { name: "Weekly" }).click();
  await page.getByRole("radio", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Every Monday")).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await postedDays(page, uid, "2027-01")).toEqual([]);
});

for (const timezoneId of ["Europe/London", "America/Los_Angeles"]) {
  test(`an entry posted at home is not posted again in ${timezoneId}`, async ({ browser }) => {
    const uid = `travel-${timezoneId.replace("/", "-")}-${Date.now()}`;
    const context = await browser.newContext({ timezoneId });
    try {
      const page = await context.newPage();
      await page.clock.setSystemTime(new Date("2027-01-15T12:00:00Z"));
      await openDashboard(page, uid);
      await page.evaluate((id) => {
        const { db, doc, setDoc, Timestamp } = window.testFirestore;
        void setDoc(doc(db, `users/${id}/recurringTransactions/rent`), {
          description: "Rent", amount: 5, type: "Expense", category: "Bills", frequency: "monthly", dayOfMonth: 1,
          lastAdded: Timestamp.fromDate(new Date("2027-01-01T00:00:00+08:00")),
        });
      }, uid);
      await page.waitForTimeout(3000);
      expect(await readDocument(page, uid, "transactions/2027-01")).toBeNull();
    } finally {
      await context.close();
    }
  });
}
