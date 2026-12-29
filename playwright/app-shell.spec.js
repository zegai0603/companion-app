import { expect, test } from "@playwright/test";

const viewports = [
  { name: "compact phone", width: 320, height: 700 },
  { name: "small phone", width: 360, height: 780 },
  { name: "reference phone", width: 390, height: 844 },
  { name: "large phone", width: 430, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 1000 },
];

const destinations = ["Today", "Money", "Tasks", "Calendar"];

const expectNoHorizontalOverflow = async (page) => {
  const report = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    overflowing: [...document.querySelectorAll("body *")]
      .filter((element) => {
        const bounds = element.getBoundingClientRect();
        if (bounds.width === 0 || (bounds.right <= window.innerWidth + 1 && bounds.left >= -1)) return false;
        for (let ancestor = element.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
          const overflowX = getComputedStyle(ancestor).overflowX;
          if (overflowX !== "visible") return false;
        }
        return true;
      })
      .slice(0, 10)
      .map((element) => `${element.tagName}.${String(element.className).slice(0, 80)}`),
  }));
  expect(report.documentWidth).toBe(report.viewportWidth);
  expect(report.overflowing).toEqual([]);
};

const nav = (page) => page.getByRole("navigation", { name: "Main" });
const goTo = (page, name) => nav(page).getByRole("button", { name, exact: true }).click();
// The add button offers manual entry or the voice assistant.
const openCapture = async (page) => {
  await page.getByRole("button", { name: "New entry", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Add manually" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Amount" })).toBeFocused();
};

test("browser and installed-app identity use Sophos", async ({ page }) => {
  await page.goto("/preview/dashboard");

  await expect(page).toHaveTitle("Sophos");
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute("href", "/sophos-icon.svg");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-touch-icon.png");

  const manifest = await page.evaluate(async () => fetch("/manifest.webmanifest").then((response) => response.json()));
  expect(manifest.name).toBe("Sophos");
  expect(manifest.short_name).toBe("Sophos");
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ src: "/sophos-icon-192.png", sizes: "192x192" }),
      expect.objectContaining({ src: "/sophos-icon-512.png", sizes: "512x512" }),
    ])
  );
});

test("choices saved under the old Companion keys carry over", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("companion-language", "zh-CN");
    localStorage.setItem("companion:destination", JSON.stringify("tasks"));
  });
  await page.goto("/preview/dashboard");

  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.some((key) => key.startsWith("companion"))).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem("sophos:destination"))).toBe(JSON.stringify("tasks"));
});

for (const viewport of viewports) {
  test(`every destination fits without sideways scrolling at ${viewport.name}`, async ({ page }) => {
    const errors = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(error.message));

    await page.setViewportSize(viewport);
    await page.goto("/preview/dashboard");
    await expect(page.getByRole("heading", { name: "Safe to spend today" })).toBeVisible();

    for (const name of destinations) {
      await goTo(page, name);
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalOverflow(page);
    }
    expect(errors).toEqual([]);
  });
}

test("phones get a bottom dock with the command button, desktops a left rail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");
  const dock = nav(page);
  await expect(dock.getByRole("button")).toHaveCount(5);
  const dockBox = await dock.boundingBox();
  expect(dockBox.y + dockBox.height).toBeGreaterThanOrEqual(843);

  await page.setViewportSize({ width: 1440, height: 1000 });
  const rail = nav(page);
  const railBox = await rail.boundingBox();
  expect(railBox.x).toBe(0);
  await expect(rail.getByRole("button", { name: "New entry" })).toBeVisible();
});

test("the last destination and Money subtab are remembered", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");
  await goTo(page, "Money");
  await expect(page.getByRole("tab", { name: "Budget" })).toHaveAttribute("data-state", "active");
  await page.getByRole("tab", { name: "Ledger" }).click();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ledger" })).toHaveAttribute("data-state", "active");
});

test("Today shows the daily limit, focus tasks and only today's activity", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await expect(page.getByRole("heading", { name: "Safe to spend today" })).toBeVisible();
  const focus = page.getByRole("region", { name: /Focus/ });
  for (const title of ["Review next week's grocery budget", "Submit expense reimbursement", "Choose high-yield savings account"]) {
    await expect(focus.getByText(title)).toBeVisible();
  }
  const activity = page.getByRole("region", { name: /Today’s activity/ });
  await expect(activity.getByText("Lunch meeting")).toBeVisible();
  await expect(activity.getByText("Groceries")).toHaveCount(0);
});

