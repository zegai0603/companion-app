import { expect, test } from "@playwright/test";
import { chipDate, pickDate } from "./helpers.js";

const openTasks = async (page, tab) => {
  await page.addInitScript((subtab) => {
    window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
    window.localStorage.setItem("sophos:tasks-tab", JSON.stringify(subtab));
    window.localStorage.setItem("sophos:tasks-group-filter", JSON.stringify("all"));
  }, tab);
  await page.goto("/preview/dashboard");
};

const dateKeyFromNow = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};

test("task capture keeps its chips available at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openTasks(page, "today");

  const composer = page.getByRole("form", { name: "New task" });
  await expect(composer.getByPlaceholder("Add a task")).toBeVisible();
  await expect(composer.getByRole("button", { name: "Today" })).toBeVisible();
  await expect(composer.getByRole("button", { name: "Due" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("newly added backlog tasks appear at the top of All with their due date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTasks(page, "all");
  const due = dateKeyFromNow(30);

  const composer = page.getByRole("form", { name: "New task" });
  await expect(composer.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "false");
  await composer.getByRole("button", { name: "Due" }).click();
  await pickDate(page, page.getByRole("radio", { name: "Pick a date" }), due);
  await expect(composer.getByRole("button", { name: /^Due / })).toBeVisible();
  await composer.getByPlaceholder("Add a task").fill("Start tax folder");
  await composer.getByPlaceholder("Add a task").press("Enter");

  const titles = page.locator('[data-task-list="backlog"] [data-task-title]');
  await expect(titles.first()).toHaveText("Start tax folder");

  await titles.first().click();
  const sheet = page.getByRole("dialog", { name: "Edit task" });
  await expect(sheet.getByLabel("Task", { exact: true })).toHaveValue("Start tax folder");
  await expect(sheet.getByRole("radio", { name: chipDate(due) })).toHaveAttribute("aria-checked", "true");
});

test("the edit sheet saves a renamed task", async ({ page }) => {
  await openTasks(page, "all");

  await page.locator("[data-task-title]", { hasText: "Book travel card renewal" }).click();
  const sheet = page.getByRole("dialog", { name: "Edit task" });
  await sheet.getByLabel("Task", { exact: true }).fill("Renew travel card");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-task-list="backlog"]')).toContainText("Renew travel card");
});
