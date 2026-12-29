import { expect, test } from "@playwright/test";
import { pickDate } from "./helpers.js";

const openTasks = async (page, tab, language = "en") => {
  await page.addInitScript(
    ({ subtab, lang }) => {
      window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
      window.localStorage.setItem("sophos:tasks-tab", JSON.stringify(subtab));
      window.localStorage.setItem("sophos-language", lang);
    },
    { subtab: tab, lang: language }
  );
  await page.goto("/preview/dashboard");
};

const planCard = (page, title) => page.getByTestId("plan-root-card").filter({ hasText: title });

test("plan tab shows branches, milestones, the next step and the Today path", async ({ page }) => {
  await openTasks(page, "plan");

  await expect(page.getByPlaceholder("Add a task")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Build six-month emergency buffer" })).toBeVisible();

  const card = planCard(page, "Build six-month emergency buffer");
  const timeline = card.getByTestId("plan-timeline");
  await expect(timeline).toContainText("Open the savings lane");
  await expect(timeline).toContainText("First $1,000 reserved");
  await expect(timeline).toContainText("Three months of essentials covered");
  await expect(timeline.locator('[data-plan-step="milestone"]')).toHaveCount(2);
  await expect(timeline.locator("[data-next]")).toContainText("Choose high-yield savings account");
  await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");

  // The plan list comes before the New plan action.
  const listBox = await page.locator("[data-plan-list]").boundingBox();
  const newPlanBox = await page.getByRole("button", { name: "New plan" }).boundingBox();
  expect(newPlanBox.y).toBeGreaterThan(listBox.y + listBox.height - 1);

  await page.getByRole("tablist", { name: "Task views" }).getByRole("tab", { name: /Today/ }).click();
  await expect(page.getByText("Choose high-yield savings account")).toBeVisible();
  await expect(
    page.getByLabel("Plan path Build six-month emergency buffer / Open the savings lane")
  ).toBeVisible();
});

test("plan tab can create a plan, branch, step and milestone in preview mode", async ({ page }) => {
  await openTasks(page, "plan");

  await page.getByRole("button", { name: "New plan" }).click();
  let sheet = page.getByRole("dialog", { name: "New plan" });
  await sheet.getByLabel("Title").fill("Save for certification exam");
  await pickDate(page, sheet.getByLabel("Target date"), "2027-02-15");
  await sheet.getByRole("button", { name: "Create plan" }).click();

  const card = planCard(page, "Save for certification exam");
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "More actions for “Save for certification exam”" }).click();
  await page.getByRole("menuitem", { name: "Add branch" }).click();
  sheet = page.getByRole("dialog", { name: "New branch" });
  await sheet.getByLabel("Title").fill("Research programs");
  await sheet.getByRole("button", { name: "Add branch" }).click();
  await expect(card.getByTestId("plan-timeline")).toContainText("Research programs");

  await card.getByRole("button", { name: "More actions for “Research programs”" }).click();
  await page.getByRole("menuitem", { name: "Add step" }).click();
  sheet = page.getByRole("dialog", { name: "New step" });
  await sheet.getByLabel("Title").fill("Compare course prices");
  await sheet.getByRole("button", { name: "Add step" }).click();
  await expect(card.getByTestId("plan-timeline")).toContainText("Compare course prices");

  await card.getByRole("button", { name: "More actions for “Research programs”" }).click();
  await page.getByRole("menuitem", { name: "Add milestone" }).click();
  sheet = page.getByRole("dialog", { name: "New milestone" });
  await sheet.getByLabel("Title").fill("Enrollment picked");
  await sheet.getByRole("button", { name: "Add milestone" }).click();
  await expect(sheet.getByText("Milestone needs a date.")).toBeVisible();
  await pickDate(page, sheet.getByLabel("Milestone date"), "2026-12-01");
  await sheet.getByRole("button", { name: "Add milestone" }).click();
  await expect(card.getByTestId("plan-timeline").locator('[data-plan-step="milestone"]')).toContainText(
    "Enrollment picked"
  );
});

test("leaf plan steps can move into Today", async ({ page }) => {
  await openTasks(page, "plan");

  const card = planCard(page, "Build six-month emergency buffer");
  await card.getByRole("button", { name: "More actions for “Cancel unused streaming add-on”" }).click();
  await page.getByRole("menuitem", { name: "Add to Today" }).click();
  await page.getByRole("tablist", { name: "Task views" }).getByRole("tab", { name: /Today/ }).click();
  await expect(page.locator('[data-task-list="today"]')).toContainText("Cancel unused streaming add-on");
});

test("plan tab stays within the mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTasks(page, "plan");

  await expect(page.getByRole("heading", { name: "Build six-month emergency buffer" })).toBeVisible();
  await expect(page.getByTestId("plan-timeline")).toBeVisible();
  const planTop = await page.getByTestId("plan-root-card").first().evaluate((element) => element.getBoundingClientRect().top);
  expect(planTop).toBeLessThan(844);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("first plan can collapse and expand", async ({ page }) => {
  await openTasks(page, "plan");

  const card = planCard(page, "Build six-month emergency buffer");
  const toggle = card.getByRole("button", { name: "Build six-month emergency buffer", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(card.getByTestId("plan-timeline")).toBeHidden();
  await expect(card).toContainText("Next");
  await toggle.click();
  await expect(card.getByTestId("plan-timeline")).toBeVisible();
});

test("plan copy renders in Simplified Chinese", async ({ page }) => {
  await openTasks(page, "plan", "zh-CN");

  await expect(page.getByRole("tab", { name: /计划/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("下一步", { exact: true })).toBeVisible();
  await expect(page.getByText("里程碑", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "新计划" }).click();
  await expect(page.getByRole("dialog", { name: "新计划" }).getByRole("button", { name: "创建计划" })).toBeVisible();
});
