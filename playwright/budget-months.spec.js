import { expect, test } from "@playwright/test";
import { emulator, openDashboard, readDocument } from "./emulator/dashboard.js";
import { openWorkspace } from "./workspaces.js";

test.skip(!emulator, "Run with npm run test:emulator; never use production data.");

const setBudget = (page, uid, month, category, amount) =>
  page.evaluate(([path, data]) => {
    const { db, doc, setDoc } = window.testFirestore;
    return setDoc(doc(db, path), data);
  }, [`users/${uid}/budgets/${month}_${category.toLowerCase()}`, { month, category, amount }]);

test("on the 31st a month without a budget still borrows last month's", async ({ page }) => {
  const uid = `borrow-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2026-12-31T09:00:00"));
  await openDashboard(page, uid);
  await setBudget(page, uid, "2026-11", "Food", 400);
  await page.reload();
  await openWorkspace(page, "Money");
  await expect(page.getByText("$0 of $400")).toBeVisible();
  await expect(page.getByText("Using last month’s budget.", { exact: false })).toBeVisible();
});

test("a month emptied of budgets stays empty, and Undo brings the budget back", async ({ page }) => {
  const uid = `empty-${Date.now()}`;
  await page.clock.setSystemTime(new Date("2026-12-23T09:00:00"));
  await openDashboard(page, uid);
  await setBudget(page, uid, "2026-11", "Food", 400);
  await page.reload();
  await openWorkspace(page, "Money");

  // The only budget is last month's: removing it empties this month alone.
  await page.getByText("$0 of $400").click();
  await page.getByRole("button", { name: "Remove budget" }).click();
  await expect(page.getByText("No budget for this month")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("$0 of $400")).toBeVisible();

  // Now it is this month's own.
  await page.getByText("$0 of $400").click();
  await page.getByRole("button", { name: "Remove budget" }).click();
  await expect(page.getByText("No budget for this month")).toBeVisible();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.getByText("No budget for this month")).toBeVisible();
  expect((await readDocument(page, uid, "budgets/2026-11_food")).fields.amount.integerValue).toBe("400");
});