test("tapping the seven-day bars opens this month's spending trend", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await page.getByRole("button", { name: "Open spending trend" }).click();
  const sheet = page.getByRole("dialog", { name: "Spending trend" });
  // Leads with where the month ends up, against the budget.
  await expect(sheet.getByText(/^Forecast by [A-Z][a-z]{2} \d{1,2}$/)).toBeVisible();
  await expect(sheet.getByText(/^\$[\d,]+ (under|over) budget$/)).toBeVisible();
  await expect(sheet.getByRole("img", { name: /^Spent \$[\d,]+ of \$[\d,]+, \$[\d,]+ expected$/ })).toBeVisible();
  await expect(sheet.getByRole("img", { name: /Cumulative spending chart/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await sheet.getByRole("button", { name: "Open Insights" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
});

test("logging an expense takes amount, description and one category tap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await openCapture(page);
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("textbox", { name: "Amount" })).toBeFocused();
  await page.keyboard.type("14.50");

  // Description stays required: tapping a category without one asks for it.
  await sheet.getByRole("radio", { name: "Food" }).click();
  await expect(sheet.getByRole("textbox", { name: "Description" })).toBeFocused();
  await sheet.getByRole("textbox", { name: "Description" }).fill("Afternoon coffee");
  await sheet.getByRole("radio", { name: "Food" }).click();

  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("status").getByText(/Saved \$14\.50/)).toBeVisible();
  await expect(page.getByRole("region", { name: /Today’s activity/ }).getByText("Afternoon coffee")).toBeVisible();
});

test("pick a date opens the themed calendar and stops at today", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/preview/dashboard");

  await openCapture(page);
  const sheet = page.getByRole("dialog", { name: "New entry" });
  await sheet.getByRole("radio", { name: "Pick a date" }).click();
  const calendar = page.getByRole("grid");
  await expect(calendar).toBeVisible();
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  // Days after today are disabled: spending can't be logged in the future.
  expect(await calendar.locator("button:disabled").count()).toBeGreaterThan(0);

  await calendar.locator('button[aria-current="date"]').focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(calendar).toBeHidden();
  await expect(sheet.getByRole("radio", { name: "Yesterday" })).toHaveAttribute("aria-checked", "true");
});

test("editing and deleting a transaction offers Undo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  const activity = page.getByRole("region", { name: /Today’s activity/ });
  await activity.getByRole("button", { name: /Lunch meeting/ }).click();
  const sheet = page.getByRole("dialog", { name: "Edit entry" });
  await expect(sheet.getByRole("textbox", { name: "Description" })).toHaveValue("Lunch meeting");
  await sheet.getByRole("button", { name: "Delete" }).click();

  await expect(activity.getByText("Lunch meeting")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(activity.getByText("Lunch meeting")).toBeVisible();
});

test("tasks can be added and completed from Today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  const focus = page.getByRole("region", { name: /Focus/ });
  await focus.getByPlaceholder("Add a task for today").fill("Call the bank");
  await page.keyboard.press("Enter");
  await expect(focus.getByText("Call the bank")).toBeVisible();

  await focus.getByRole("checkbox", { name: "Complete “Call the bank”" }).click();
  await expect(focus.getByText("Call the bank")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(focus.getByText("Call the bank")).toBeVisible();
});

test("the capture sheet adds a task for today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await openCapture(page);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "Task" }).click();
  await sheet.getByRole("textbox", { name: "Task" }).fill("Renew passport");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: /Focus/ }).getByText("Renew passport")).toBeVisible();
});

test("language, theme and daily-limit mode live in the profile menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await page.getByRole("button", { name: "Profile and settings" }).click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: "Fixed" }).click();
  await page.getByRole("radio", { name: "中文" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await page.keyboard.press("Escape");

  await expect(page.getByRole("heading", { level: 1, name: "今天" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "今日可花" })).toBeVisible();
  // User-entered text is never translated.
  await expect(page.getByText("Lunch meeting")).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("heading", { level: 1, name: "今天" })).toBeVisible();
});

test("an untouched capture date follows the calendar past midnight", async ({ page }) => {
  // Load well before midnight and pause, so a slow page load cannot cross midnight on its own.
  await page.clock.install({ time: new Date("2026-08-29T23:58:00") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");
  // Opened first: the add menu closes on timers.
  await openCapture(page);
  await page.clock.pauseAt(new Date("2026-08-29T23:59:59"));

  const sheet = page.getByRole("dialog");
  await page.keyboard.type("9");
  await expect(sheet.getByRole("radio", { name: "Today" })).toHaveAttribute("aria-checked", "true");

  await page.clock.runFor(2_000);

  await expect(sheet.getByRole("radio", { name: "Today" })).toHaveAttribute("aria-checked", "true");
  await expect(sheet.getByRole("radio", { name: "Pick a date" })).toHaveAttribute("aria-checked", "false");
  await expect(sheet.getByRole("textbox", { name: "Amount" })).toHaveValue("9");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Sunday, August 30")).toBeVisible();
});

test("the empty workspace explains what to do next", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard-empty");

  await expect(page.getByRole("heading", { name: "Spent today" })).toBeVisible();
  await expect(page.getByText("Nothing logged today")).toBeVisible();
  await expect(page.getByRole("button", { name: /Set a monthly budget/ })).toBeVisible();
});

test("sign-in and sign-up fit compact phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ["/signin", "/signup"]) {
    await page.goto(path);
    await expect(page.locator("form")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test("previously loaded destinations keep working offline", async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");
  for (const name of destinations) {
    await goTo(page, name);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await page.waitForLoadState("networkidle");
  }

  await context.setOffline(true);
  for (const name of destinations) {
    await goTo(page, name);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});
