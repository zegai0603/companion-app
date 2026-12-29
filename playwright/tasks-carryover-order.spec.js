import { expect, test } from "@playwright/test";

const openTasks = async (page, tab) => {
  await page.addInitScript((subtab) => {
    window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
    window.localStorage.setItem("sophos:tasks-tab", JSON.stringify(subtab));
    window.localStorage.setItem("sophos:tasks-group-filter", JSON.stringify("all"));
  }, tab);
  await page.goto("/preview/dashboard");
};

test("expired today tasks move to the top of All in their today order", async ({ page }) => {
  await openTasks(page, "all");

  const titles = page.locator('[data-task-list="backlog"] [data-task-title]');
  await expect(titles.first()).toBeVisible();
  expect((await titles.allTextContents()).slice(0, 2)).toEqual([
    "Carry over receipts",
    "Reply to advisor email",
  ]);
});

test("the last subtab is remembered", async ({ page }) => {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("seeded")) return;
    window.sessionStorage.setItem("seeded", "1");
    window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
    window.localStorage.setItem("sophos:tasks-tab", JSON.stringify("all"));
  });
  await page.goto("/preview/dashboard");
  const views = page.getByRole("tablist", { name: "Task views" });
  await views.getByRole("tab", { name: /Completed/ }).click();
  await page.reload();
  await expect(views.getByRole("tab", { name: /Completed/ })).toHaveAttribute("aria-selected", "true");
});
