import { expect, test } from "@playwright/test";

const openTasks = async (page, tab) => {
  await page.addInitScript((subtab) => {
    window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
    window.localStorage.setItem("sophos:tasks-tab", JSON.stringify(subtab));
  }, tab);
  await page.goto("/preview/dashboard");
};

test("new tasks in the Today subtab go to the end of Today", async ({ page }) => {
  await openTasks(page, "today");

  const composer = page.getByRole("form", { name: "New task" });
  await expect(composer.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
  await composer.getByPlaceholder("Add a task").fill("Call insurance office");
  await composer.getByPlaceholder("Add a task").press("Enter");

  const titles = page.locator('[data-task-list="today"] [data-task-title]');
  await expect(titles.last()).toHaveText("Call insurance office");
  await expect(page.getByRole("tab", { name: "Today 6" })).toBeVisible();
});

test("completing a task is immediate and can be undone", async ({ page }) => {
  await openTasks(page, "today");

  await page.getByRole("checkbox", { name: "Complete “Submit expense reimbursement”" }).click();
  await expect(page.locator('[data-task-list="today"]')).not.toContainText("Submit expense reimbursement");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('[data-task-list="today"]')).toContainText("Submit expense reimbursement");
});

test("deleting a task is immediate and can be undone", async ({ page }) => {
  await openTasks(page, "today");

  await page.getByRole("button", { name: "More actions for “Submit expense reimbursement”" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.locator('[data-task-list="today"]')).not.toContainText("Submit expense reimbursement");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('[data-task-list="today"]')).toContainText("Submit expense reimbursement");
});
