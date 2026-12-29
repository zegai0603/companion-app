import { expect, test } from "@playwright/test";

test("task reminders turn on from the profile menu and keep their window", async ({ page }) => {
  // A headless browser reports notifications as blocked; start as a new user would.
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/preview/dashboard");

  await page.getByRole("button", { name: "Profile and settings" }).click();
  const reminders = page.getByRole("group", { name: "Task reminders" });
  await reminders.scrollIntoViewIfNeeded();
  await expect(reminders.getByRole("radio", { name: "Off" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Get a morning reminder on this device when tasks are due soon.")).toBeVisible();

  await reminders.getByRole("radio", { name: "On" }).click();
  const window = page.getByRole("group", { name: "Remind me about tasks due" });
  await expect(window.getByRole("radio", { name: "1 day" })).toHaveAttribute("aria-checked", "true");
  await window.getByRole("radio", { name: "1 week" }).click();
  await expect(page.getByText("Each morning at 8:00, a reminder for tasks due in the next week or overdue.")).toBeVisible();

  // The four window options fit inside the popover on a compact phone.
  const popover = await page.locator("[data-radix-popper-content-wrapper] > *").boundingBox();
  const lastOption = await window.getByRole("radio", { name: "1 week" }).boundingBox();
  expect(lastOption.x + lastOption.width).toBeLessThanOrEqual(popover.x + popover.width);

  await page.reload();
  await page.getByRole("button", { name: "Profile and settings" }).click();
  await expect(page.getByRole("group", { name: "Remind me about tasks due" }).getByRole("radio", { name: "1 week" }))
    .toHaveAttribute("aria-checked", "true");
});

test("a tapped reminder opens Tasks", async ({ page }) => {
  await page.goto("/preview/dashboard?open=tasks");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect(page).toHaveURL(/\/preview\/dashboard$/);
});
